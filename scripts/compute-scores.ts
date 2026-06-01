/**
 * Computes FameRank scores for all creators and writes results to the rankings table.
 *
 * Formula:
 *   FameRank = (RAS × GRS) × (1 + MS × 0.10)
 *   MS = 0 (no historical data yet)
 *   → FameRank = RAS × GRS
 *
 * RAS (Reach Aggregation Score):
 *   Sum of (follower_count × platform_weight) across all platforms in
 *   platform_followers, with a 60% cap applied per platform — but only
 *   for creators with ≥2 platform rows (single-platform creators would
 *   otherwise always take a 40% blanket penalty, which is unintended).
 *
 * GRS (Global Recognition Score):
 *   grs_multiplier from creators table.
 *   1.00 for wikipedia_confirmed creators, 0.50 default.
 *
 * Fallback:
 *   Creators with no platform_followers rows use est_following_int weighted
 *   by their primary platform. data_source = 'estimated'.
 *   Creators with real platform data: data_source = 'real'.
 *
 * Usage:
 *   npx tsx scripts/compute-scores.ts
 *
 * Safe to re-run — deletes existing alltime/global rankings then re-inserts.
 */

import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

import { createClient } from '@supabase/supabase-js';

// ── Constants ─────────────────────────────────────────────────────────────────

const PLATFORM_WEIGHTS: Record<string, number> = {
  youtube:   1.5,
  podcast:   1.4,
  substack:  1.4,   // treat like podcast
  twitch:    1.2,
  kick:      1.2,   // streaming platform, same tier as Twitch
  onlyfans:  2.0,
  instagram: 1.0,
  facebook:  1.0,
  tiktok:    0.8,
  x:         0.7,
  twitter:   0.7,
  linkedin:  0.9,
};

const DEFAULT_WEIGHT = 1.0;   // for unknown platforms (Cozy.tv, Multi, etc.)
const PLATFORM_CAP   = 0.60;  // no single platform > 60% of total weighted score
const MOMENTUM_SCORE = 0;
const PERIOD         = 'alltime';
const INSERT_CHUNK   = 100;

// ── Types ─────────────────────────────────────────────────────────────────────

type Creator = {
  id: string;
  grs_multiplier: number;
  est_following_int: number | null;
  primary_platform: string | null;
};

type PFRow = {
  creator_id: string;
  platform: string;
  follower_count: number;
};

type ScoredCreator = {
  creator_id: string;
  ras: number;
  grs: number;
  famerank_score: number;
  data_source: 'real' | 'estimated';
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function platformWeight(platform: string): number {
  return PLATFORM_WEIGHTS[platform.toLowerCase().trim()] ?? DEFAULT_WEIGHT;
}

/**
 * Derive the best single platform weight from a primary_platform string.
 * Takes the first segment (primary platform) from slash-separated values.
 * e.g. "YouTube/TikTok" → YouTube weight (1.5)
 *      "Cozy.tv/X"      → Cozy.tv unmatched → DEFAULT_WEIGHT (1.0)
 */
function derivePrimaryWeight(primaryPlatform: string | null): number {
  if (!primaryPlatform) return DEFAULT_WEIGHT;
  const segments = primaryPlatform.split('/').map(s => s.trim().toLowerCase());
  for (const seg of segments) {
    if (PLATFORM_WEIGHTS[seg] !== undefined) return PLATFORM_WEIGHTS[seg];
  }
  return DEFAULT_WEIGHT;
}

/**
 * Calculate RAS for a creator with real platform_followers data.
 * Applies 60% cap only when the creator has ≥2 platform rows.
 */
function calculateRAS(rows: Pick<PFRow, 'platform' | 'follower_count'>[]): number {
  if (rows.length === 0) return 0;

  const contributions = rows.map(r => ({
    raw: r.follower_count * platformWeight(r.platform),
  }));

  const totalRaw = contributions.reduce((s, c) => s + c.raw, 0);
  if (totalRaw === 0) return 0;

  // Cap only applies for multi-platform creators
  const applyCAP = rows.length >= 2;
  const capped = contributions.map(c =>
    applyCAP && c.raw / totalRaw > PLATFORM_CAP
      ? totalRaw * PLATFORM_CAP
      : c.raw
  );

  return capped.reduce((s, v) => s + v, 0);
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );

  // 1. Fetch creators
  const { data: creatorsRaw, error: cErr } = await supabase
    .from('creators')
    .select('id, grs_multiplier, est_following_int, primary_platform');
  if (cErr) throw new Error('Fetch creators: ' + cErr.message);
  const creators = (creatorsRaw ?? []) as Creator[];

  // 2. Fetch platform_followers via raw REST (bypasses supabase-js schema cache)
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  let pfRaw: PFRow[] = [];
  try {
    const pfRes = await fetch(`${supabaseUrl}/rest/v1/platform_followers?select=creator_id,platform,follower_count`, {
      headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}` },
    });
    if (pfRes.ok) pfRaw = await pfRes.json() as PFRow[];
    else console.warn(`platform_followers fetch status ${pfRes.status} — using estimated fallback`);
  } catch {
    console.warn('platform_followers unavailable — using estimated fallback for all creators.');
  }

  // Group by creator_id
  const pfByCreator = new Map<string, PFRow[]>();
  for (const row of (pfRaw ?? []) as PFRow[]) {
    const existing = pfByCreator.get(row.creator_id) ?? [];
    existing.push(row);
    pfByCreator.set(row.creator_id, existing);
  }

  const realCount      = pfByCreator.size;
  const estimatedCount = creators.length - realCount;

  console.log(`Creators total:        ${creators.length}`);
  console.log(`With real pf data:     ${realCount}`);
  console.log(`Using est fallback:    ${estimatedCount}`);
  console.log('');

  // 3. Compute per-creator scores
  const scored: ScoredCreator[] = [];

  for (const creator of creators) {
    const pfRows = pfByCreator.get(creator.id);
    let ras: number;
    let dataSource: 'real' | 'estimated';

    if (pfRows && pfRows.length > 0) {
      ras        = calculateRAS(pfRows);
      dataSource = 'real';
    } else {
      const weight = derivePrimaryWeight(creator.primary_platform);
      ras          = (creator.est_following_int ?? 0) * weight;
      dataSource   = 'estimated';
    }

    const grs           = creator.grs_multiplier ?? 0.50;
    const famerank_score = ras * grs * (1 + MOMENTUM_SCORE * 0.10);

    scored.push({ creator_id: creator.id, ras, grs, famerank_score, data_source: dataSource });
  }

  // 4. Sort and derive global_rank + normalised_score
  scored.sort((a, b) => b.famerank_score - a.famerank_score);
  const maxScore = scored[0]?.famerank_score ?? 1;

  // 5. Build insert payload.
  //    data_source is omitted here — PostgREST's schema cache may not have picked
  //    up the new column yet after migration. Run the UPDATE below after the cache
  //    refreshes (Supabase dashboard → Settings → API → Reload, or wait ~60s).
  const rankingRows = scored.map((s, i) => ({
    creator_id:             s.creator_id,
    period:                 PERIOD,
    rank_position:          i + 1,
    previous_rank_position: null as number | null,
    rank_score:             parseFloat(((s.famerank_score / maxScore) * 1000).toFixed(4)), // normalised 0-1000 fits numeric(12,4)
    famerank_score:         parseFloat(s.famerank_score.toFixed(4)),
    global_rank:            i + 1,
    normalised_score:       parseFloat(((s.famerank_score / maxScore) * 1000).toFixed(2)),
    category:               null as string | null,
    subcategory:            null as string | null,
    country:                null as string | null,
    gender:                 null as string | null,
  }));

  // 6. Delete existing alltime global rankings (no category/country/gender)
  //    The rankings unique index uses COALESCE which prevents a simple upsert;
  //    delete + insert is cleaner and safe for a script that rewrites all scores.
  const { error: delErr } = await supabase
    .from('rankings')
    .delete()
    .eq('period', PERIOD)
    .is('category', null)
    .is('country', null)
    .is('gender', null);
  if (delErr) throw new Error('Delete old rankings: ' + delErr.message);

  // 7. Insert in chunks via raw REST (bypasses supabase-js schema cache so new
  //    columns like data_source are accepted without a PostgREST reload)
  let written = 0;
  let errors  = 0;

  for (let i = 0; i < rankingRows.length; i += INSERT_CHUNK) {
    const chunk = rankingRows.slice(i, i + INSERT_CHUNK);
    const res = await fetch(`${supabaseUrl}/rest/v1/rankings`, {
      method: 'POST',
      headers: {
        apikey: supabaseKey,
        Authorization:  `Bearer ${supabaseKey}`,
        'Content-Type': 'application/json',
        Prefer:         'return=minimal',
      },
      body: JSON.stringify(chunk),
    });
    if (!res.ok) {
      const msg = await res.text();
      console.error(`\nChunk ${i}–${i + chunk.length - 1} (HTTP ${res.status}): ${msg}`);
      errors += chunk.length;
    } else {
      written += chunk.length;
      process.stdout.write(`\r  ${written} / ${rankingRows.length} written…`);
    }
  }

  // 8. Summary
  const realScored = scored.filter(s => s.data_source === 'real');
  const estScored  = scored.filter(s => s.data_source === 'estimated');

  console.log(`\n\nDone. ${written} rows written, ${errors} errors.\n`);
  console.log(`Data sources: ${realScored.length} real / ${estScored.length} estimated`);
  console.log('\nTop 10:');
  scored.slice(0, 10).forEach((s, i) => {
    const pct = ((s.famerank_score / maxScore) * 1000).toFixed(1);
    console.log(
      `  ${String(i + 1).padStart(2)}. score=${s.famerank_score.toFixed(0).padStart(12)} ` +
      `normalised=${pct.padStart(7)} grs=${s.grs} src=${s.data_source}`
    );
  });
}

main().catch(err => { console.error(err); process.exit(1); });
