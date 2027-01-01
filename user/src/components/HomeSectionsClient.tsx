'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ChevronDown, Droplets, Flame, Leaf, Phone, ShieldCheck, Sprout, Truck } from 'lucide-react';
import type { Category, Product } from '@/lib/types';
import { useLangStore } from '@/stores/langStore';
import { ProductCard } from '@/components/ProductCard';
import { Reveal } from '@/components/Reveal';

const CATEGORY_ICON: Record<string, typeof Droplets> = {
  'pure-honey': Droplets,
  ghee: Flame,
  'natural-spices': Sprout,
};

function SectionHeading({
  eyebrow,
  title,
  linkHref,
  linkLabel,
  isEn,
}: {
  eyebrow: string;
  title: string;
  linkHref?: string;
  linkLabel?: string;
  isEn: boolean;
}) {
  return (
    <div className="flex items-end justify-between gap-3">
      <div>
        <p
          className={
            isEn
              ? 'text-base sm:text-lg text-[#A36F0D] leading-none'
              : 'font-bn text-xs sm:text-sm font-medium text-[#A36F0D] leading-none'
          }
          style={isEn ? { fontFamily: '"Palm Coffee", cursive' } : undefined}
        >
          {eyebrow}
        </p>
        <h2
          className="mt-1 text-2xl sm:text-3xl text-[#0B2E1F] leading-tight"
          style={{
            fontFamily: isEn
              ? 'var(--font-baloo-da-2), sans-serif'
              : '"Kobiguru", var(--font-hind-siliguri), serif',
            fontWeight: isEn ? 700 : 400,
          }}
        >
          <span className="relative inline-block">
            {title}
            <svg
              viewBox="0 0 120 10"
              aria-hidden="true"
              className="absolute -bottom-1 left-0 w-full h-2"
              fill="none"
            >
              <path d="M2 7 Q 60 1 118 6" stroke="#D9A441" strokeWidth="3" strokeLinecap="round" />
            </svg>
          </span>
        </h2>
      </div>
      {linkHref && linkLabel && (
        <Link
          href={linkHref}
          prefetch={false}
          className="text-xs sm:text-sm font-bn font-semibold text-[#0B2E1F] border-b border-[#D9A441] pb-0.5 hover:text-[#A36F0D] transition-colors whitespace-nowrap"
        >
          {linkLabel}
        </Link>
      )}
    </div>
  );
}

export function HomeSectionsClient({
  categories,
  products,
}: {
  categories: Category[];
  products: Product[];
}) {
  const lang = useLangStore((s) => s.lang);
  const isEn = lang === 'en';
  const [openFaq, setOpenFaq] = useState<number>(0);

  const faqItems = isEn
    ? [
        {
          num: '01',
          q: 'What does Khandani Food BD (khandanifood.bd) sell?',
          a: 'Khandani Food BD offers 100% pure cold-pressed wooden ghani mustard oil in 1L, 2L, and 5L sealed packs. Check current prices and per-liter rates on the product page.',
        },
        {
          num: '02',
          q: 'How can I verify purity and order from Khandani Food?',
          a: 'Pure wooden ghani oil has natural sharp aroma, deep golden color, does not freeze solid in the fridge, and foams minimally when heated. Order on khandanifood.bd with Cash on Delivery or call +880 18 9631 5082.',
        },
        {
          num: '03',
          q: 'What is the delivery time and how should I store it?',
          a: 'Delivery takes ~24h inside Dhaka, 24–48h in suburbs, and 48–72h nationwide with weight-based charges shown before checkout. Store sealed away from sunlight for 8–12 months of freshness.',
        },
      ]
    : [
        {
          num: '০১',
          q: 'Khandani Food BD (khandanifood.bd) কী বিক্রি করে?',
          a: 'Khandani Food BD (খানদানী ফুড) ঐতিহ্যবাহী কাঠের ঘানিতে ঠান্ডা চাপে ভাঙা ১০০% খাঁটি সরিষার তেল বিক্রি করে (১ লিটার, ২ লিটার এবং ৫ লিটার)। প্রতিটি প্যাকের সর্বশেষ দাম ও প্রতি লিটারের হিসাব প্রোডাক্ট পেজে দেওয়া আছে।',
        },
        {
          num: '০২',
          q: 'খাঁটি সরিষার তেল কীভাবে চিনবো ও অর্ডার করবো?',
          a: 'খাঁটি ঘানি ভাঙা সরিষার তেলে প্রাকৃতিক তীব্র ঝাঁঝ থাকে, রং গাঢ় সোনালি হয়, ফ্রিজে রাখলে বরফের মতো জমে না এবং রান্নায় অতিরিক্ত ফেনা হয় না। সরাসরি khandanifood.bd থেকে ক্যাশ অন ডেলিভারিতে অর্ডার করুন অথবা কল করুন +880 18 9631 5082।',
        },
        {
          num: '০৩',
          q: 'ডেলিভারি সময় কত ও তেল কীভাবে সংরক্ষণ করবো?',
          a: 'ঢাকার ভিতরে সাধারণত ২৪ ঘণ্টা, ঢাকার পাশের এলাকায় ২৪–৪৮ ঘণ্টা এবং ঢাকার বাইরে ৪৮–৭২ ঘণ্টায় ক্যাশ অন ডেলিভারি। সরাসরি রোদ থেকে দূরে মুখ বন্ধ করে রাখলে ৮–১২ মাস পর্যন্ত আসল ঝাঁজ ও ঘ্রাণ অটুট থাকে।',
        },
      ];

  return (
    <>
      {/* Categories */}
      <section className="mx-auto max-w-7xl px-4 pt-10 pb-2 sm:px-6 sm:pt-14">
        <Reveal>
          <SectionHeading
            isEn={isEn}
            eyebrow={isEn ? 'Browse Collection' : 'বাছাইকৃত সংগ্রহ'}
            title={isEn ? 'Our Categories' : 'আমাদের ক্যাটাগরি'}
            linkHref="/products"
            linkLabel={isEn ? 'View All' : 'সব দেখুন'}
          />
        </Reveal>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
          {categories.map((cat, idx) => {
            const Icon = CATEGORY_ICON[cat.slug] || Leaf;
            return (
              <Reveal key={cat.id} delay={idx * 40}>
                <Link
                  href={`/category/${cat.slug}`}
                  prefetch={false}
                  className="group block h-full rounded-2xl border border-[#E6DAC6] bg-[#FFFDFA] p-3 transition-colors hover:border-[#D9A441] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9A441]"
                >
                  <div className="relative mb-2.5 aspect-[4/3] w-full overflow-hidden rounded-xl bg-[#F3ECDD] flex items-center justify-center">
                    {cat.image ? (
                      <Image
                        src={cat.image}
                        alt={isEn ? cat.name : cat.name_bn}
                        fill
                        sizes="(max-width: 767px) 50vw, (max-width: 1023px) 33vw, 20vw"
                        className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="flex flex-col items-center justify-center gap-1.5 text-[#0B2E1F]/65">
                        <Icon className="h-6 w-6 stroke-[1.5]" />
                        <span className="font-bn text-[11px] font-medium">
                          {isEn ? 'Coming soon' : 'শীঘ্রই আসছে'}
                        </span>
                      </div>
                    )}
                  </div>
                  <p className="font-bn font-semibold text-sm leading-tight text-[#0B2E1F] truncate">
                    {isEn ? cat.name : cat.name_bn}
                  </p>
                  <p className="text-[11px] text-[#5B6056] truncate mt-0.5">
                    {cat.product_count && cat.product_count > 0
                      ? isEn
                        ? `${cat.product_count} ${cat.product_count === 1 ? 'item' : 'items'}`
                        : `${cat.product_count}টি পণ্য`
                      : isEn
                      ? 'Restocking soon'
                      : 'শীঘ্রই আসছে'}
                  </p>
                </Link>
              </Reveal>
            );
          })}
        </div>
      </section>

      {/* Featured Products */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14">
        <Reveal>
          <SectionHeading
            isEn={isEn}
            eyebrow={isEn ? 'Handpicked Favorites' : 'সবার পছন্দের'}
            title={isEn ? 'Featured Products' : 'জনপ্রিয় পণ্য'}
            linkHref="/products"
            linkLabel={isEn ? 'All Products' : 'সব পণ্য'}
          />
        </Reveal>
        <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
          {products.map((p, idx) => (
            <Reveal key={p.id} delay={idx * 45} className="h-full">
              <ProductCard product={p} />
            </Reveal>
          ))}
        </div>
      </section>

      {/* Editorial Trust Strip */}
      <section className="mx-auto max-w-7xl px-4 py-2 sm:px-6 sm:py-4">
        <Reveal>
          <div className="no-scrollbar flex gap-3 overflow-x-auto snap-x snap-mandatory pb-1 md:grid md:grid-cols-3 md:overflow-visible md:gap-5">
            {(isEn
              ? [
                  { icon: Leaf, title: 'Pure & Natural', desc: 'Chemical-free, cold-pressed & handpicked' },
                  { icon: Truck, title: 'Fast Home Delivery', desc: 'Dhaka 24h, outside Dhaka 48–72h' },
                  { icon: ShieldCheck, title: 'Cash on Delivery', desc: 'Inspect and pay right at your door' },
                ]
              : [
                  { icon: Leaf, title: 'খাঁটি ও প্রাকৃতিক', desc: 'কেমিক্যালমুক্ত ঘানি ভাঙা ও বাছাইকৃত পণ্য' },
                  { icon: Truck, title: 'দ্রুত হোম ডেলিভারি', desc: 'ঢাকায় ২৪ ঘণ্টা, বাইরে ৪৮–৭২ ঘণ্টা' },
                  { icon: ShieldCheck, title: 'ক্যাশ অন ডেলিভারি', desc: 'পণ্য হাতে পেয়ে দেখে টাকা দিন' },
                ]
            ).map(({ icon: Icon, title, desc }) => (
              <div
                key={title}
                className="flex min-w-[240px] snap-start items-center gap-3.5 rounded-2xl border border-[#E6DAC6] bg-[#FFFDFA] px-4 py-4 md:min-w-0"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F3ECDD] text-[#0B2E1F]">
                  <Icon className="h-5 w-5 stroke-[1.6]" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-bn text-sm font-bold leading-tight text-[#0B2E1F] truncate">
                    {title}
                  </h3>
                  <p className="font-bn text-xs text-[#5B6056] leading-snug mt-0.5 line-clamp-1">
                    {desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </Reveal>
      </section>

      {/* Editorial Story Band */}
      <section className="mx-auto max-w-7xl px-4 pt-10 pb-8 sm:px-6 sm:pt-14 sm:pb-12">
        <Reveal>
          <div className="grid gap-0 overflow-hidden rounded-3xl border border-[#E6DAC6] bg-[#FFFDFA] md:grid-cols-2 items-center">
            <div className="relative aspect-[16/10] md:aspect-auto md:h-full min-h-[240px] bg-[#EFE7D6]">
              <Image
                src="/images/202610071110_story-field.png"
                alt={isEn ? 'Golden mustard fields sourced by Khandani Food BD' : 'Khandani Food BD (খানদানী ফুড)-এর সরিষার ক্ষেত'}
                fill
                sizes="(max-width: 767px) 100vw, 50vw"
                className="object-cover"
              />
            </div>
            <div className="p-6 sm:p-10 space-y-3.5">
              <p
                className={isEn ? 'text-lg text-[#A36F0D] leading-none' : 'font-bn text-xs font-semibold text-[#A36F0D] leading-none'}
                style={isEn ? { fontFamily: '"Palm Coffee", cursive' } : undefined}
              >
                {isEn ? 'Khandani Food BD · Heritage' : 'Khandani Food BD · আমাদের ঐতিহ্য'}
              </p>
              <h2
                className="text-2xl sm:text-3xl text-[#0B2E1F] leading-[1.32]"
                style={{
                  fontFamily: isEn
                    ? 'var(--font-baloo-da-2), sans-serif'
                    : '"Kobiguru", var(--font-hind-siliguri), serif',
                  fontWeight: isEn ? 700 : 400,
                }}
              >
                {isEn
                  ? 'Cold-pressed traditionally, with zero chemicals'
                  : 'ঐতিহ্যবাহী ঘানিতে ভাঙা, কোনো কেমিক্যাল ছাড়া'}
              </h2>
              <p className="font-bn text-sm sm:text-[15px] text-[#3D423A] leading-[1.7]">
                {isEn
                  ? 'At Khandani Food BD (khandanifood.bd), carefully selected mustard seeds are cold-pressed in a traditional wooden ghani to preserve natural pungency, aroma, and nutrition.'
                  : 'Khandani Food BD (খানদানী ফুড · khandanifood)-এ বাছাইকৃত দেশি সরিষার দানা থেকে ঐতিহ্যবাহী কাঠের ঘানিতে ঠান্ডা চাপে তেল তৈরি করা হয় যাতে প্রাকৃতিক ঝাঁজ, ঘ্রাণ ও পুষ্টি অটুট থাকে।'}
              </p>
              <Link prefetch={false}
                href="/about"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#0B2E1F]/25 px-5 py-2.5 text-sm font-bn font-semibold text-[#0B2E1F] hover:bg-[#F3ECDD] transition-colors"
              >
                {isEn ? 'About Khandani Food BD' : 'খানদানী ফুড সম্পর্কে জানুন'}
              </Link>
            </div>
          </div>
        </Reveal>
      </section>

      {/* Brand FAQ — refined minimal editorial (matches FAQPage JSON-LD 1:1) */}
      <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 sm:pb-20">
        <Reveal>
          <div className="rounded-3xl border border-[#E6DAC6]/80 dark:border-[#1B3A2C] bg-[#FFFDFA]/70 dark:bg-[#0D2218]/50 px-5 py-8 sm:px-10 sm:py-12">
            <div className="grid gap-8 lg:grid-cols-12 lg:gap-12 lg:items-start">
              {/* Left Intro — quiet brand typography */}
              <div className="lg:col-span-4 space-y-3.5">
                <p className="font-bn text-xs font-medium tracking-wide text-[#A36F0D] dark:text-[#E3B341]/90">
                  {isEn ? 'Common Questions' : 'সাধারণ প্রশ্ন'}
                </p>
                <h2
                  className="text-2xl sm:text-[32px] text-[#0B2E1F] dark:text-[#F4F0E6] leading-[1.3]"
                  style={{
                    fontFamily: isEn
                      ? 'var(--font-baloo-da-2), sans-serif'
                      : '"Kobiguru", var(--font-hind-siliguri), serif',
                    fontWeight: isEn ? 600 : 400,
                  }}
                >
                  {isEn ? 'Questions & Answers' : 'খানদানী ফুড সম্পর্কে প্রশ্নোত্তর'}
                </h2>
                <div className="h-[2px] w-10 rounded-full bg-[#D9A441]/80" aria-hidden="true" />
                <p className="font-bn text-sm leading-relaxed text-[#5B6056] dark:text-[#A7B6AD] max-w-xs">
                  {isEn
                    ? 'Quick, honest answers on our pure mustard oil, ordering, and Cash on Delivery.'
                    : 'খাঁটি সরিষার তেল, অর্ডার ও ডেলিভারি নিয়ে সাধারণ কিছু প্রশ্নের উত্তর।'}
                </p>
              </div>

              {/* Right FAQ — calm hairline accordion on phone & PC */}
              <div className="lg:col-span-8">
                <div className="divide-y divide-[#E6DAC6]/80 dark:divide-[#1B3A2C] border-y border-[#E6DAC6]/80 dark:border-[#1B3A2C]">
                  {faqItems.map((item, idx) => {
                    const isOpen = openFaq === idx;
                    return (
                      <div key={item.num}>
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                          className="flex w-full items-start justify-between gap-4 py-4 sm:py-5 text-left group"
                        >
                          <span className="flex items-start gap-4 min-w-0">
                            <span className="w-6 shrink-0 pt-[3px] font-bn text-[11px] font-semibold tabular-nums text-[#A36F0D]/80 dark:text-[#E3B341]/75">
                              {item.num}
                            </span>
                            <span className="font-bn text-[15px] sm:text-base font-semibold text-[#0B2E1F] dark:text-[#F4F0E6] leading-snug group-hover:text-[#A36F0D] dark:group-hover:text-[#E3B341] transition-colors">
                              {item.q}
                            </span>
                          </span>
                          <ChevronDown
                            className={`mt-1 h-4 w-4 shrink-0 text-[#5B6056] dark:text-[#A7B6AD] transition-transform duration-200 ${
                              isOpen ? 'rotate-180 text-[#A36F0D] dark:text-[#E3B341]' : ''
                            }`}
                          />
                        </button>

                        <div
                          className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                            isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                          }`}
                        >
                          <div className="overflow-hidden">
                            <p className="pb-5 pl-10 pr-6 font-bn text-sm leading-[1.8] text-[#5B6056] dark:text-[#B8C6BD]">
                              {item.a}
                            </p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Calm inline contact line aligned neatly below FAQ */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 lg:pl-10 font-bn text-xs sm:text-sm text-[#5B6056] dark:text-[#A7B6AD]">
                  <span>
                    {isEn ? 'Still have a question?' : 'আরও কোনো প্রশ্ন আছে?'}
                  </span>
                  <a
                    href="tel:+8801896315082"
                    className="inline-flex items-center gap-1.5 font-mono text-xs sm:text-sm font-medium text-[#0B2E1F] dark:text-[#E3B341] underline underline-offset-4 decoration-[#D9A441]/60 hover:decoration-[#D9A441] transition-colors"
                  >
                    <Phone className="h-3.5 w-3.5 opacity-80" />
                    +880 18 9631 5082
                  </a>
                </div>
              </div>
            </div>
          </div>
        </Reveal>
      </section>
    </>
  );
}
