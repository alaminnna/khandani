'use client';

import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { useLangStore } from '@/stores/langStore';

export function DocsHeader({
  eyebrowBn,
  eyebrowEn,
  titleBn,
  titleEn,
  subtitleBn,
  subtitleEn,
  updatedBn = 'সর্বশেষ আপডেট: ডিসেম্বর ২০২৬',
  updatedEn = 'Last updated: December 2026',
}: {
  eyebrowBn: string;
  eyebrowEn: string;
  titleBn: string;
  titleEn: string;
  subtitleBn: string;
  subtitleEn: string;
  updatedBn?: string;
  updatedEn?: string;
}) {
  const isEn = useLangStore((s) => s.lang === 'en');

  return (
    <header className="space-y-4 border-b border-border pb-8">
      <Link prefetch={false}
        href="/"
        className="inline-flex items-center gap-1.5 text-xs font-bn font-semibold text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        {isEn ? 'Back to Home' : 'হোমে ফিরুন'}
      </Link>

      <div className="space-y-2.5">
        <p
          className="text-lg sm:text-xl text-[#A36F0D] dark:text-[#E3B341] leading-tight"
          style={{
            fontFamily: isEn
              ? '"Palm Coffee", cursive'
              : '"TB Mainak Hatekhori", var(--font-hind-siliguri), cursive',
          }}
        >
          {isEn ? eyebrowEn : eyebrowBn}
        </p>

        <h1
          className="text-3xl sm:text-5xl text-foreground leading-[1.25]"
          style={{
            fontFamily: isEn
              ? 'var(--font-baloo-da-2), sans-serif'
              : '"Kobiguru", var(--font-hind-siliguri), serif',
            fontWeight: isEn ? 700 : 400,
          }}
        >
          <span className="relative inline-block">
            {isEn ? titleEn : titleBn}
            <svg
              viewBox="0 0 220 12"
              aria-hidden="true"
              className="absolute -bottom-1 left-0 w-full h-2.5"
              fill="none"
            >
              <path
                d="M2 8 Q 110 1 218 7"
                stroke="#D9A441"
                strokeWidth="3"
                strokeLinecap="round"
              />
            </svg>
          </span>
        </h1>

        <p className="max-w-2xl pt-2 font-bn text-[15px] sm:text-base leading-[1.75] text-muted-foreground">
          {isEn ? subtitleEn : subtitleBn}
        </p>

        <p className="inline-flex items-center rounded-full border border-border bg-muted/60 px-3 py-1 font-bn text-[11px] font-medium text-muted-foreground">
          {isEn ? updatedEn : updatedBn}
        </p>
      </div>
    </header>
  );
}

export function DocsSection({
  number,
  titleBn,
  titleEn,
  children,
}: {
  number: string;
  titleBn: string;
  titleEn: string;
  children: React.ReactNode;
}) {
  const isEn = useLangStore((s) => s.lang === 'en');
  return (
    <section className="rounded-2xl border border-border bg-card p-6 sm:p-8 space-y-4">
      <div className="flex items-baseline gap-3">
        <span className="font-mono text-xs font-bold text-[#A36F0D] dark:text-[#E3B341]">
          {number}
        </span>
        <h2 className="font-bn text-xl sm:text-2xl font-bold text-foreground leading-snug">
          {isEn ? titleEn : titleBn}
        </h2>
      </div>
      <div className="font-bn text-[15px] leading-[1.85] text-muted-foreground space-y-3">
        {children}
      </div>
    </section>
  );
}

export function Bi({ bn, en }: { bn: React.ReactNode; en: React.ReactNode }) {
  const isEn = useLangStore((s) => s.lang === 'en');
  return <>{isEn ? en : bn}</>;
}
