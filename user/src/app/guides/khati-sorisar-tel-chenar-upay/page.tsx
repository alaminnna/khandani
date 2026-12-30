import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  Droplets,
  Flame,
  Leaf,
  ShieldCheck,
  Snowflake,
  Wind,
  XCircle,
} from 'lucide-react';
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
    icon: Wind,
    tag: 'ঘ্রাণ ও ঝাঁঝ',
    title: 'প্রাকৃতিক তীব্র ঝাঁঝ পরীক্ষা',
    body: 'এক ফোঁটা তেল হাতের তালুতে ঘষে নাকের কাছে নিন। খাঁটি কাঠের ঘানি ভাঙা সরিষার তেলে প্রাকৃতিক তীব্র ঝাঁঝ থাকে, যা নাকে ও চোখে হালকা জ্বালা ধরাতে পারে। কৃত্রিম এসেন্স মেশানো তেলের ঝাঁঝ দ্রুত উবে যায়।',
  },
  {
    num: '২',
    icon: Droplets,
    tag: 'দেখে চিনুন',
    title: 'রং ও স্বাভাবিক ঘনত্ব',
    body: 'আসল সরিষার তেলের রং হয় গভীর সোনালি-বাদামি (গাঢ় আম্বার) এবং এটি সাধারণ সয়াবিন তেলের চেয়ে কিছুটা ঘন। অতিরিক্ত পাতলা বা অস্বাভাবিক উজ্জ্বল হলুদ রং হলে ভেজাল মেশানোর ঝুঁকি থাকে।',
  },
  {
    num: '৩',
    icon: Snowflake,
    tag: 'ফ্রিজ টেস্ট',
    title: '২–৩ ঘণ্টার ফ্রিজ পরীক্ষা',
    body: 'ছোট বাটিতে অল্প তেল নিয়ে ফ্রিজে ২–৩ ঘণ্টা রাখুন। খাঁটি সরিষার তেল বরফের মতো শক্ত হয়ে জমে যাবে না। তবে পাম বা অন্য সস্তা তেল মেশানো থাকলে তলায় সাদা স্তর জমবে বা পুরোটা জমে যেতে পারে।',
  },
  {
    num: '৪',
    icon: Flame,
    tag: 'রান্নায় পরীক্ষা',
    title: 'গরম তেলে ফেনা যাচাই',
    body: 'কড়াইতে তেল গরম করলে খাঁটি সরিষার তেল থেকে হালকা ধোঁয়া ও চমৎকার ঝাঁঝালো গন্ধ ছড়াবে, কিন্তু অতিরিক্ত সাদা ফেনা জমবে না। বেশি ফেনা হলে বুঝতে হবে তেলে ভেজাল বা রাসায়নিক থাকতে পারে।',
  },
  {
    num: '৫',
    icon: Leaf,
    tag: 'বিশ্বস্ত উৎস',
    title: 'কাঠের ঘানির ঠান্ডা চাপ',
    body: 'খোলা ড্রাম বা অস্বাভাবিক কম দামের তেলের বদলে বিশ্বস্ত উৎস থেকে কাঠের ঘানিতে ঠান্ডা চাপে ভাঙা (cold-pressed) সরিষার তেল নিন। এতে প্রাকৃতিক পুষ্টি, আসল ঝাঁজ ও ঘ্রাণ অটুট থাকে।',
  },
];

const COMPARE = [
  {
    label: 'ভাঙানোর তাপমাত্রা',
    ghani: 'ঠান্ডা চাপ (কম তাপ)',
    machine: 'উচ্চ তাপে দ্রুত চূর্ণ',
  },
  {
    label: 'ঝাঁজ ও ঘ্রাণ',
    ghani: 'তীব্র, প্রাকৃতিক ও দীর্ঘস্থায়ী',
    machine: 'হালকা বা কৃত্রিম এসেন্স',
  },
  {
    label: 'রং ও ঘনত্ব',
    ghani: 'গাঢ় সোনালি ও ঘন',
    machine: 'বেশি পাতলা ও হালকা হলুদ',
  },
  {
    label: 'কেমিক্যাল / ভেজাল',
    ghani: 'কোনো কেমিক্যাল নেই',
    machine: 'রিফাইনিং প্রসেসের ঝুঁকি',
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
    <div className="bg-[#FBF6EC] dark:bg-[#071710] font-bn">
      <JsonLd data={articleSchema} />
      <JsonLd data={breadcrumbSchema} />
      <JsonLd data={faqSchema} />

      {/* Hero Editorial Band — matches Homepage typography & palette */}
      <section className="border-b border-[#E6DAC6] dark:border-[#1B3A2C] bg-[#FFFDFA] dark:bg-[#0D2218]">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
          <nav aria-label="Breadcrumb" className="mb-6 text-xs text-[#5B6056] dark:text-[#A7B6AD]">
            <Link href="/" prefetch={false} className="hover:text-[#0B2E1F] dark:hover:text-[#E3B341]">
              হোম
            </Link>{' '}
            /{' '}
            <span className="font-semibold text-[#0B2E1F] dark:text-[#F4F0E6]">
              খাঁটি সরিষার তেল চেনার উপায়
            </span>
          </nav>

          <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7 space-y-4">
              <p
                className="text-sm sm:text-base text-[#A36F0D] dark:text-[#E3B341] leading-none"
                style={{ fontFamily: '"TB Mainak Hatekhori", var(--font-hind-siliguri), cursive' }}
              >
                Khandani Food BD · বিশুদ্ধতার গাইড
              </p>

              <h1
                className="text-3xl sm:text-5xl text-[#0B2E1F] dark:text-[#F4F0E6] leading-[1.3]"
                style={{ fontFamily: '"Kobiguru", var(--font-hind-siliguri), serif' }}
              >
                <span className="relative inline-block text-[#A36F0D] dark:text-[#E3B341]">
                  খাঁটি
                  <svg
                    viewBox="0 0 120 12"
                    aria-hidden="true"
                    className="absolute -bottom-1 left-0 w-full h-2.5"
                    fill="none"
                  >
                    <path
                      d="M3 9 Q 60 1 117 8"
                      stroke="#D9A441"
                      strokeWidth="3.5"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>{' '}
                সরিষার তেল চেনার ৫টি সহজ উপায়
              </h1>

              <p className="text-[15px] sm:text-base leading-[1.75] text-[#3D423A] dark:text-[#C5D1C8] max-w-xl">
                বাজারে ভেজাল ও কৃত্রিম এসেন্স মেশানো তেলের ভিড়ে আসল ঘানি ভাঙা সরিষার তেল চেনা
                জরুরি। ঘরে বসেই কোনো ল্যাব ছাড়াই এই ৫টি সহজ পরীক্ষায় তেলের খাঁটি মান যাচাই
                করতে পারবেন।
              </p>

              <div className="flex flex-wrap items-center gap-2.5 pt-1 text-xs">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E6DAC6] dark:border-[#1B3A2C] bg-[#FBF6EC] dark:bg-[#071710] px-3 py-1.5 font-medium text-[#0B2E1F] dark:text-[#E3B341]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Khandani Food BD (খানদানী ফুড)
                </span>
                <span className="rounded-full border border-[#E6DAC6] dark:border-[#1B3A2C] bg-[#FBF6EC] dark:bg-[#071710] px-3 py-1.5 text-[#5B6056] dark:text-[#A7B6AD]">
                  পড়তে সময়: ~৩ মিনিট
                </span>
                <span className="rounded-full border border-[#E6DAC6] dark:border-[#1B3A2C] bg-[#FBF6EC] dark:bg-[#071710] px-3 py-1.5 text-[#5B6056] dark:text-[#A7B6AD]">
                  হালনাগাদ: ডিসেম্বর ২০২৬
                </span>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="overflow-hidden rounded-3xl border border-[#E6DAC6] dark:border-[#1B3A2C] bg-[#F7F0DD] shadow-[0_14px_34px_rgba(11,46,31,0.10)]">
                <img
                  src="/images/hero-3.webp"
                  alt="ঐতিহ্যবাহী কাঠের ঘানি ও খাঁটি সরিষার তেল — Khandani Food BD"
                  width={1200}
                  height={675}
                  className="aspect-[16/10] w-full object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 space-y-14">
        {/* 5 Test Cards — clean editorial grid */}
        <section>
          <div className="mb-7">
            <p
              className="text-sm text-[#A36F0D] dark:text-[#E3B341] leading-none"
              style={{ fontFamily: '"TB Mainak Hatekhori", var(--font-hind-siliguri), cursive' }}
            >
              ঘরোয়া যাচাই পদ্ধতি
            </p>
            <h2
              className="mt-1 text-2xl sm:text-3xl text-[#0B2E1F] dark:text-[#F4F0E6]"
              style={{ fontFamily: '"Kobiguru", var(--font-hind-siliguri), serif' }}
            >
              <span className="relative inline-block">
                ৫টি সহজ পরীক্ষা
                <svg
                  viewBox="0 0 120 10"
                  aria-hidden="true"
                  className="absolute -bottom-1 left-0 w-full h-2"
                  fill="none"
                >
                  <path
                    d="M2 7 Q 60 1 118 6"
                    stroke="#D9A441"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
            </h2>
          </div>

          <div className="grid gap-4 sm:gap-5 md:grid-cols-2">
            {TESTS.map(({ num, icon: Icon, tag, title, body }, idx) => (
              <article
                key={num}
                className={`group rounded-2xl border border-[#E6DAC6] dark:border-[#1B3A2C] bg-[#FFFDFA] dark:bg-[#0D2218] p-5 sm:p-6 transition-colors hover:border-[#D9A441] ${
                  idx === 4 ? 'md:col-span-2' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0B2E1F] text-[#E3B341] font-bold text-base shadow-sm">
                      {num}
                    </span>
                    <div>
                      <p className="text-[11px] font-semibold text-[#A36F0D] dark:text-[#E3B341] leading-none">
                        {tag}
                      </p>
                      <h3 className="mt-1 text-lg sm:text-xl font-bold text-[#0B2E1F] dark:text-[#F4F0E6] leading-snug">
                        {title}
                      </h3>
                    </div>
                  </div>
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F3ECDD] dark:bg-[#102C1F] text-[#0B2E1F] dark:text-[#E3B341]">
                    <Icon className="h-4.5 w-4.5 stroke-[1.75]" />
                  </div>
                </div>
                <p className="text-sm sm:text-[15px] leading-[1.8] text-[#3D423A] dark:text-[#C5D1C8]">
                  {body}
                </p>
              </article>
            ))}
          </div>
        </section>

        {/* Wooden Ghani vs Machine Comparison Table */}
        <section className="rounded-3xl border border-[#E6DAC6] dark:border-[#1B3A2C] bg-[#FFFDFA] dark:bg-[#0D2218] p-5 sm:p-8">
          <div className="mb-5">
            <h2
              className="text-2xl sm:text-3xl text-[#0B2E1F] dark:text-[#F4F0E6]"
              style={{ fontFamily: '"Kobiguru", var(--font-hind-siliguri), serif' }}
            >
              কাঠের ঘানি বনাম মেশিন তেল
            </h2>
            <p className="mt-1 text-sm text-[#5B6056] dark:text-[#A7B6AD]">
              কেনার আগে এক নজরে আসল পার্থক্য দেখে নিন।
            </p>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-[#E6DAC6] dark:border-[#1B3A2C]">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead className="bg-[#0B2E1F] text-[#FBF6EC]">
                <tr>
                  <th className="px-4 py-3 font-semibold">বৈশিষ্ট্য</th>
                  <th className="px-4 py-3 font-semibold text-[#E3B341]">কাঠের ঘানি (খাঁটি)</th>
                  <th className="px-4 py-3 font-semibold text-[#C5D1C8]">মেশিন / রিফাইন্ড</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6DAC6] dark:divide-[#1B3A2C]">
                {COMPARE.map((row) => (
                  <tr key={row.label} className="bg-[#FFFDFA] dark:bg-[#0D2218]">
                    <td className="px-4 py-3 font-bold text-[#0B2E1F] dark:text-[#F4F0E6] whitespace-nowrap">
                      {row.label}
                    </td>
                    <td className="px-4 py-3 text-emerald-800 dark:text-emerald-300 font-medium">
                      <span className="inline-flex items-center gap-1.5">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        {row.ghani}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[#5B6056] dark:text-[#A7B6AD]">
                      <span className="inline-flex items-center gap-1.5">
                        <XCircle className="h-4 w-4 shrink-0 opacity-70" />
                        {row.machine}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Signature Deep Forest Green CTA Card */}
        <section className="overflow-hidden rounded-3xl bg-[#0B2E1F] border border-[#D9A441]/40 shadow-[0_18px_42px_rgba(11,46,31,0.18)]">
          <div className="grid gap-6 p-6 sm:p-10 md:grid-cols-12 md:items-center">
            <div className="md:col-span-8 space-y-3">
              <p className="text-xs font-semibold tracking-wide text-[#E3B341]">
                Khandani Food BD · khandanifood.bd
              </p>
              <h2
                className="text-2xl sm:text-4xl text-[#FBF6EC] leading-[1.3]"
                style={{ fontFamily: '"Kobiguru", var(--font-hind-siliguri), serif' }}
              >
                বিশ্বস্ত কাঠের ঘানির আসল{' '}
                <span className="text-[#E3B341]">ঝাঁজালো</span> তেল
              </h2>
              <p className="text-sm sm:text-[15px] text-[#C5D1C8] leading-relaxed max-w-xl">
                বাছাইকৃত দেশি সরিষা থেকে ঠান্ডা চাপে ভাঙা ১০০% খাঁটি সরিষার তেল — ১ লিটার, ২ লিটার
                এবং ৫ লিটার প্যাকে। সারা দেশে ক্যাশ অন ডেলিভারি, পণ্য হাতে পেয়ে টাকা দিন।
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                <Link
                  href="/products/khandani-mustard-oil"
                  prefetch={false}
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#D9A441] px-6 py-2.5 text-sm font-bold text-[#0B2E1F] hover:bg-[#E3B341] transition-colors"
                >
                  দাম ও প্যাক দেখুন
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/delivery-return"
                  prefetch={false}
                  className="inline-flex min-h-[48px] items-center rounded-xl border border-[#FBF6EC]/30 px-5 py-2.5 text-sm font-semibold text-[#FBF6EC] hover:bg-white/10 transition-colors"
                >
                  ডেলিভারি চার্জ জানুন
                </Link>
              </div>
            </div>
            <div className="md:col-span-4 flex justify-center">
              <div className="overflow-hidden rounded-2xl border border-[#D9A441]/50 bg-[#F7F0DD] p-2 max-w-[260px]">
                <img
                  src="/images/oil-all-variants.webp"
                  alt="Khandani Mustard Oil 1L, 2L, and 5L packs"
                  width={600}
                  height={600}
                  className="aspect-square w-full object-contain rounded-xl"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Brand FAQ Section */}
        <section className="space-y-5">
          <div>
            <p
              className="text-sm text-[#A36F0D] dark:text-[#E3B341] leading-none"
              style={{ fontFamily: '"TB Mainak Hatekhori", var(--font-hind-siliguri), cursive' }}
            >
              সাধারণ প্রশ্ন
            </p>
            <h2
              className="mt-1 text-2xl sm:text-3xl text-[#0B2E1F] dark:text-[#F4F0E6]"
              style={{ fontFamily: '"Kobiguru", var(--font-hind-siliguri), serif' }}
            >
              প্রশ্নোত্তর
            </h2>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            {FAQS.map((f) => (
              <details
                key={f.q}
                className="rounded-2xl border border-[#E6DAC6] dark:border-[#1B3A2C] bg-[#FFFDFA] dark:bg-[#0D2218] p-5 open:border-[#D9A441]"
              >
                <summary className="cursor-pointer list-none font-bold text-sm sm:text-[15px] text-[#0B2E1F] dark:text-[#F4F0E6] leading-snug">
                  {f.q}
                </summary>
                <p className="mt-2.5 text-xs sm:text-sm text-[#3D423A] dark:text-[#C5D1C8] leading-relaxed">
                  {f.a}
                </p>
              </details>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
