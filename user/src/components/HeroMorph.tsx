'use client';

import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { MorphSlideItem } from '@/components/ui/MorphSlider';
import type { HeroSlide } from '@/lib/types';
import { useLangStore } from '@/stores/langStore';

const MorphSlider = dynamic(
  () => import('@/components/ui/MorphSlider'),
  { ssr: false }
);

export function HeroMorph({
  slides,
  activeSlide,
  autoplayDelay = 5,
}: {
  slides: MorphSlideItem[];
  activeSlide?: HeroSlide;
  autoplayDelay?: number;
}) {
  const lang = useLangStore((s) => s.lang);
  const poster = slides[0];
  const isEn = lang === 'en';

  const eyebrow = isEn
    ? activeSlide?.badge_en || 'Pure Bengali Tradition'
    : activeSlide?.badge_bn || 'ঘানি ভাঙা খাঁটি সরিষার তেল';
  const titleText = isEn
    ? activeSlide?.title_en || 'Mustard oil you can trust, with the ঝাঁজ you remember'
    : activeSlide?.title_bn || 'খাঁটি সরিষার তেল, সেই চেনা ঝাঁজ';
  const subtitle = isEn
    ? activeSlide?.subtitle_en || ''
    : activeSlide?.subtitle_bn || 'ঘানিতে ভাঙা ১০০% প্রাকৃতিক সরিষার তেল ও প্রিমিয়াম খেজুর — সারাদেশে ক্যাশ অন ডেলিভারি।';
  const ctaPrimary = isEn
    ? activeSlide?.button_text_en || 'Order Now'
    : activeSlide?.button_text_bn || 'এখনই অর্ডার করুন';
  const ctaSecondary = isEn
    ? activeSlide?.secondary_button_text_en || 'Track Order'
    : activeSlide?.secondary_button_text_bn || 'অর্ডার ট্র্যাক';

  // Highlight "ঝাঁজ" in mustard gold with drawn underline flourish
  const parts = titleText.split(/(ঝাঁজ)/);

  return (
    <section
      className="relative overflow-hidden border-b border-border"
      style={{ backgroundColor: '#FBF6EC', color: '#1A1A14' }}
    >
      <div className="mx-auto grid max-w-7xl items-center lg:grid-cols-12">
        {/* Copy Column (Left on PC, Bottom on Phone) */}
        <div className="order-2 lg:order-1 lg:col-span-6 px-4 py-7 sm:px-8 sm:py-12 lg:py-16 lg:pr-10 space-y-4">
          <p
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
            className="animate-fade-up text-[#0B2E1F] leading-[1.3]"
            style={{
              fontFamily: isEn
                ? 'var(--font-baloo-da-2), var(--font-hind-siliguri), sans-serif'
                : '"Kobiguru", var(--font-hind-siliguri), serif',
              fontSize: 'clamp(2rem, 4.4vw, 3.6rem)',
              letterSpacing: 0,
              fontWeight: isEn ? 700 : 400,
              animationDelay: '50ms',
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
              className="animate-fade-up font-bn text-[15px] sm:text-[17px] text-[#3D423A] max-w-lg leading-[1.65]"
              style={{ animationDelay: '100ms' }}
            >
              {subtitle}
            </p>
          )}

          <div
            className="animate-fade-up pt-1.5 flex flex-wrap gap-3"
            style={{ animationDelay: '150ms' }}
          >
            <Link
              href={activeSlide?.button_link || '/products'}
              prefetch
              className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#0B2E1F] px-6 py-2.5 text-sm sm:text-base font-bn font-semibold text-[#FBF6EC] shadow-sm hover:bg-[#143d2c] active:scale-[0.98] transition-colors whitespace-nowrap"
            >
              {ctaPrimary}
              <ArrowRight className="h-4 w-4 text-[#E3B341]" />
            </Link>
            <Link
              href={activeSlide?.secondary_button_link || '/track'}
              prefetch
              className="inline-flex min-h-[48px] items-center rounded-xl border border-[#0B2E1F]/25 bg-white/60 px-5 py-2.5 text-sm font-bn font-semibold text-[#0B2E1F] hover:bg-white active:scale-[0.98] transition-colors whitespace-nowrap"
            >
              {ctaSecondary}
            </Link>
          </div>
        </div>

        {/* Bright Image Slider Column (Top on Phone, Right on PC) — very light shadow */}
        <div className="order-1 lg:order-2 lg:col-span-6 relative h-[300px] sm:h-[400px] lg:h-[560px] w-full overflow-hidden lg:rounded-bl-[2rem] bg-[#EFE7D6]">
          {poster && (
            <Image
              src={poster.image}
              alt={poster.alt}
              fill
              priority
              sizes="(max-width: 1023px) 100vw, 50vw"
              className="object-cover object-center"
            />
          )}

          <div className="absolute inset-0">
            <MorphSlider
              items={slides}
              intensity={0.42}
              aberration={0.2}
              drift={0.25}
              autoplay={autoplayDelay > 0}
              autoplayDelay={autoplayDelay > 0 ? autoplayDelay : 5}
              loop
              radius={0}
              showControls
              showIndicators
            />
          </div>

          {/* Very light subtle edge fade only — keeps photo bright and crisp */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[5]"
            style={{
              background:
                'linear-gradient(to top, rgba(11,46,31,0.14) 0%, rgba(11,46,31,0) 28%)',
            }}
          />
        </div>
      </div>
    </section>
  );
}
