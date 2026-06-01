/**
 * Backfills profile_image_url on creators that have a confirmed Wikipedia URL.
 * Uses the Wikipedia REST summary API: /api/rest_v1/page/summary/{slug}
 * which returns thumbnail.source — a ready-to-use image URL.
 *
 * Usage:
 *   npx tsx scripts/backfill-images.ts
 *
 * Safe to re-run — skips creators that already have a profile_image_url.
 * Pass --force to re-fetch even if a URL is already stored.
 */

import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

import { createClient } from '@supabase/supabase-js';

const CONCURRENCY = 5;
const BATCH_DELAY_MS = 250;  // pause between batches to stay within Wikipedia rate limits
const RETRY_DELAY_MS = 1500; // wait before retrying a failed request
const FORCE = process.argv.includes('--force');

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
);

function slugFromUrl(url: string): string | null {
  try {
    const parts = new URL(url).pathname.split('/');
    const slug = parts[parts.length - 1];
    return slug || null;
  } catch {
    return null;
  }
}

async function fetchWikipediaThumbnail(slug: string): Promise<string | null> {
  const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(slug)}`;
  const headers = { 'User-Agent': 'FameRank/1.0 (https://thefamerank.com)' };

  let res = await fetch(url, { headers });

  // Retry once on any non-200 — Wikipedia sometimes rate-limits with a 404
  if (!res.ok) {
    await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
    res = await fetch(url, { headers });
  }

  if (!res.ok) return null;

  const json = await res.json() as { type?: string; thumbnail?: { source?: string } };

  // Disambiguation pages have no usable photo
  if (json.type === 'disambiguation') return null;

  return json.thumbnail?.source ?? null;
}

async function processChunk(
  chunk: { id: string; stage_name: string; wikipedia_url: string }[],
  stats: { ok: number; noThumb: number; err: number; skip: number },
) {
  await Promise.all(
    chunk.map(async (creator) => {
      const slug = slugFromUrl(creator.wikipedia_url);
      if (!slug) { stats.err++; return; }

      let imageUrl: string | null = null;
      try {
        imageUrl = await fetchWikipediaThumbnail(slug);
      } catch {
        stats.err++;
        return;
      }

      if (!imageUrl) { stats.noThumb++; return; }

      const { error } = await supabase
        .from('creators')
        .update({ profile_image_url: imageUrl })
        .eq('id', creator.id);

      if (error) { stats.err++; } else { stats.ok++; }
    }),
  );
}

async function main() {
  let query = supabase
    .from('creators')
    .select('id, stage_name, wikipedia_url')
    .eq('wikipedia_confirmed', true)
    .not('wikipedia_url', 'is', null);

  if (!FORCE) {
    query = query.is('profile_image_url', null);
  }

  const { data, error } = await query;
  if (error) throw new Error(`Fetch failed: ${error.message}`);

  const creators = (data ?? []) as { id: string; stage_name: string; wikipedia_url: string }[];
  console.log(`${creators.length} creators to process${FORCE ? ' (--force)' : ' (missing image only)'}`);

  const stats = { ok: 0, noThumb: 0, err: 0, skip: 0 };

  for (let i = 0; i < creators.length; i += CONCURRENCY) {
    const chunk = creators.slice(i, i + CONCURRENCY);
    await processChunk(chunk, stats);
    const done = Math.min(i + CONCURRENCY, creators.length);
    process.stdout.write(`\r  ${done} / ${creators.length}  (✓ ${stats.ok}  no-thumb ${stats.noThumb}  err ${stats.err})`);
    if (i + CONCURRENCY < creators.length) {
      await new Promise((r) => setTimeout(r, BATCH_DELAY_MS));
    }
  }

  console.log(`\n\nDone.`);
  console.log(`  ✓ saved:     ${stats.ok}`);
  console.log(`  ~ no thumb:  ${stats.noThumb}`);
  console.log(`  ✗ errors:    ${stats.err}`);
}

main().catch((err) => { console.error(err); process.exit(1); });
