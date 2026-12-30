'use client';

import Image from 'next/image';
import Link from 'next/link';
import { Droplets, Flame, Leaf, ShieldCheck, Sprout, Truck } from 'lucide-react';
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
                        ? `${cat.product_count} item(s)`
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

      {/* Brand FAQ (matches FAQPage JSON-LD 1:1) */}
      <section className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
        <Reveal>
          <SectionHeading
            isEn={isEn}
            eyebrow={isEn ? 'Quick Answers' : 'সাধারণ প্রশ্ন'}
            title={isEn ? 'About Khandani Food BD' : 'খানদানী ফুড সম্পর্কে প্রশ্নোত্তর'}
          />
          <div className="mt-5 grid gap-3 md:grid-cols-3">
            {(isEn
              ? [
                  {
                    q: 'What does Khandani Food BD (khandanifood.bd) sell?',
                    a: 'Khandani Food BD offers 100% pure cold-pressed wooden ghani mustard oil in 1L, 2L, and 5L packs.',
                  },
                  {
                    q: 'How can I order from Khandani Food?',
                    a: 'Order directly on khandanifood.bd with Cash on Delivery, or call +880 18 9631 5082.',
                  },
                  {
                    q: 'What is the delivery time in Bangladesh?',
                    a: 'Typically 24h inside Dhaka, 24–48h in Dhaka suburbs, and 48–72h nationwide.',
                  },
                ]
              : [
                  {
                    q: 'Khandani Food BD (khandanifood.bd) কী বিক্রি করে?',
                    a: 'Khandani Food BD (খানদানী ফুড) ঐতিহ্যবাহী কাঠের ঘানিতে ঠান্ডা চাপে ভাঙা ১০০% খাঁটি সরিষার তেল বিক্রি করে (১ লিটার, ২ লিটার এবং ৫ লিটার)।',
                  },
                  {
                    q: 'Khandani Food থেকে কীভাবে অর্ডার করবো?',
                    a: 'সরাসরি khandanifood.bd ওয়েবসাইট থেকে পণ্য নির্বাচন করে ক্যাশ অন ডেলিভারিতে অর্ডার করতে পারবেন। অথবা কল করুন +880 18 9631 5082 নম্বরে।',
                  },
                  {
                    q: 'সারা বাংলাদেশে ডেলিভারি সময় কত?',
                    a: 'ঢাকার ভিতরে সাধারণত ২৪ ঘণ্টা, ঢাকার পাশের এলাকায় ২৪–৪৮ ঘণ্টা এবং ঢাকার বাইরে ৪৮–৭২ ঘণ্টার মধ্যে ক্যাশ অন ডেলিভারি করা হয়।',
                  },
                ]
            ).map((item) => (
              <details
                key={item.q}
                className="group rounded-2xl border border-[#E6DAC6] bg-[#FFFDFA] p-4 open:border-[#D9A441]"
              >
                <summary className="cursor-pointer list-none font-bn text-sm font-bold text-[#0B2E1F]">
                  {item.q}
                </summary>
                <p className="mt-2 font-bn text-xs sm:text-sm text-[#3D423A] leading-relaxed">
                  {item.a}
                </p>
              </details>
            ))}
          </div>
        </Reveal>
      </section>
    </>
  );
}
