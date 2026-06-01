'use client';

import { useRouter } from 'next/navigation';

const GENDER_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'M', label: 'Male' },
  { value: 'F', label: 'Female' },
  { value: 'M+F', label: 'Co-ed' },
];

interface Props {
  categories:     string[];
  countries:      string[];
  activeCategory: string | null;
  activeCountry:  string | null;
  activeGender:   string | null;
}

function buildHref(category: string | null, country: string | null, gender: string | null) {
  const p = new URLSearchParams();
  if (category) p.set('category',     category);
  if (country)  p.set('home_country', country);
  if (gender)   p.set('gender',       gender);
  const qs = p.toString();
  return `/rankings${qs ? `?${qs}` : ''}`;
}

const selectClass =
  'h-9 pl-3 pr-8 rounded border border-ink-200 bg-white text-sm text-ink-700 font-medium appearance-none cursor-pointer hover:border-ink-400 focus:outline-none focus:border-gold-500 focus:ring-1 focus:ring-gold-500/20 transition-colors';

const chipClass = (active: boolean) =>
  active
    ? 'px-3 py-1 rounded-sm text-[11px] font-semibold bg-ink-950 text-white tracking-wide'
    : 'px-3 py-1 rounded-sm text-[11px] font-semibold text-ink-500 hover:text-ink-950 border border-ink-200 hover:border-ink-400 transition-colors tracking-wide';

export default function RankingsFilters({
  categories,
  countries,
  activeCategory,
  activeCountry,
  activeGender,
}: Props) {
  const router = useRouter();

  return (
    <div className="mb-8 space-y-3">
      {/* Dropdowns row */}
      <div className="flex flex-wrap gap-3 items-center">
        {/* Category */}
        <div className="relative">
          <select
            value={activeCategory ?? ''}
            onChange={(e) =>
              router.push(buildHref(e.target.value || null, activeCountry, activeGender))
            }
            className={selectClass}
            aria-label="Filter by category"
          >
            <option value="">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
          <svg className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-ink-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        </div>

        {/* Country */}
        <div className="relative">
          <select
            value={activeCountry ?? ''}
            onChange={(e) =>
              router.push(buildHref(activeCategory, e.target.value || null, activeGender))
            }
            className={selectClass}
            aria-label="Filter by country"
          >
            <option value="">All Countries</option>
            {countries.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <svg className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-ink-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        </div>
      </div>

      {/* Gender chips */}
      <div className="flex flex-wrap gap-2 items-center">
        <span className="text-[10px] font-semibold uppercase tracking-widest text-ink-400 w-16 flex-shrink-0">
          Gender
        </span>
        {GENDER_OPTIONS.map(({ value, label }) => (
          <button
            key={value || 'all'}
            onClick={() =>
              router.push(buildHref(activeCategory, activeCountry, value || null))
            }
            className={chipClass(value ? activeGender === value : !activeGender)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
