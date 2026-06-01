/**
 * Seeds 802 creators from the master CSV into the creators table.
 *
 * Usage (from project root):
 *   npx tsx seeds/creators.ts
 *
 * Safe to re-run — upserts on the (stage_name, real_name) unique constraint.
 *
 * CSV columns mapped:
 *   stage_name, real_name, primary_platform, country, gender,
 *   est_following, est_following_int,
 *   wikipedia_url, wikipedia_confirmed (Y → true, anything else → false),
 *   category
 *
 * CSV column skipped:
 *   id  (table uses its own uuid primary key)
 */

import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';

const CSV_PATH = path.join(
  process.env.HOME ?? '',
  'Documents/KK/famerank/famerank_master - famerank_master.csv.csv'
);

function parseCSV(raw: string): Record<string, string>[] {
  const lines = raw.trim().split('\n');
  const headers = lines[0].split(',').map((h) => h.trim());

  return lines.slice(1).map((line) => {
    const values: string[] = [];
    let current = '';
    let inQuotes = false;
    for (const char of line) {
      if (char === '"') {
        inQuotes = !inQuotes;
      } else if (char === ',' && !inQuotes) {
        values.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }
    values.push(current.trim());

    const row: Record<string, string> = {};
    headers.forEach((h, i) => { row[h] = values[i] ?? ''; });
    return row;
  });
}

async function main() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl) throw new Error('NEXT_PUBLIC_SUPABASE_URL missing from .env.local');
  if (!supabaseKey) throw new Error('No Supabase key found in .env.local');

  const supabase = createClient(supabaseUrl, supabaseKey);

  const raw = fs.readFileSync(CSV_PATH, 'utf-8');
  const rows = parseCSV(raw);
  console.log(`Parsed ${rows.length} rows from CSV`);

  const creators = rows.map((r) => ({
    stage_name:          r.stage_name           || null,
    real_name:           r.real_name            || null,
    primary_platform:    r.primary_platform     || null,
    country:             r.country              || null,
    gender:              r.gender               || null,
    est_following:       r.est_following        || null,
    est_following_int:   r.est_following_int ? parseInt(r.est_following_int, 10) : null,
    wikipedia_url:       r.wikipedia_url        || null,
    wikipedia_confirmed: r.wikipedia_confirmed?.toUpperCase() === 'Y',
    category:            r.category             || null,
  }));

  const CHUNK_SIZE = 100;
  let upserted = 0;
  let errors = 0;

  for (let i = 0; i < creators.length; i += CHUNK_SIZE) {
    const chunk = creators.slice(i, i + CHUNK_SIZE);
    const { error } = await supabase
      .from('creators')
      .upsert(chunk, { onConflict: 'stage_name,real_name' });

    if (error) {
      console.error(`\nChunk ${i}–${i + chunk.length - 1} failed:`, error.message);
      errors += chunk.length;
    } else {
      upserted += chunk.length;
      process.stdout.write(`\r  ${upserted} / ${creators.length} upserted…`);
    }
  }

  console.log(`\n\nDone. ${upserted} upserted, ${errors} failed.`);
  if (errors > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
