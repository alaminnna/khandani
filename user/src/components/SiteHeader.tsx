'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Moon, Search, ShoppingBag, Sun, Volume2, VolumeX } from 'lucide-react';
import type { Category, PublicSettings } from '@/lib/types';
import { useCartStore } from '@/stores/cartStore';
import { useLangStore } from '@/stores/langStore';
import { useUserThemeStore } from '@/stores/themeStore';
import { isFeedbackEnabled, playFeedback, setFeedbackEnabled } from '@/lib/feedback';
import { cn } from '@/lib/utils';

export function SiteHeader({
  settings,
  categories,
}: {
  settings: PublicSettings;
  categories: Category[];
}) {
  const { lang, setLang } = useLangStore();
  const { theme, toggle: toggleTheme } = useUserThemeStore();
  const [scrolled, setScrolled] = useState(false);
  const [pop, setPop] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const count = useCartStore((s) => s.items.reduce((sum, i) => sum + i.qty, 0));

  useEffect(() => {
    setSoundOn(isFeedbackEnabled());
  }, []);

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setFeedbackEnabled(next);
    if (next) playFeedback('tap');
  };

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (count > 0) {
      setPop(true);
      const t = setTimeout(() => setPop(false), 340);
      return () => clearTimeout(t);
    }
  }, [count]);

  return (
    <header
      className={cn(
        'sticky top-0 z-40 border-b border-border/80 bg-card/98 backdrop-blur transition-shadow duration-200',
        scrolled && 'shadow-md'
      )}
    >
      {settings.promo_bar.enabled && (
        <div
          className="marquee-wrapper flex h-8 items-center overflow-hidden text-[11px] sm:text-xs font-bn font-medium text-gold-50"
          style={{ backgroundColor: settings.promo_bar.bg_color || '#0B2E1F' }}
        >
          <Link
            href={settings.promo_bar.link || '/products'}
            className="animate-top-marquee items-center whitespace-nowrap hover:underline"
          >
            {[0, 1, 2, 3].map((k) => (
              <span key={k} className="inline-flex items-center gap-6 px-6">
                <span>
                  {lang === 'en'
                    ? settings.promo_bar.text_en ||
                      'Cash on delivery nationwide — delivery within 24 hours inside Dhaka!'
                    : settings.promo_bar.text_bn ||
                      'সারা দেশে ক্যাশ অন ডেলিভারি — ঢাকার ভিতরে ২৪ ঘণ্টায় ডেলিভারি!'}
                </span>
                <span aria-hidden="true" className="text-[#E3B341]">•</span>
              </span>
            ))}
          </Link>
        </div>
      )}

      <div
        className={cn(
          'mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 sm:px-6 transition-all duration-200',
          scrolled ? 'h-14' : 'h-16'
        )}
      >
        <Link href="/" prefetch className="flex items-center gap-2 shrink-0 min-w-0">
          <Image
            src={settings.logo}
            alt={settings.site_name}
            width={36}
            height={36}
            priority
            className="h-9 w-9 sm:h-10 sm:w-10 rounded-full border border-gold-200 bg-white object-contain p-0.5 shrink-0"
          />
          <div className="leading-tight min-w-0">
            <span className="font-display text-sm sm:text-lg font-bold text-forest-900 dark:text-[#F8F5EE] block truncate">
              {settings.site_name}
            </span>
            <span className="hidden sm:block font-accent-bn text-xs text-gold-700 dark:text-[#E3B341] truncate">
              {settings.site_name_bn}
            </span>
          </div>
        </Link>

        {/* PC Nav */}
        <nav className="hidden lg:flex items-center gap-1 text-sm font-bn font-medium" aria-label="Main">
          <Link href="/" prefetch className="rounded-lg px-3 py-2 hover:bg-muted">
            {lang === 'en' ? 'Home' : 'হোম'}
          </Link>
          <Link href="/products" prefetch className="rounded-lg px-3 py-2 hover:bg-muted">
            {lang === 'en' ? 'Shop' : 'সব পণ্য'}
          </Link>
          {categories.slice(0, 3).map((c) => (
            <Link
              key={c.id}
              href={`/category/${c.slug}`}
              prefetch
              className="rounded-lg px-3 py-2 hover:bg-muted"
            >
              {lang === 'en' ? c.name : c.name_bn}
            </Link>
          ))}
          <Link href="/track" prefetch className="rounded-lg px-3 py-2 hover:bg-muted">
            {lang === 'en' ? 'Track' : 'অর্ডার ট্র্যাক'}
          </Link>
        </nav>

        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          {/* Visible Language Switch (বাংলা | EN) — Phone & PC */}
          <div
            role="group"
            aria-label="Language switch"
            className="inline-flex h-8 sm:h-9 items-center rounded-full border border-border bg-background p-0.5 text-[10px] sm:text-[11px] font-bn font-semibold"
          >
            <button
              type="button"
              onClick={() => setLang('bn')}
              className={cn(
                'h-full rounded-full px-2 transition-colors',
                lang === 'bn' ? 'bg-forest-900 text-gold-50' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              বাং
            </button>
            <button
              type="button"
              onClick={() => setLang('en')}
              className={cn(
                'h-full rounded-full px-2 font-sans transition-colors',
                lang === 'en' ? 'bg-forest-900 text-gold-50' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              EN
            </button>
          </div>
          {/* Quick Search Link */}
          <Link
            href="/products"
            prefetch
            aria-label={lang === 'en' ? 'Search products' : 'পণ্য খুঁজুন'}
            className="inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full border border-border bg-background text-foreground hover:bg-muted active:scale-95 transition-colors"
          >
            <Search className="h-4 w-4" />
          </Link>
          {/* Sound + Haptic Toggle */}
          <button
            type="button"
            onClick={toggleSound}
            aria-label={soundOn ? 'Mute sound & haptics' : 'Enable sound & haptics'}
            title={soundOn ? 'Sound & Haptics: ON' : 'Sound & Haptics: OFF'}
            className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background text-foreground hover:bg-muted transition-colors"
          >
            {soundOn ? <Volume2 className="h-4 w-4 text-[#A36F0D] dark:text-[#E3B341]" /> : <VolumeX className="h-4 w-4 text-muted-foreground" />}
          </button>
          {/* Dark / Light Mode Toggle */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full border border-border bg-background text-foreground hover:bg-muted active:scale-95 transition-colors"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4 text-[#E3B341]" /> : <Moon className="h-4 w-4" />}
          </button>

          {/* Cart Button (visible on BOTH mobile & desktop) */}
          <Link
            href="/cart"
            prefetch
            aria-label={`Cart (${count})`}
            className="relative inline-flex h-10 items-center gap-1.5 rounded-full bg-[#0B2E1F] px-3 text-sm font-semibold text-[#FBF6EC] hover:bg-[#143d2c] active:scale-95 transition-transform"
          >
            <ShoppingBag className="h-4 w-4" />
            <span
              className={cn(
                'inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#D9A441] px-1.5 text-[11px] font-bold text-[#0B2E1F] tabular-nums',
                pop && 'animate-badge-pop'
              )}
            >
              {count}
            </span>
          </Link>
        </div>
      </div>
    </header>
  );
}
