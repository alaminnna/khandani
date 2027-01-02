'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import type { Category } from '@/lib/types';
import { useLangStore } from '@/stores/langStore';
import { cn } from '@/lib/utils';

export function ProductsToolbar({
  categories,
  initialSearch = '',
  initialCategory = '',
  initialSort = '',
}: {
  categories: Category[];
  initialSearch?: string;
  initialCategory?: string;
  initialSort?: string;
}) {
  const router = useRouter();
  const isEn = useLangStore((s) => s.lang === 'en');
  const [query, setQuery] = useState(initialSearch);
  const [filterOpen, setFilterOpen] = useState(false);

  useEffect(() => {
    setQuery(initialSearch);
  }, [initialSearch]);

  const pushParams = (next: { search?: string; category?: string; sort?: string }, replace = false) => {
    const sp = new URLSearchParams();
    if (next.search?.trim()) sp.set('search', next.search.trim());
    if (next.category) sp.set('category', next.category);
    if (next.sort) sp.set('sort', next.sort);
    const qs = sp.toString();
    const url = qs ? `/products?${qs}` : '/products';
    if (replace) router.replace(url);
    else router.push(url);
  };

  useEffect(() => {
    const q = query.trim();
    const init = initialSearch.trim();
    if (q === init) return;
    const t = window.setTimeout(() => {
      pushParams({ search: query, category: initialCategory, sort: initialSort }, true);
    }, 300);
    return () => window.clearTimeout(t);
  }, [query]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    pushParams({ search: query, category: initialCategory, sort: initialSort });
  };

  const sortOptions = [
    { value: '', label: isEn ? 'Newest' : 'নতুন' },
    { value: 'price_asc', label: isEn ? 'Price: Low → High' : 'কম দাম → বেশি' },
    { value: 'price_desc', label: isEn ? 'Price: High → Low' : 'বেশি দাম → কম' },
  ];

  return (
    <div className="mt-5 space-y-3">
      {/* Search + Filter toggle row */}
      <div className="flex items-center gap-2">
        <form onSubmit={handleSearch} className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B6F65]" />
          <input
            type="text"
            inputMode="search"
            enterKeyHint="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isEn ? 'Search mustard oil...' : 'সরিষার তেল খুঁজুন...'}
            aria-label={isEn ? 'Search products' : 'পণ্য খুঁজুন'}
            className="h-11 w-full rounded-full border border-[#E6DAC6] bg-[#FFFDFA] pl-10 pr-9 text-sm font-bn text-[#0B2E1F] placeholder:text-[#6B6F65] focus:outline-none focus:ring-2 focus:ring-[#D9A441]"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                pushParams({ search: '', category: initialCategory, sort: initialSort });
              }}
              aria-label={isEn ? 'Clear search' : 'সার্চ মুছুন'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full text-[#5B6056] hover:bg-[#F3ECDD]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </form>

        <button
          type="button"
          onClick={() => setFilterOpen((v) => !v)}
          className={cn(
            'inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-xs sm:text-sm font-bn font-semibold transition-colors active:scale-95',
            filterOpen || initialCategory || initialSort
              ? 'border-[#0B2E1F] bg-[#0B2E1F] text-[#E3B341]'
              : 'border-[#E6DAC6] bg-[#FFFDFA] text-[#0B2E1F] hover:bg-[#F3ECDD]'
          )}
        >
          <SlidersHorizontal className="h-4 w-4" />
          <span>{isEn ? 'Filter' : 'ফিল্টার'}</span>
        </button>
      </div>

      {/* Collapsible Filter & Sort Panel */}
      {filterOpen && (
        <div className="rounded-2xl border border-[#E6DAC6] bg-[#FFFDFA] p-4 space-y-3 animate-page-enter">
          <div className="space-y-1.5">
            <p className="font-bn text-[11px] font-semibold text-[#5B6056]">
              {isEn ? 'Category' : 'ক্যাটাগরি'}
            </p>
            <div className="flex flex-wrap gap-2">
              <Link prefetch={false}
                href="/products"
                className={cn(
                  'rounded-full border px-3.5 py-1.5 text-xs font-bn font-semibold transition-colors',
                  !initialCategory
                    ? 'border-[#0B2E1F] bg-[#0B2E1F] text-[#FBF6EC]'
                    : 'border-[#E6DAC6] bg-[#FBF6EC] text-[#0B2E1F] hover:bg-[#F3ECDD]'
                )}
              >
                {isEn ? 'All' : 'সব'}
              </Link>
              {categories.map((c) => (
                <Link prefetch={false}
                  key={c.id}
                  href={`/category/${c.slug}`}
                  className={cn(
                    'rounded-full border px-3.5 py-1.5 text-xs font-bn font-semibold transition-colors',
                    initialCategory === c.slug
                      ? 'border-[#0B2E1F] bg-[#0B2E1F] text-[#FBF6EC]'
                      : 'border-[#E6DAC6] bg-[#FBF6EC] text-[#0B2E1F] hover:bg-[#F3ECDD]'
                  )}
                >
                  {isEn ? c.name : c.name_bn}
                </Link>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 border-t border-[#E6DAC6] pt-3">
            <p className="font-bn text-[11px] font-semibold text-[#5B6056]">
              {isEn ? 'Sort by' : 'সাজান'}
            </p>
            <div className="flex flex-wrap gap-2">
              {sortOptions.map((opt) => (
                <button
                  key={opt.value || 'newest'}
                  type="button"
                  onClick={() =>
                    pushParams({ search: query, category: initialCategory, sort: opt.value })
                  }
                  className={cn(
                    'rounded-full border px-3.5 py-1.5 text-xs font-bn font-semibold transition-colors',
                    initialSort === opt.value
                      ? 'border-[#0B2E1F] bg-[#E3B341] text-[#0B2E1F]'
                      : 'border-[#E6DAC6] bg-[#FBF6EC] text-[#0B2E1F] hover:bg-[#F3ECDD]'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
