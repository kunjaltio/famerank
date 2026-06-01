import { createServiceClient } from '@/lib/supabase/service';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import Image from 'next/image';
import Link from 'next/link';

type SearchResult = {
  id:                string;
  stage_name:        string;
  real_name:         string | null;
  primary_platform:  string | null;
  est_following:     string | null;
  profile_image_url: string | null;
};

export function generateMetadata({ searchParams }: { searchParams: { q?: string } }) {
  const q = searchParams.q?.trim() ?? '';
  return {
    title: q ? `"${q}" — FameRank Search` : 'Search — FameRank',
  };
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: { q?: string };
}) {
  const query = searchParams.q?.trim() ?? '';
  let results: SearchResult[] = [];

  if (query.length >= 1) {
    const supabase = createServiceClient();

    // Split into words so "mr b" matches "MrBeast"
    const words = query.split(/\s+/).filter(Boolean);

    let q = supabase
      .from('creators')
      .select('id, stage_name, real_name, primary_platform, est_following, est_following_int, profile_image_url');

    for (const word of words) {
      q = q.or(`stage_name.ilike.%${word}%,real_name.ilike.%${word}%`);
    }

    const { data } = await q
      .order('est_following_int', { ascending: false, nullsFirst: false })
      .limit(50);

    results = (data ?? []) as SearchResult[];
  }

  return (
    <div className="min-h-screen bg-white flex flex-col">
      <Header />

      <main className="flex-1 pt-28 pb-24 px-6 lg:px-8">
        <div className="mx-auto max-w-4xl">

          {/* Page header */}
          <div className="mb-10 pb-8 border-b border-ink-200">
            {query ? (
              <>
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-gold-600 mb-3">
                  Search Results
                </p>
                <h1 className="text-3xl sm:text-4xl font-black text-ink-950 tracking-tight">
                  &ldquo;{query}&rdquo;
                </h1>
                <p className="mt-3 text-ink-400 font-light">
                  {results.length > 0
                    ? `${results.length} creator${results.length === 1 ? '' : 's'} found`
                    : 'No creators found'}
                </p>
              </>
            ) : (
              <>
                <h1 className="text-4xl font-black text-ink-950 tracking-tight">Search</h1>
                <p className="mt-3 text-ink-400 font-light">Search for creators by name.</p>
              </>
            )}
          </div>

          {/* Results */}
          {results.length > 0 ? (
            <div className="border border-ink-200 rounded overflow-hidden">
              {results.map((r) => (
                <Link
                  key={r.id}
                  href={`/creator/${r.id}`}
                  className="flex items-center gap-4 px-5 py-4 border-b border-ink-100 last:border-b-0 hover:bg-ink-50 transition-colors group"
                >
                  {/* Avatar */}
                  <div className="w-11 h-11 rounded-full overflow-hidden flex-shrink-0 border border-ink-200 bg-ink-100 flex items-center justify-center text-sm font-bold text-ink-400">
                    {r.profile_image_url ? (
                      <Image
                        src={r.profile_image_url}
                        alt={r.stage_name}
                        width={44}
                        height={44}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      r.stage_name.charAt(0)
                    )}
                  </div>

                  {/* Name + platform */}
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-ink-950 group-hover:text-gold-600 transition-colors truncate">
                      {r.stage_name}
                    </p>
                    <p className="text-xs text-ink-400 mt-0.5 truncate">
                      {[r.real_name !== r.stage_name ? r.real_name : null, r.primary_platform]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>

                  {/* Following */}
                  {r.est_following && (
                    <span className="flex-shrink-0 font-mono font-bold text-ink-600 text-sm tabular-nums">
                      {r.est_following}
                    </span>
                  )}

                  <svg
                    className="w-4 h-4 text-ink-300 flex-shrink-0"
                    fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                  </svg>
                </Link>
              ))}
            </div>
          ) : query ? (
            <div className="border border-ink-200 rounded p-12 text-center">
              <p className="text-ink-400 font-light">
                No creators found for &ldquo;{query}&rdquo;. Try a different name.
              </p>
              <Link
                href="/rankings"
                className="inline-block mt-5 text-sm font-medium text-gold-600 hover:text-gold-500 transition-colors"
              >
                Browse all rankings →
              </Link>
            </div>
          ) : null}

        </div>
      </main>

      <Footer />
    </div>
  );
}
