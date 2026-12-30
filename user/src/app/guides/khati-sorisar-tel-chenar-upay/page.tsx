import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, ShieldCheck } from 'lucide-react';
import { JsonLd } from '@/components/JsonLd';

export const revalidate = 3600;

const PAGE_URL = 'https://khandanifood.bd/guides/khati-sorisar-tel-chenar-upay';

export const metadata: Metadata = {
  title: {
    absolute: 'খাঁটি সরিষার তেল চেনার ৫টি উপায় | Khandani Food BD',
  },
  description:
    'খাঁটি ঘানি ভাঙা সরিষার তেল চেনার ৫টি সহজ ঘরোয়া পরীক্ষা — ঝাঁঝ, রং, ফ্রিজ টেস্ট, ফেনা ও কাঠের ঘানি উৎস। ভেজাল তেল থেকে পরিবারকে বাঁচান।',
  keywords: [
    'খাঁটি সরিষার তেল চেনার উপায়',
    'ঘানি ভাঙা সরিষার তেল',
    'সরিষার তেল পরীক্ষা',
    'khati sorisar tel chenar upay',
    'pure mustard oil test bangladesh',
    'Khandani Food BD',
  ],
  alternates: {
    canonical: '/guides/khati-sorisar-tel-chenar-upay',
  },
  openGraph: {
    type: 'article',
    url: PAGE_URL,
    title: 'খাঁটি সরিষার তেল চেনার ৫টি উপায় | Khandani Food BD',
    description:
      'খাঁটি ঘানি ভাঙা সরিষার তেল চেনার ৫টি সহজ ঘরোয়া পরীক্ষা — ঝাঁঝ, রং, ফ্রিজ টেস্ট, ফেনা ও কাঠের ঘানি উৎস।',
    images: [
      {
        url: '/images/og-khandani.jpg',
        width: 1200,
        height: 630,
        alt: 'খাঁটি সরিষার তেল চেনার উপায় — Khandani Food BD',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    site: '@khandanifood',
    title: 'খাঁটি সরিষার তেল চেনার ৫টি উপায় | Khandani Food BD',
    description:
      'ঘরে বসেই খাঁটি ঘানি ভাঙা সরিষার তেল যাচাই করার ৫টি পরীক্ষিত উপায়।',
    images: ['/images/og-khandani.jpg'],
  },
};

const TESTS = [
  {
    num: '১',
    title: 'প্রাকৃতিক তীব্র ঝাঁঝ ও ঘ্রাণ পরীক্ষা',
    body: 'এক ফোঁটা তেল হাতের তালুতে ঘষে নাকের কাছে নিন। খাঁটি কাঠের ঘানি ভাঙা সরিষার তেলে প্রাকৃতিক তীব্র ঝাঁঝ থাকে, যা নাকে ও চোখে হালকা জ্বালা ধরাতে পারে। কৃত্রিম এসেন্স মেশানো তেলের ঝাঁঝ দ্রুত উবে যায় এবং রান্নায় আসল ঘ্রাণ থাকে না।',
  },
  {
    num: '২',
    title: 'রং ও ঘনত্ব যাচাই',
    body: 'আসল সরিষার তেলের রং হয় গভীর সোনালি-বাদামি (গাঢ় আম্বার) এবং এটি সাধারণ সয়াবিন তেলের চেয়ে কিছুটা ঘন। অতিরিক্ত পাতলা বা অস্বাভাবিক উজ্জ্বল হলুদ রং হলে ভেজাল বা কৃত্রিম রং মেশানোর সম্ভাবনা থাকে।',
  },
  {
    num: '৩',
    title: 'ফ্রিজ টেস্ট (সহজ ঘরোয়া পরীক্ষা)',
    body: 'একটি ছোট বাটিতে অল্প সরিষার তেল নিয়ে ফ্রিজে ২–৩ ঘণ্টা রাখুন। খাঁটি সরিষার তেল বরফের মতো শক্ত হয়ে জমে যাবে না। তবে পাম বা অন্য সস্তা তেল মেশানো থাকলে তলায় সাদা স্তর জমবে বা পুরোটা জমে যেতে পারে।',
  },
  {
    num: '৪',
    title: 'রান্নার সময় ফেনা পরীক্ষা',
    body: 'কড়াইতে তেল গরম করলে খাঁটি সরিষার তেল থেকে হালকা ধোঁয়া ও চমৎকার ঝাঁঝালো গন্ধ ছড়াবে, কিন্তু অতিরিক্ত সাদা ফেনা জমবে না। রান্নার সময় বেশি ফেনা হলে বুঝতে হবে তেলে ভেজাল বা রাসায়নিক থাকতে পারে।',
  },
  {
    num: '৫',
    title: 'উৎস ও ভাঙানোর পদ্ধতি জানুন',
    body: 'খোলা ড্রাম বা অস্বাভাবিক কম দামের তেলের বদলে বিশ্বস্ত উৎস থেকে কাঠের ঘানিতে ঠান্ডা চাপে ভাঙা (cold-pressed) সরিষার তেল নিন। এতে প্রাকৃতিক পুষ্টি, ঝাঁজ ও ঘ্রাণ অটুট থাকে।',
  },
];

const FAQS = [
  {
    q: 'কাঠের ঘানি ভাঙা তেল আর মেশিন তেলের পার্থক্য কী?',
    a: 'কাঠের ঘানিতে ধীর গতিতে ঠান্ডা চাপে তেল বের করা হয়, তাই তাপমাত্রা বাড়ে না এবং প্রাকৃতিক ঝাঁজ ও পুষ্টি অটুট থাকে। দ্রুতগতির মেশিন বা রিফাইন্ড তেলে অতিরিক্ত তাপে অনেক সময় আসল ঘ্রাণ ও গুণাগুণ কমে যায়।',
  },
  {
    q: 'খাঁটি সরিষার তেল কতদিন ভালো থাকে?',
    a: 'সরাসরি রোদ থেকে দূরে, ঠান্ডা ও শুষ্ক জায়গায় মুখ বন্ধ করে রাখলে খাঁটি সরিষার তেল সাধারণত ৮–১২ মাস পর্যন্ত ভালো থাকে।',
  },
  {
    q: 'Khandani Food BD-এর সরিষার তেল কীভাবে অর্ডার করবো?',
    a: 'সরাসরি khandanifood.bd থেকে ১ লিটার, ২ লিটার বা ৫ লিটার প্যাক নির্বাচন করে সারা দেশে ক্যাশ অন ডেলিভারিতে অর্ডার করতে পারেন। প্রয়োজনে কল করুন +880 18 9631 5082।',
  },
];

export default function PurityGuidePage() {
  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: 'খাঁটি সরিষার তেল চেনার ৫টি সহজ উপায়',
    description:
      'খাঁটি ঘানি ভাঙা সরিষার তেল চেনার ৫টি সহজ ঘরোয়া পরীক্ষা — ঝাঁঝ, রং, ফ্রিজ টেস্ট, ফেনা ও কাঠের ঘানি উৎস।',
    image: ['https://khandanifood.bd/images/og-khandani.jpg'],
    datePublished: '2026-12-31',
    dateModified: '2026-12-31',
    inLanguage: 'bn',
    author: {
      '@type': 'Organization',
      name: 'Khandani Food BD',
      url: 'https://khandanifood.bd',
    },
    publisher: {
      '@type': 'Organization',
      name: 'Khandani Food BD',
      logo: {
        '@type': 'ImageObject',
        url: 'https://khandanifood.bd/images/khandani-logo.png',
      },
    },
    mainEntityOfPage: PAGE_URL,
  };

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://khandanifood.bd' },
      { '@type': 'ListItem', position: 2, name: 'খাঁটি সরিষার তেল চেনার উপায়', item: PAGE_URL },
    ],
  };

  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQS.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };

  return (
    <article className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14 font-bn">
      <JsonLd data={articleSchema} />
      <JsonLd data={breadcrumbSchema} />
      <JsonLd data={faqSchema} />

      <nav aria-label="Breadcrumb" className="mb-5 text-xs text-muted-foreground">
        <Link href="/" prefetch={false} className="hover:text-foreground">
          হোম
        </Link>{' '}
        / <span className="text-foreground font-semibold">খাঁটি সরিষার তেল চেনার উপায়</span>
      </nav>

      <header className="space-y-4">
        <p className="text-xs font-semibold tracking-wide text-[#A36F0D] dark:text-[#E3B341]">
          Khandani Food BD · গাইড
        </p>
        <h1 className="text-3xl sm:text-4xl font-bold leading-[1.3] text-foreground">
          খাঁটি সরিষার তেল চেনার ৫টি সহজ উপায়
        </h1>
        <p className="text-base sm:text-lg leading-relaxed text-muted-foreground">
          বাজারে ভেজাল ও কৃত্রিম এসেন্স মেশানো তেলের ভিড়ে আসল ঘানি ভাঙা সরিষার তেল চেনা জরুরি।
          ঘরে বসেই কোনো ল্যাব ছাড়াই এই ৫টি সহজ পরীক্ষায় তেলের খাঁটি মান যাচাই করতে পারবেন।
        </p>
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            লেখক: Khandani Food BD (খানদানী ফুড)
          </span>
          <span>•</span>
          <span>হালনাগাদ: ডিসেম্বর ২০২৬</span>
        </div>
      </header>

      <section className="mt-10 space-y-5">
        {TESTS.map((t) => (
          <div
            key={t.num}
            className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-2"
          >
            <h2 className="text-lg sm:text-xl font-bold text-foreground flex items-center gap-2.5">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#0B2E1F] text-xs font-bold text-[#E3B341]">
                {t.num}
              </span>
              {t.title}
            </h2>
            <p className="text-sm sm:text-[15px] leading-[1.8] text-muted-foreground">
              {t.body}
            </p>
          </div>
        ))}
      </section>

      <section className="mt-10 rounded-3xl border border-[#D9A441]/50 bg-[#FBF6EC] dark:bg-[#0D2218] p-6 sm:p-8 space-y-4">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="h-6 w-6 shrink-0 text-[#0B2E1F] dark:text-[#E3B341] mt-0.5" />
          <div className="space-y-1.5">
            <h2 className="text-xl font-bold text-[#0B2E1F] dark:text-[#F4F0E6]">
              বিশ্বস্ত কাঠের ঘানির সরিষার তেল খুঁজছেন?
            </h2>
            <p className="text-sm sm:text-[15px] text-[#3D423A] dark:text-[#C5D1C8] leading-relaxed">
              Khandani Food BD (khandanifood.bd)-এ পাচ্ছেন বাছাইকৃত দেশি সরিষা থেকে কাঠের ঘানিতে
              ঠান্ডা চাপে ভাঙা ১০০% খাঁটি সরিষার তেল — ১ লিটার, ২ লিটার এবং ৫ লিটার প্যাকে। সারা
              দেশে ক্যাশ অন ডেলিভারি।
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3 pt-1">
          <Link
            href="/products/khandani-mustard-oil"
            prefetch={false}
            className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#0B2E1F] px-5 py-2.5 text-sm font-semibold text-[#FBF6EC] hover:bg-[#143d2c] transition-colors"
          >
            দাম ও প্যাক দেখুন
            <ArrowRight className="h-4 w-4 text-[#E3B341]" />
          </Link>
          <Link
            href="/delivery-return"
            prefetch={false}
            className="inline-flex min-h-[46px] items-center rounded-xl border border-[#0B2E1F]/25 dark:border-[#E3B341]/40 px-5 py-2.5 text-sm font-semibold text-[#0B2E1F] dark:text-[#F4F0E6] hover:bg-muted transition-colors"
          >
            ডেলিভারি চার্জ জানুন
          </Link>
        </div>
      </section>

      <section className="mt-10 space-y-4">
        <h2 className="text-2xl font-bold text-foreground">সাধারণ প্রশ্নোত্তর</h2>
        <div className="space-y-3">
          {FAQS.map((f) => (
            <details
              key={f.q}
              className="rounded-2xl border border-border bg-card p-4 sm:p-5 open:border-[#D9A441]"
            >
              <summary className="cursor-pointer list-none font-bold text-sm sm:text-base text-foreground">
                {f.q}
              </summary>
              <p className="mt-2 text-sm text-muted-foreground leading-relaxed">{f.a}</p>
            </details>
          ))}
        </div>
      </section>
    </article>
  );
}
