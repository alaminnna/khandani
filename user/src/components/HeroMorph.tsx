'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import type { MorphSlideItem } from '@/components/ui/MorphSlider';
import type { HeroSlide } from '@/lib/types';
import { useLangStore } from '@/stores/langStore';

const LOCAL_HERO_FILES = new Set([
  'hero-1.webp',
  'hero-2.webp',
  'hero-3.webp',
  'hero-4.webp',
  'hero-5.webp',
]);

function resolveFastHeroSrc(rawUrl: string): string {
  const clean = (rawUrl || '').split('?')[0];
  const file = clean.split('/').pop() || '';
  // Serve bundled hero WebPs same-origin from Cloudflare Pages edge for instant LCP
  // (zero Render cold-start, zero CORS risk). Custom admin uploads use their full URL.
  if (LOCAL_HERO_FILES.has(file)) {
    return `/images/${file}`;
  }
  return rawUrl;
}

export function HeroMorph({
  slides,
  allSlides = [],
  activeSlide,
  autoplayDelay = 5,
}: {
  slides: MorphSlideItem[];
  allSlides?: HeroSlide[];
  activeSlide?: HeroSlide;
  autoplayDelay?: number;
}) {
  const lang = useLangStore((s) => s.lang);
  const isEn = lang === 'en';
  const count = slides.length;
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const safeIndex = count > 0 ? index % count : 0;
  const currentCms = allSlides[safeIndex] ?? activeSlide;

  const next = useCallback(() => {
    if (count > 1) setIndex((i) => (i + 1) % count);
  }, [count]);

  const prev = useCallback(() => {
    if (count > 1) setIndex((i) => (i - 1 + count) % count);
  }, [count]);

  useEffect(() => {
    if (paused || count <= 1 || autoplayDelay <= 0) return;
    const t = window.setInterval(next, autoplayDelay * 1000);
    return () => window.clearInterval(t);
  }, [paused, count, autoplayDelay, next]);

  const eyebrow = isEn
    ? currentCms?.badge_en || 'Pure Bengali Tradition'
    : currentCms?.badge_bn || 'ঘানি ভাঙা খাঁটি সরিষার তেল';
  const titleText = isEn
    ? currentCms?.title_en || 'Pure Mustard Oil With Real ঝাঁজ'
    : currentCms?.title_bn || 'আসল ঝাঁজের খাঁটি সরিষার তেল';
  const subtitle = isEn
    ? currentCms?.subtitle_en || ''
    : currentCms?.subtitle_bn || 'বাছাইকৃত দেশি সরিষা থেকে কাঠের ঘানিতে ঠান্ডা চাপে ভাঙা — সারা দেশে ক্যাশ অন ডেলিভারি।';
  const ctaPrimary = isEn
    ? currentCms?.button_text_en || 'Order Now'
    : currentCms?.button_text_bn || 'এখনই অর্ডার করুন';
  const ctaSecondary = isEn
    ? currentCms?.secondary_button_text_en || 'Track Order'
    : currentCms?.secondary_button_text_bn || 'অর্ডার ট্র্যাক';

  const parts = titleText.split(/(ঝাঁজ)/);

  return (
    <section
      className="relative overflow-hidden border-b border-border"
      style={{ backgroundColor: '#FBF6EC', color: '#1A1A14' }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="mx-auto grid max-w-7xl items-center lg:grid-cols-12">
        {/* Copy Column (Left on PC, Bottom on Phone) */}
        <div className="order-2 lg:order-1 lg:col-span-6 px-4 py-7 sm:px-8 sm:py-12 lg:py-16 lg:pr-10 space-y-4">
          <p
            key={`badge-${safeIndex}-${lang}`}
            className={
              isEn
                ? 'animate-fade-up text-lg sm:text-2xl text-[#A36F0D] leading-none'
                : 'animate-fade-up font-bn text-xs sm:text-sm font-semibold text-[#A36F0D] leading-none'
            }
            style={isEn ? { fontFamily: '"Palm Coffee", cursive' } : undefined}
          >
            {eyebrow}
          </p>

          <h1
            key={`title-${safeIndex}-${lang}`}
            className="animate-fade-up text-[#0B2E1F] leading-[1.3]"
            style={{
              fontFamily: isEn
                ? 'var(--font-baloo-da-2), var(--font-hind-siliguri), sans-serif'
                : '"Kobiguru", var(--font-hind-siliguri), serif',
              fontSize: 'clamp(2rem, 4.4vw, 3.6rem)',
              letterSpacing: 0,
              fontWeight: isEn ? 700 : 400,
              animationDelay: '40ms',
            }}
          >
            {parts.map((part, i) =>
              part === 'ঝাঁজ' ? (
                <span key={i} className="relative inline-block text-[#C48F14]">
                  {part}
                  <svg
                    viewBox="0 0 120 14"
                    aria-hidden="true"
                    className="absolute -bottom-1 left-0 w-full h-3"
                    fill="none"
                  >
                    <path
                      d="M3 10 Q 60 1 117 9"
                      stroke="#D9A441"
                      strokeWidth="3.5"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>
              ) : (
                <span key={i}>{part}</span>
              )
            )}
          </h1>

          {subtitle && (
            <p
              key={`sub-${safeIndex}-${lang}`}
              className="animate-fade-up font-bn text-[15px] sm:text-[17px] text-[#3D423A] max-w-lg leading-[1.65]"
              style={{ animationDelay: '80ms' }}
            >
              {subtitle}
            </p>
          )}

          <div
            className="animate-fade-up pt-1.5 flex flex-wrap gap-3"
            style={{ animationDelay: '120ms' }}
          >
            <Link
              href={currentCms?.button_link || '/products/khandani-mustard-oil'}
              prefetch
              className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#0B2E1F] px-6 py-2.5 text-sm sm:text-base font-bn font-semibold text-[#FBF6EC] shadow-sm hover:bg-[#143d2c] active:scale-[0.98] transition-colors whitespace-nowrap"
            >
              {ctaPrimary}
              <ArrowRight className="h-4 w-4 text-[#E3B341]" />
            </Link>
            <Link
              href={currentCms?.secondary_button_link || '/track'}
              prefetch
              className="inline-flex min-h-[48px] items-center rounded-xl border border-[#0B2E1F]/25 bg-white/60 px-5 py-2.5 text-sm font-bn font-semibold text-[#0B2E1F] hover:bg-white active:scale-[0.98] transition-colors whitespace-nowrap"
            >
              {ctaSecondary}
            </Link>
          </div>
        </div>

        {/* Instant-Paint CSS Crossfade Slider (Zero black screen, zero WebGL CORS) */}
        <div className="order-1 lg:order-2 lg:col-span-6 relative h-[280px] sm:h-[400px] lg:h-[560px] w-full overflow-hidden lg:rounded-bl-[2rem] bg-[#EFE7D6]">
          {slides.map((s, i) => {
            const active = i === safeIndex;
            const src = resolveFastHeroSrc(s.image);
            return (
              <img
                key={`${src}-${i}`}
                src={src}
                alt={s.alt}
                width={1440}
                height={811}
                loading={i === 0 ? 'eager' : 'lazy'}
                decoding={i === 0 ? 'sync' : 'async'}
                fetchPriority={i === 0 ? 'high' : 'low'}
                className="absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-700 ease-out"
                style={{
                  opacity: active ? 1 : 0,
                  zIndex: active ? 1 : 0,
                  pointerEvents: active ? 'auto' : 'none',
                }}
              />
            );
          })}

          {/* Subtle bottom gradient for dots contrast */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[5]"
            style={{
              background:
                'linear-gradient(to top, rgba(11,46,31,0.28) 0%, rgba(11,46,31,0) 32%)',
            }}
          />

          {/* Prev / Next Arrows */}
          {count > 1 && (
            <>
              <button
                type="button"
                onClick={prev}
                aria-label="Previous slide"
                className="hidden sm:inline-flex absolute left-3 top-1/2 z-10 -translate-y-1/2 h-11 w-11 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-sm hover:bg-black/65 transition-colors"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={next}
                aria-label="Next slide"
                className="hidden sm:inline-flex absolute right-3 top-1/2 z-10 -translate-y-1/2 h-11 w-11 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-sm hover:bg-black/65 transition-colors"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </>
          )}

          {/* Dots Indicator */}
          {count > 1 && (
            <div className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full bg-black/35 px-3 py-1.5 backdrop-blur-sm">
              {slides.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setIndex(i)}
                  aria-label={`Go to slide ${i + 1}`}
                  className="h-2.5 rounded-full transition-all duration-300"
                  style={{
                    width: i === safeIndex ? 22 : 10,
                    backgroundColor: i === safeIndex ? '#E3B341' : 'rgba(255,255,255,0.65)',
                  }}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
