import dotenv from 'dotenv'; dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
async function main() {
  const { data } = await sb.from('creators').select('primary_platform').limit(800);
  const vals = [...new Set(data?.map((r: { primary_platform: string }) => r.primary_platform).filter(Boolean))].sort() as string[];
  const withSlash = vals.filter(v => v.includes('/'));
  console.log('Total distinct platforms:', vals.length);
  console.log('Compound:', withSlash.slice(0, 14));
  console.log('Singles:', vals.filter(v => !v.includes('/')).slice(0, 10));
}
main().catch(console.error);
