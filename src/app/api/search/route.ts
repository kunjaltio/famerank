import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/service';

export async function GET(req: NextRequest) {
  const q     = req.nextUrl.searchParams.get('q')?.trim() ?? '';
  const limit = Math.min(parseInt(req.nextUrl.searchParams.get('limit') ?? '6', 10), 20);

  if (q.length < 1) return NextResponse.json({ results: [] });

  const supabase = createServiceClient();

  const { data: creators, error } = await supabase
    .from('creators')
    .select('id, stage_name, real_name, primary_platform, est_following, est_following_int, profile_image_url')
    .or(`stage_name.ilike.%${q}%,real_name.ilike.%${q}%`)
    .order('est_following_int', { ascending: false, nullsFirst: false })
    .limit(limit);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const results = (creators ?? []).map((c) => ({
    id:                c.id,
    stage_name:        c.stage_name,
    real_name:         c.real_name,
    primary_platform:  c.primary_platform,
    est_following:     c.est_following,
    est_following_int: c.est_following_int,
    profile_image_url: c.profile_image_url,
  }));

  return NextResponse.json({ results });
}
