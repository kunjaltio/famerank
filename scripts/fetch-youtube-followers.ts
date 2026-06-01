/**
 * Fetches YouTube subscriber counts and channel thumbnails for creators whose
 * primary_platform includes "YouTube", then:
 *   - Inserts/updates a platform_followers row (platform='youtube',
 *     weighted_count = follower_count × 1.5, source='youtube_api')
 *   - Fills profile_image_url on creators where it is currently null
 *
 * Usage:
 *   npx tsx scripts/fetch-youtube-followers.ts [--limit N]
 *
 * Default limit: 99 (stays within the 10,000-unit daily YouTube API quota).
 * Safe to re-run daily — creators already in platform_followers are skipped.
 *
 * Sanity check: a YouTube search result is only accepted if its subscriber
 * count is within 50% of the creator's est_following_int. Results that fail
 * because the creator is multi-platform (total following > YouTube-only) are
 * logged separately as REJECTED_MULTI_PLATFORM for manual review.
 */

import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

import { createClient } from '@supabase/supabase-js';

// ── Config ────────────────────────────────────────────────────────────────────

const YOUTUBE_API_KEY = process.env.YOUTUBE_API_KEY!;
const YOUTUBE_WEIGHT  = 1.5;
const SANITY_TOLERANCE = 0.50;  // accept if within 50% of est_following_int
const SEARCH_MAX_RESULTS = 5;   // candidates to evaluate per creator
const BATCH_DELAY_MS = 200;     // pause between search calls (rate limit headroom)

const limitArg = process.argv.indexOf('--limit');
const LIMIT = limitArg !== -1 ? parseInt(process.argv[limitArg + 1], 10) : 99;

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

// ── Types ─────────────────────────────────────────────────────────────────────

type Creator = {
  id: string;
  stage_name: string;
  primary_platform: string;
  est_following_int: number;
  profile_image_url: string | null;
};

type SearchCandidate = {
  channelId: string;
  title: string;
  thumbnail: string;
};

type ChannelStats = {
  channelId: string;
  subscriberCount: number;
};

// ── YouTube API helpers ───────────────────────────────────────────────────────

async function searchYouTubeChannels(stageName: string): Promise<SearchCandidate[]> {
  const url = new URL('https://www.googleapis.com/youtube/v3/search');
  url.searchParams.set('part', 'snippet');
  url.searchParams.set('type', 'channel');
  url.searchParams.set('q', stageName);
  url.searchParams.set('maxResults', String(SEARCH_MAX_RESULTS));
  url.searchParams.set('key', YOUTUBE_API_KEY);

  const res = await fetch(url.toString());
  if (!res.ok) {
    const err = await res.json().catch(() => ({})) as { error?: { message?: string } };
    throw new Error(`YouTube search failed (${res.status}): ${err?.error?.message ?? res.statusText}`);
  }

  const data = await res.json() as {
    items?: Array<{
      snippet: {
        channelId: string;
        title: string;
        thumbnails: { default?: { url: string }; medium?: { url: string } };
      };
    }>;
  };

  return (data.items ?? []).map((item) => ({
    channelId: item.snippet.channelId,
    title:     item.snippet.title,
    thumbnail: item.snippet.thumbnails.medium?.url ?? item.snippet.thumbnails.default?.url ?? '',
  }));
}

async function fetchChannelStats(channelIds: string[]): Promise<ChannelStats[]> {
  if (channelIds.length === 0) return [];

  const url = new URL('https://www.googleapis.com/youtube/v3/channels');
  url.searchParams.set('part', 'statistics');
  url.searchParams.set('id', channelIds.join(','));
  url.searchParams.set('key', YOUTUBE_API_KEY);

  const res = await fetch(url.toString());
  if (!res.ok) throw new Error(`YouTube channels API failed (${res.status})`);

  const data = await res.json() as {
    items?: Array<{
      id: string;
      statistics: { subscriberCount?: string; hiddenSubscriberCount?: boolean };
    }>;
  };

  return (data.items ?? [])
    .filter((item) => !item.statistics.hiddenSubscriberCount && item.statistics.subscriberCount)
    .map((item) => ({
      channelId:       item.id,
      subscriberCount: parseInt(item.statistics.subscriberCount!, 10),
    }));
}

// ── Sanity check ──────────────────────────────────────────────────────────────

type SanityResult =
  | { ok: true;  candidate: SearchCandidate; subscriberCount: number }
  | { ok: false; reason: 'NO_CANDIDATES' | 'REJECTED' | 'REJECTED_MULTI_PLATFORM' };

function pickBestCandidate(
  candidates: SearchCandidate[],
  statsMap: Map<string, number>,
  estFollowingInt: number,
  isMultiPlatform: boolean,
): SanityResult {
  const withStats = candidates
    .map((c) => ({ ...c, subscriberCount: statsMap.get(c.channelId) ?? null }))
    .filter((c): c is typeof c & { subscriberCount: number } => c.subscriberCount !== null);

  if (withStats.length === 0) return { ok: false, reason: 'NO_CANDIDATES' };

  // Sort by proximity to est_following_int
  withStats.sort((a, b) =>
    Math.abs(a.subscriberCount - estFollowingInt) - Math.abs(b.subscriberCount - estFollowingInt),
  );

  const best = withStats[0];
  const deviation = Math.abs(best.subscriberCount - estFollowingInt) / estFollowingInt;

  if (deviation <= SANITY_TOLERANCE) {
    return { ok: true, candidate: best, subscriberCount: best.subscriberCount };
  }

  return {
    ok: false,
    reason: isMultiPlatform ? 'REJECTED_MULTI_PLATFORM' : 'REJECTED',
  };
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  if (!YOUTUBE_API_KEY) throw new Error('YOUTUBE_API_KEY missing from .env.local');

  // Fetch creators that have YouTube in their platform but no platform_followers row yet
  const { data: allCreators, error: fetchErr } = await supabase
    .from('creators')
    .select('id, stage_name, primary_platform, est_following_int, profile_image_url')
    .ilike('primary_platform', '%youtube%')
    .not('est_following_int', 'is', null)
    .order('est_following_int', { ascending: false, nullsFirst: false });

  if (fetchErr) throw new Error(`Failed to fetch creators: ${fetchErr.message}`);

  // Find which ones already have a platform_followers row for YouTube
  const allIds = (allCreators ?? []).map((c) => c.id);
  const { data: existing } = await supabase
    .from('platform_followers')
    .select('creator_id')
    .eq('platform', 'youtube')
    .in('creator_id', allIds);

  const doneIds = new Set((existing ?? []).map((r) => r.creator_id));
  const todo = ((allCreators ?? []) as Creator[])
    .filter((c) => !doneIds.has(c.id))
    .slice(0, LIMIT);

  console.log(`YouTube creators total:   ${allCreators?.length ?? 0}`);
  console.log(`Already processed:        ${doneIds.size}`);
  console.log(`To process this run:      ${todo.length} (limit ${LIMIT})`);
  console.log('');

  const stats = { matched: 0, thumbnailSaved: 0, rejected: 0, rejectedMulti: 0, noCandidate: 0, apiError: 0 };

  for (let i = 0; i < todo.length; i++) {
    const creator = todo[i];
    const isMultiPlatform = creator.primary_platform.includes('/');
    const label = `[${i + 1}/${todo.length}] ${creator.stage_name}`;

    try {
      // 1. Search YouTube for channel candidates (100 quota units)
      const candidates = await searchYouTubeChannels(creator.stage_name);

      if (candidates.length === 0) {
        console.log(`  ${label} → NO_SEARCH_RESULTS`);
        stats.noCandidate++;
        continue;
      }

      // 2. Fetch stats for all candidates in one call (~0 quota units when batched)
      const statsArr = await fetchChannelStats(candidates.map((c) => c.channelId));
      const statsMap = new Map(statsArr.map((s) => [s.channelId, s.subscriberCount]));

      // 3. Sanity check
      const result = pickBestCandidate(candidates, statsMap, creator.est_following_int, isMultiPlatform);

      if (!result.ok) {
        const best = candidates[0];
        const bestSubs = statsMap.get(best.channelId) ?? 'hidden';
        console.log(`  ${label} → ${result.reason} (best="${best.title}" subs=${bestSubs?.toLocaleString()} est=${creator.est_following_int.toLocaleString()})`);
        if (result.reason === 'REJECTED_MULTI_PLATFORM') stats.rejectedMulti++;
        else if (result.reason === 'NO_CANDIDATES') stats.noCandidate++;
        else stats.rejected++;
        continue;
      }

      const { candidate, subscriberCount } = result;
      const weightedCount = subscriberCount * YOUTUBE_WEIGHT;

      // 4a. Upsert platform_followers
      const { error: pfErr } = await supabase.from('platform_followers').upsert(
        {
          creator_id:     creator.id,
          platform:       'youtube',
          follower_count: subscriberCount,
          weighted_count: weightedCount,
          source:         'youtube_api',
          fetched_at:     new Date().toISOString(),
        },
        { onConflict: 'creator_id,platform' },
      );

      if (pfErr) throw new Error(`platform_followers upsert: ${pfErr.message}`);

      // 4b. Fill profile_image_url if currently null
      let thumbSaved = false;
      if (!creator.profile_image_url && candidate.thumbnail) {
        const { error: imgErr } = await supabase
          .from('creators')
          .update({ profile_image_url: candidate.thumbnail })
          .eq('id', creator.id);
        if (!imgErr) thumbSaved = true;
      }

      stats.matched++;
      if (thumbSaved) stats.thumbnailSaved++;

      console.log(
        `  ${label} → ✓ ${subscriberCount.toLocaleString()} subs` +
        ` (weighted ${weightedCount.toLocaleString()})` +
        (thumbSaved ? ' + thumbnail' : '') +
        ` — "${candidate.title}"`,
      );
    } catch (err) {
      console.error(`  ${label} → API ERROR: ${(err as Error).message}`);
      stats.apiError++;
    }

    // Pause between requests to avoid hitting rate limits
    if (i < todo.length - 1) {
      await new Promise((r) => setTimeout(r, BATCH_DELAY_MS));
    }
  }

  console.log('\n─────────────────────────────');
  console.log(`✓  matched & saved:         ${stats.matched}`);
  console.log(`   thumbnails filled:        ${stats.thumbnailSaved}`);
  console.log(`✗  rejected (sanity):        ${stats.rejected}`);
  console.log(`~  rejected (multi-platform):${stats.rejectedMulti}  ← review manually`);
  console.log(`   no search results:        ${stats.noCandidate}`);
  console.log(`   API errors:               ${stats.apiError}`);
  console.log(`\nRemaining after this run: ${Math.max(0, (allCreators?.length ?? 0) - doneIds.size - todo.length)}`);
}

main().catch((err) => { console.error(err); process.exit(1); });
