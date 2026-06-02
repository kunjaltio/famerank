import { createServiceClient } from '@/lib/supabase/service';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import RankingsFilters from '@/components/rankings/RankingsFilters';
import Image from 'next/image';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Global Rankings — FameRank',
  description: 'The definitive creator rankings across all platforms, ranked by reach and influence.',
};

type RankingRow = {
  rank_position: number;
  famerank_score: number | null;
  global_rank: number | null;
  normalised_score: number | null;
  creators: {
    id: string;
    stage_name: string;
    real_name: string | null;
    primary_platform: string | null;
    country: string | null;
    home_country: string | null;
    gender: string | null;
    category: string | null;
    profile_image_url: string | null;
  };
};

const PER_PAGE = 10;

function buildPageHref(
  params: { category?: string | null; home_country?: string | null; gender?: string | null },
  page: number,
) {
  const p = new URLSearchParams();
  if (params.category)     p.set('category',     params.category);
  if (params.home_country) p.set('home_country', params.home_country);
  if (params.gender)       p.set('gender',       params.gender);
  if (page > 1)            p.set('page',         String(page));
  const qs = p.toString();
  return `/rankings${qs ? `?${qs}` : ''}`;
}

export default async function RankingsPage({
  searchParams,
}: {
  searchParams: { category?: string; home_country?: string; gender?: string; page?: string };
}) {
  const supabase = createServiceClient();

  const activeCategory    = searchParams.category     ?? null;
  const activeHomeCountry = searchParams.home_country ?? null;
  const activeGender      = searchParams.gender       ?? null;
  const page              = Math.max(1, parseInt(searchParams.page ?? '1', 10) || 1);
  const offset            = (page - 1) * PER_PAGE;

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

  const embeddedSelect = [
    'rank_position',
    'famerank_score',
    'global_rank',
    'normalised_score',
    'creators!creator_id!inner(id,stage_name,real_name,primary_platform,country,home_country,gender,category,profile_image_url)',
  ].join(',');

  // Base params shared by both count and data fetches.
  const baseParams = new URLSearchParams({ period: 'eq.alltime' });
  if (activeCategory)    baseParams.set('creators.category',     `eq.${activeCategory}`);
  if (activeHomeCountry) baseParams.set('creators.home_country', `eq.${activeHomeCountry}`);
  if (activeGender)      baseParams.set('creators.gender',       `eq.${activeGender}`);

  const rankingsBase = `${supabaseUrl}/rest/v1/rankings`;
  const authHeaders  = { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}` };

  // Count: HEAD request with Prefer: count=exact.
  const countParams = new URLSearchParams(baseParams);
  countParams.set('select', embeddedSelect);

  // Data: same filters + pagination.
  const dataParams = new URLSearchParams(baseParams);
  dataParams.set('select', embeddedSelect);
  dataParams.set('order',  'rank_position.asc');
  dataParams.set('limit',  String(PER_PAGE));
  dataParams.set('offset', String(offset));

  const [catResult, countryResult, countRes, dataRes] = await Promise.all([
    supabase
      .from('creators')
      .select('category')
      .not('category', 'is', null)
      .order('category'),

    supabase
      .from('creators')
      .select('home_country')
      .not('home_country', 'is', null)
      .order('home_country'),

    fetch(`${rankingsBase}?${countParams}`, {
      method:  'HEAD',
      headers: { ...authHeaders, Prefer: 'count=exact' },
      cache:   'no-store',
    }),

    fetch(`${rankingsBase}?${dataParams}`, {
      headers: { ...authHeaders },
      cache:   'no-store',
    }),
  ]);

  const seenCat = new Set<string>();
  const categories = (catResult.data ?? [])
    .map((r) => r.category as string)
    .filter((c): c is string => Boolean(c) && !seenCat.has(c) && seenCat.add(c) !== undefined);

  const seenCountry = new Set<string>();
  const countries = (countryResult.data ?? [])
    .map((r) => r.home_country as string)
    .filter((c): c is string => Boolean(c) && !seenCountry.has(c) && seenCountry.add(c) !== undefined);

  const rows: RankingRow[] = dataRes.ok ? await dataRes.json() : [];

  const contentRange = countRes.headers.get('content-range') ?? '';
  const totalCount   = parseInt(contentRange.split('/')[1] ?? '0', 10) || 0;
  const totalPages   = Math.max(1, Math.ceil(totalCount / PER_PAGE));

  const filterParams = { category: activeCategory, home_country: activeHomeCountry, gender: activeGender };

  return (
    <div className="min-h-screen bg-white flex flex-col">
      <Header />

      <main className="flex-1 pt-28 pb-24 px-6 lg:px-8">
        <div className="mx-auto max-w-5xl">

          {/* Page header */}
          <div className="mb-10 pb-8 border-b border-ink-200">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-gold-600 mb-3">
              All Platforms · All-Time
            </p>
            <h1 className="text-4xl sm:text-5xl font-black text-ink-950 tracking-tight">
              Creator Rankings
            </h1>
            <p className="mt-3 text-ink-500 font-light max-w-xl">
              Ranked by FameRank Score — combining platform following, engagement, and global recognition.{' '}
              <span className="text-ink-400">{totalCount.toLocaleString()} creators</span>
            </p>
          </div>

          {/* Filters */}
          <RankingsFilters
            categories={categories}
            countries={countries}
            activeCategory={activeCategory}
            activeCountry={activeHomeCountry}
            activeGender={activeGender}
          />

          {/* Table */}
          {rows.length === 0 ? (
            <div className="border border-ink-200 rounded p-12 text-center text-ink-400">
              No creators match these filters.
            </div>
          ) : (
            <>
              <div className="border border-ink-200 rounded overflow-hidden">
                <table className="w-full">
                  <thead>
                    <tr className="bg-ink-100 border-b border-ink-200">
                      <th className="px-5 py-3.5 text-left text-[10px] font-semibold uppercase tracking-widest text-ink-400 w-14">
                        #
                      </th>
                      <th className="px-5 py-3.5 text-left text-[10px] font-semibold uppercase tracking-widest text-ink-400">
                        Creator
                      </th>
                      <th className="px-5 py-3.5 text-left text-[10px] font-semibold uppercase tracking-widest text-ink-400 hidden md:table-cell">
                        Platform
                      </th>
                      <th className="px-5 py-3.5 text-left text-[10px] font-semibold uppercase tracking-widest text-ink-400 hidden lg:table-cell">
                        Country
                      </th>
                      <th className="px-5 py-3.5 text-right text-[10px] font-semibold uppercase tracking-widest text-ink-400">
                        FameRank Score
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-100">
                    {rows.map((row) => {
                      const creator = row.creators;
                      return (
                        <tr key={creator.id} className="hover:bg-ink-50 transition-colors group">

                          {/* Rank */}
                          <td className="px-5 py-4">
                            <span className="text-sm font-bold text-gold-500 tabular-nums">
                              {row.rank_position}
                            </span>
                          </td>

                          {/* Creator */}
                          <td className="px-5 py-4">
                            <Link href={`/creator/${creator.id}`} className="flex items-center gap-3">
                              <div className="w-9 h-9 rounded-full bg-ink-100 border border-ink-200 flex-shrink-0 overflow-hidden flex items-center justify-center text-ink-600 font-bold text-sm">
                                {creator.profile_image_url ? (
                                  <Image
                                    src={creator.profile_image_url}
                                    alt={creator.stage_name}
                                    width={36}
                                    height={36}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  creator.stage_name?.charAt(0) ?? '?'
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="font-semibold text-ink-900 group-hover:text-gold-600 transition-colors text-sm leading-snug">
                                  {creator.stage_name}
                                </div>
                                {creator.real_name && creator.real_name !== creator.stage_name && (
                                  <div className="text-[11px] text-ink-400 leading-snug truncate">
                                    {creator.real_name}
                                  </div>
                                )}
                              </div>
                            </Link>
                          </td>

                          {/* Platform */}
                          <td className="px-5 py-4 text-sm text-ink-500 hidden md:table-cell">
                            {creator.primary_platform ?? '—'}
                          </td>

                          {/* Country */}
                          <td className="px-5 py-4 text-sm text-ink-400 hidden lg:table-cell">
                            {creator.country ?? '—'}
                          </td>

                          {/* FameRank Score */}
                          <td className="px-5 py-4 text-right">
                            <span className="font-mono font-bold text-ink-800 tabular-nums text-sm">
                              {row.normalised_score != null
                                ? row.normalised_score.toFixed(1)
                                : '—'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              <div className="mt-6 flex items-center justify-between">
                <p className="text-sm text-ink-400">
                  {offset + 1}–{Math.min(offset + PER_PAGE, totalCount)} of {totalCount.toLocaleString()}
                </p>
                <div className="flex items-center gap-2">
                  {page > 1 ? (
                    <Link
                      href={buildPageHref(filterParams, page - 1)}
                      className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-ink-600 border border-ink-200 rounded hover:border-ink-400 hover:text-ink-950 transition-colors"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                      </svg>
                      Previous
                    </Link>
                  ) : (
                    <span className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-ink-300 border border-ink-100 rounded cursor-not-allowed select-none">
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                      </svg>
                      Previous
                    </span>
                  )}
                  <span className="px-3 py-2 text-sm text-ink-500">
                    Page {page} of {totalPages}
                  </span>
                  {page < totalPages ? (
                    <Link
                      href={buildPageHref(filterParams, page + 1)}
                      className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-ink-600 border border-ink-200 rounded hover:border-ink-400 hover:text-ink-950 transition-colors"
                    >
                      Next
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                      </svg>
                    </Link>
                  ) : (
                    <span className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-ink-300 border border-ink-100 rounded cursor-not-allowed select-none">
                      Next
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                      </svg>
                    </span>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}
