/**
 * Applies a migration SQL file directly to the Supabase Postgres database
 * using node-postgres (pg) via the Supabase session pooler.
 *
 * Requires SUPABASE_DB_PASSWORD in .env.local.
 * Get it from: Supabase Dashboard → Project Settings → Database → Password
 */

import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

import fs from 'fs';
import path from 'path';
import { Client } from 'pg';

const PROJECT_REF = 'ihdpfixvlbrdjtboyuvo';

const password = process.env.SUPABASE_DB_PASSWORD;
if (!password) {
  console.error('Missing SUPABASE_DB_PASSWORD in .env.local');
  console.error('Get it from: Supabase Dashboard → Project Settings → Database → Connection string → Password');
  process.exit(1);
}

const migrationFile = process.argv[2];
if (!migrationFile) {
  console.error('Usage: npx tsx scripts/run-migration.ts <path/to/migration.sql>');
  process.exit(1);
}

const sql = fs.readFileSync(path.resolve(migrationFile), 'utf-8');

const client = new Client({
  host: `aws-0-us-east-1.pooler.supabase.com`,
  port: 5432,
  database: 'postgres',
  user: `postgres.${PROJECT_REF}`,
  password,
  ssl: { rejectUnauthorized: false },
});

async function main() {
  console.log('Connecting to Supabase…');
  await client.connect();
  console.log('Connected. Applying migration…');
  await client.query(sql);
  console.log('Migration applied successfully.');
  await client.end();
}

main().catch(async (err) => {
  console.error('Migration failed:', err.message);
  await client.end().catch(() => {});
  process.exit(1);
});
