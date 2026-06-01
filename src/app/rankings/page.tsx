import { createServiceClient } from '@/lib/supabase/service';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import RankingsFilters from '@/components/rankings/RankingsFilters';
import Image from 'next/image';
import Link from 'next/link';
import { formatCount } from '@/lib/format';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Global Rankings — FameRank',
  description: 'The definitive creator rankings across all platforms, ranked by reach and influence.',
};

type Creator = {
  id: string;
  stage_name: string;
  real_name: string | null;
  primary_platform: string | null;
  country: string | null;
  gender: string | null;
  est_following: string | null;
  est_following_int: number | null;
  category: string | null;
  profile_image_url: string | null;
};

const VALID_PER_PAGE = [10, 25, 50] as const;

function rankStyle(rank: number): string {
  if (rank === 1) return 'text-2xl font-black text-gold-500 tabular-nums';
  if (rank === 2) return 'text-2xl font-black text-gold-400 tabular-nums';
  if (rank === 3) return 'text-2xl font-black text-gold-400 tabular-nums';
  return 'text-2xl font-bold text-ink-700 tabular-nums';
}

function buildPageHref(
  params: { category?: string | null; home_country?: string | null; gender?: string | null; per_page?: number },
  page: number,
) {
  const p = new URLSearchParams();
  if (params.category)    p.set('category',     params.category);
  if (params.home_country) p.set('home_country', params.home_country);
  if (params.gender)      p.set('gender',       params.gender);
  if (params.per_page && params.per_page !== 25) p.set('per_page', String(params.per_page));
  if (page > 1) p.set('page', String(page));
  const qs = p.toString();
  return `/rankings${qs ? `?${qs}` : ''}`;
}

export default async function RankingsPage({
  searchParams,
}: {
  searchParams: { category?: string; home_country?: string; gender?: string; page?: string; per_page?: string };
}) {
  const supabase = createServiceClient();

  const activeCategory    = searchParams.category     ?? null;
  const activeHomeCountry = searchParams.home_country ?? null;

  // Whitelist-validate gender — reject 'All', empty string, or any unknown value
  const VALID_GENDERS = new Set(['M', 'F', 'M+F']);
  const activeGender = VALID_GENDERS.has(searchParams.gender ?? '')
    ? (searchParams.gender as string)
    : null;

  const perPage: number = VALID_PER_PAGE.includes(
    parseInt(searchParams.per_page ?? '25', 10) as typeof VALID_PER_PAGE[number]
  )
    ? parseInt(searchParams.per_page!, 10)
    : 25;

  const page   = Math.max(1, parseInt(searchParams.page ?? '1', 10));
  const offset = (page - 1) * perPage;

  // Count via HEAD (avoids HTTP 206 / Content-Range parsing issues in Next.js fetch).
  // Data via plain GET with Range — separate queries so count never blocks data.
  let countQ = supabase.from('creators').select('*', { count: 'exact', head: true });
  if (activeCategory)    countQ = countQ.eq('category',     activeCategory);
  if (activeHomeCountry) countQ = countQ.eq('home_country', activeHomeCountry);
  if (activeGender)      countQ = countQ.eq('gender',       activeGender);

  let dataQ = supabase
    .from('creators')
    .select(
      'id, stage_name, real_name, primary_platform, country, gender, est_following, est_following_int, category, profile_image_url',
    )
    .order('est_following_int', { ascending: false, nullsFirst: false })
    .range(offset, offset + perPage - 1);
  if (activeCategory)    dataQ = dataQ.eq('category',     activeCategory);
  if (activeHomeCountry) dataQ = dataQ.eq('home_country', activeHomeCountry);
  if (activeGender)      dataQ = dataQ.eq('gender',       activeGender);

  const [catResult, countryResult, countResult, dataResult] = await Promise.all([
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

    countQ,
    dataQ,
  ]);

  const seenCat = new Set<string>();
  const categories = (catResult.data ?? [])
    .map((r) => r.category as string)
    .filter((c): c is string => Boolean(c) && !seenCat.has(c) && seenCat.add(c) !== undefined);

  const seenCountry = new Set<string>();
  const countries = (countryResult.data ?? [])
    .map((r) => r.home_country as string)
    .filter((c): c is string => Boolean(c) && !seenCountry.has(c) && seenCountry.add(c) !== undefined);

  const rows       = (dataResult.data   ?? []) as Creator[];
  const totalCount = countResult.count  ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / perPage));

  const pageHrefParams = { category: activeCategory, home_country: activeHomeCountry, gender: activeGender, per_page: perPage };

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
            perPage={perPage}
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
                    <tr className="bg-ink-800 border-b border-ink-700">
                      <th className="px-5 py-3.5 text-left text-[10px] font-bold uppercase tracking-widest text-ink-300 w-16">
                        #
                      </th>
                      <th className="px-5 py-3.5 text-left text-[10px] font-bold uppercase tracking-widest text-ink-300">
                        Creator
                      </th>
                      <th className="px-5 py-3.5 text-left text-[10px] font-bold uppercase tracking-widest text-ink-300 hidden md:table-cell">
                        Platform
                      </th>
                      <th className="px-5 py-3.5 text-left text-[10px] font-bold uppercase tracking-widest text-ink-300 hidden lg:table-cell">
                        Country
                      </th>
                      <th className="px-5 py-3.5 text-right text-[10px] font-bold uppercase tracking-widest text-ink-300">
                        Following
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-100">
                    {rows.map((creator, i) => {
                      const rank = offset + i + 1;
                      return (
                        <tr key={creator.id} className="hover:bg-ink-50 transition-colors group">

                          {/* Rank */}
                          <td className="px-5 py-3">
                            <span className={rankStyle(rank)}>{rank}</span>
                          </td>

                          {/* Creator */}
                          <td className="px-5 py-3">
                            <Link href={`/creator/${creator.id}`} className="flex items-center gap-3">
                              {/* Avatar — 44px */}
                              <div className="w-11 h-11 rounded-full bg-ink-100 border border-ink-200 flex-shrink-0 overflow-hidden flex items-center justify-center text-ink-600 font-bold text-sm">
                                {creator.profile_image_url ? (
                                  <Image
                                    src={creator.profile_image_url}
                                    alt={creator.stage_name}
                                    width={44}
                                    height={44}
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
                                {/* Category pill */}
                                {creator.category && (
                                  <span className="inline-block mt-1 px-1.5 py-px text-[9px] font-semibold uppercase tracking-wider text-ink-400 border border-ink-200 rounded-sm leading-tight">
                                    {creator.category}
                                  </span>
                                )}
                              </div>
                            </Link>
                          </td>

                          {/* Platform */}
                          <td className="px-5 py-3 text-sm text-ink-500 hidden md:table-cell">
                            {creator.primary_platform ?? '—'}
                          </td>

                          {/* Country */}
                          <td className="px-5 py-3 text-sm text-ink-400 hidden lg:table-cell">
                            {creator.country ?? '—'}
                          </td>

                          {/* Following */}
                          <td className="px-5 py-3 text-right">
                            <span className="font-mono font-bold text-ink-800 tabular-nums text-sm">
                              {creator.est_following ?? formatCount(creator.est_following_int)}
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
                  {offset + 1}–{Math.min(offset + perPage, totalCount)} of {totalCount.toLocaleString()}
                </p>

                <div className="flex items-center gap-2">
                  {page > 1 ? (
                    <Link
                      href={buildPageHref(pageHrefParams, page - 1)}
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
                      href={buildPageHref(pageHrefParams, page + 1)}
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
