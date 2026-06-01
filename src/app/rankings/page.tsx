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

export default async function RankingsPage({
  searchParams,
}: {
  searchParams: { category?: string; home_country?: string; gender?: string };
}) {
  const supabase = createServiceClient();

  const activeCategory   = searchParams.category     ?? null;
  const activeHomeCountry = searchParams.home_country ?? null;
  const activeGender     = searchParams.gender       ?? null;

  // Fetch distinct filter options in parallel with the main query
  const [catResult, countryResult, creatorsResult] = await Promise.all([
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

    (() => {
      let q = supabase
        .from('creators')
        .select(
          'id, stage_name, real_name, primary_platform, country, gender, est_following, est_following_int, category, profile_image_url'
        )
        .order('est_following_int', { ascending: false, nullsFirst: false });
      if (activeCategory)    q = q.eq('category',     activeCategory);
      if (activeHomeCountry) q = q.eq('home_country', activeHomeCountry);
      if (activeGender)      q = q.eq('gender',       activeGender);
      return q;
    })(),
  ]);

  const seenCat = new Set<string>();
  const categories = (catResult.data ?? [])
    .map((r) => r.category as string)
    .filter((c): c is string => Boolean(c) && !seenCat.has(c) && seenCat.add(c) !== undefined);

  const seenCountry = new Set<string>();
  const countries = (countryResult.data ?? [])
    .map((r) => r.home_country as string)
    .filter((c): c is string => Boolean(c) && !seenCountry.has(c) && seenCountry.add(c) !== undefined);

  const rows = (creatorsResult.data ?? []) as Creator[];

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
              <span className="text-ink-400">{rows.length.toLocaleString()} creators</span>
            </p>
          </div>

          {/* Filters (client component — dropdowns + chips) */}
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
                      Following
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {rows.map((creator, i) => (
                    <tr key={creator.id} className="hover:bg-ink-50 transition-colors group">
                      <td className="px-5 py-4">
                        <span className="text-sm font-bold text-ink-300 tabular-nums">{i + 1}</span>
                      </td>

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

                      <td className="px-5 py-4 text-sm text-ink-500 hidden md:table-cell">
                        {creator.primary_platform ?? '—'}
                      </td>

                      <td className="px-5 py-4 text-sm text-ink-400 hidden lg:table-cell">
                        {creator.country ?? '—'}
                      </td>

                      <td className="px-5 py-4 text-right">
                        <span className="font-mono font-bold text-ink-800 tabular-nums text-sm">
                          {creator.est_following ?? formatCount(creator.est_following_int)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}
