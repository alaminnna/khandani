'use client';

import { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { MorphSlideItem } from '@/components/ui/MorphSlider';
import type { HeroSlide } from '@/lib/types';
import { useLangStore } from '@/stores/langStore';

const MorphSlider = dynamic(
  () => import('@/components/ui/MorphSlider'),
  { ssr: false }
);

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
  if (LOCAL_HERO_FILES.has(file)) {
    return `/images/${file}`;
  }
  return rawUrl;
}

const DEFAULT_ACCENT_WORDS = [
  'ঝাঁজের',
  'ঝাঁজ',
  'আস্থা',
  'জাদু',
  'খাঁটি',
  'Flavor',
  'Trust',
  'Pure',
];

function splitWithAccent(
  title: string,
  customAccent?: string
): { before: string; accent: string; after: string } | null {
  const candidates = customAccent?.trim()
    ? [customAccent.trim(), ...DEFAULT_ACCENT_WORDS]
    : DEFAULT_ACCENT_WORDS;
  for (const word of candidates) {
    const idx = title.indexOf(word);
    if (idx !== -1) {
      return {
        before: title.slice(0, idx),
        accent: word,
        after: title.slice(idx + word.length),
      };
    }
  }
  return null;
}

export function HeroMorph({
  slides,
  allSlides = [],
  activeSlide,
  autoplayDelay = 5,
  startingPriceBdt,
}: {
  slides: MorphSlideItem[];
  allSlides?: HeroSlide[];
  activeSlide?: HeroSlide;
  autoplayDelay?: number;
  startingPriceBdt?: number;
}) {
  const lang = useLangStore((s) => s.lang);
  const isEn = lang === 'en';
  const count = slides.length;
  const [index, setIndex] = useState(0);

  const safeIndex = count > 0 ? index % count : 0;
  const currentCms = allSlides[safeIndex] ?? activeSlide;

  // Same-origin WebP items -> instant Cloudflare Edge load, zero CORS, WebGL melt effect works cleanly
  const resolvedSlides = useMemo(
    () => slides.map((s) => ({ ...s, image: resolveFastHeroSrc(s.image) })),
    [slides]
  );

  const poster = resolvedSlides[0];

  const eyebrow = isEn
    ? currentCms?.badge_en || 'Pure Bengali Tradition'
    : currentCms?.badge_bn || 'ঘানি ভাঙা খাঁটি সরিষার তেল';
  const titleText = isEn
    ? currentCms?.title_en || 'Pure Mustard Oil With Real ঝাঁজ'
    : currentCms?.title_bn || 'আসল ঝাঁজের খাঁটি সরিষার তেল';
  const subtitle = isEn
    ? currentCms?.subtitle_en || ''
    : currentCms?.subtitle_bn ||
      'বাছাইকৃত দেশি সরিষা থেকে কাঠের ঘানিতে ঠান্ডা চাপে ভাঙা — সারা দেশে ক্যাশ অন ডেলিভারি।';
  const ctaPrimary = isEn
    ? currentCms?.button_text_en || 'Order Now'
    : currentCms?.button_text_bn || 'এখনই অর্ডার করুন';
  const ctaSecondary = isEn
    ? currentCms?.secondary_button_text_en || 'Track Order'
    : currentCms?.secondary_button_text_bn || 'অর্ডার ট্র্যাক';

  const customAccent = isEn
    ? (currentCms as HeroSlide & { accent_word_en?: string })?.accent_word_en
    : (currentCms as HeroSlide & { accent_word_bn?: string })?.accent_word_bn;
  const accentMatch = splitWithAccent(titleText, customAccent);

  return (
    <section className="kf-hero-section relative overflow-hidden border-b border-border transition-colors duration-200">
      <div className="mx-auto grid max-w-7xl items-center lg:grid-cols-12">
        {/* Copy Column (Left on PC, Bottom on Phone) */}
        <div className="order-2 lg:order-1 lg:col-span-6 px-4 py-8 sm:px-8 sm:py-12 lg:py-16 lg:pr-10 space-y-5">
          <p
            key={`badge-${safeIndex}-${lang}`}
            className={
              isEn
                ? 'kf-hero-eyebrow animate-fade-up text-lg sm:text-2xl leading-none'
                : 'kf-hero-eyebrow animate-fade-up font-bn text-xs sm:text-sm font-semibold leading-none'
            }
            style={isEn ? { fontFamily: '"Palm Coffee", cursive' } : undefined}
          >
            {eyebrow}
          </p>

          <h1
            key={`title-${safeIndex}-${lang}`}
            className="kf-hero-title animate-fade-up leading-[1.3]"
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
            {accentMatch ? (
              <>
                <span>{accentMatch.before}</span>
                <span className="kf-hero-accent relative inline-block whitespace-nowrap">
                  {accentMatch.accent}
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
                <span>{accentMatch.after}</span>
              </>
            ) : (
              <span>{titleText}</span>
            )}
          </h1>

          {subtitle && (
            <p
              key={`sub-${safeIndex}-${lang}`}
              className="kf-hero-subtitle animate-fade-up font-bn text-[15px] sm:text-[17px] max-w-lg leading-[1.65]"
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
              prefetch={false}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#0B2E1F] px-6 py-2.5 text-sm sm:text-base font-bn font-semibold text-[#FBF6EC] shadow-sm hover:bg-[#143d2c] active:scale-[0.98] transition-colors whitespace-nowrap"
            >
              {ctaPrimary}
              <ArrowRight className="h-4 w-4 text-[#E3B341]" />
            </Link>
            <Link
              href={currentCms?.secondary_button_link || '/track'}
              prefetch={false}
              className="kf-hero-secondary inline-flex min-h-[48px] items-center rounded-xl px-5 py-2.5 text-sm font-bn font-semibold active:scale-[0.98] transition-colors whitespace-nowrap"
            >
              {ctaSecondary}
            </Link>
          </div>

          {typeof startingPriceBdt === 'number' && startingPriceBdt > 0 && (
            <p className="animate-fade-up font-bn text-xs sm:text-[13px] font-medium text-[#5B6056] dark:text-[#C5D1C8]" style={{ animationDelay: '160ms' }}>
              {isEn
                ? `Starts from ৳${startingPriceBdt} · 1L / 2L / 5L · Cash on Delivery nationwide`
                : `৳${String(startingPriceBdt).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)])} থেকে শুরু · ১/২/৫ লিটার · সারা দেশে ক্যাশ অন ডেলিভারি`}
            </p>
          )}
        </div>

        {/* Instant SSR Poster + Transparent WebGL MorphSlider Melt Effect (Zero black flash, touch-swipe enabled) */}
        <div className="kf-hero-media order-1 lg:order-2 lg:col-span-6 relative h-[280px] sm:h-[400px] lg:h-[560px] w-full overflow-hidden lg:rounded-bl-[2rem]">
          {poster && (
            <img
              src={poster.image}
              alt={poster.alt}
              width={1440}
              height={811}
              loading="eager"
              decoding="sync"
              fetchPriority="high"
              className="absolute inset-0 h-full w-full object-cover object-center"
            />
          )}

          <div className="absolute inset-0 z-[2]">
            <MorphSlider
              items={resolvedSlides}
              transition="melt"
              duration={1.1}
              intensity={0.55}
              scale={2.4}
              aberration={0.35}
              drift={0.4}
              autoplay={autoplayDelay > 0}
              autoplayDelay={autoplayDelay > 0 ? autoplayDelay : 5}
              loop
              radius={0}
              overlayColor="#0B2E1F"
              showCaptions={false}
              showControls
              showIndicators
              onIndexChange={setIndex}
            />
          </div>

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[5]"
            style={{
              background:
                'linear-gradient(to top, rgba(11,46,31,0.16) 0%, rgba(11,46,31,0) 28%)',
            }}
          />
        </div>
      </div>
    </section>
  );
}
