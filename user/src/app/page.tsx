import type { Metadata } from 'next';
import { getActiveProducts, getCategories, getHeroSlides, getPublicSettings } from '@/lib/api-server';
import { HeroMorph } from '@/components/HeroMorph';
import { HomeSectionsClient } from '@/components/HomeSectionsClient';
import { JsonLd } from '@/components/JsonLd';

export const runtime = 'edge';
export const revalidate = 5;

export const metadata: Metadata = {
  title: {
    absolute: 'Khandani Food BD | খানদানী ফুড — খাঁটি ঘানি সরিষার তেল',
  },
  description:
    'Khandani Food BD (khandanifood.bd) — খানদানী ফুড। ঐতিহ্যবাহী কাঠের ঘানিতে ভাঙা খাঁটি সরিষার তেল (1L/2L/5L), আসল ঝাঁজ ও ঘ্রাণ, সারা দেশে ক্যাশ অন ডেলিভারি।',
  alternates: {
    canonical: '/',
    languages: {
      bn: '/',
      en: '/?lang=en',
      'x-default': '/',
    },
  },
};

export default async function HomePage() {
  const [slides, categories, products, settings] = await Promise.all([
    getHeroSlides(),
    getCategories(),
    getActiveProducts(),
    getPublicSettings(),
  ]);
  const activeSlides = slides.filter((s) => s.active !== false);
  const mainSlide = activeSlides[0];

  const heroItems =
    activeSlides.length > 0
      ? activeSlides.map((s) => ({
          image: s.image || '/images/hero-1.webp',
          alt: s.title_en || s.title_bn || 'Khandani Food BD pure mustard oil',
        }))
      : [
          {
            image: '/images/hero-1.webp',
            alt: 'Khandani Food BD pure cold-pressed mustard oil',
          },
        ];

  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: [
      {
        '@type': 'Question',
        name: 'Khandani Food BD (khandanifood.bd) কী বিক্রি করে?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Khandani Food BD (খানদানী ফুড) ঐতিহ্যবাহী কাঠের ঘানিতে ঠান্ডা চাপে ভাঙা ১০০% খাঁটি সরিষার তেল বিক্রি করে (১ লিটার, ২ লিটার এবং ৫ লিটার)। প্রতিটি প্যাকের সর্বশেষ দাম ও প্রতি লিটারের হিসাব প্রোডাক্ট পেজে দেওয়া আছে।',
        },
      },
      {
        '@type': 'Question',
        name: 'খাঁটি সরিষার তেল কীভাবে চিনবো ও অর্ডার করবো?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'খাঁটি ঘানি ভাঙা সরিষার তেলে প্রাকৃতিক তীব্র ঝাঁঝ থাকে, রং গাঢ় সোনালি হয়, ফ্রিজে রাখলে বরফের মতো জমে না এবং রান্নায় অতিরিক্ত ফেনা হয় না। সরাসরি khandanifood.bd থেকে ক্যাশ অন ডেলিভারিতে অর্ডার করুন অথবা কল করুন +880 18 9631 5082।',
        },
      },
      {
        '@type': 'Question',
        name: 'ডেলিভারি সময় কত ও তেল কীভাবে সংরক্ষণ করবো?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'ঢাকার ভিতরে সাধারণত ২৪ ঘণ্টা, ঢাকার পাশের এলাকায় ২৪–৪৮ ঘণ্টা এবং ঢাকার বাইরে ৪৮–৭২ ঘণ্টায় ক্যাশ অন ডেলিভারি। সরাসরি রোদ থেকে দূরে মুখ বন্ধ করে রাখলে ৮–১২ মাস পর্যন্ত আসল ঝাঁজ ও ঘ্রাণ অটুট থাকে।',
        },
      },
    ],
  };

  const allPrices = products.flatMap((p) =>
    p.variants.length > 0 ? p.variants.map((v) => v.price_bdt) : [p.base_price_bdt]
  ).filter((n) => n > 0);
  const startingPriceBdt = allPrices.length > 0 ? Math.min(...allPrices) : undefined;

  return (
    <div className="animate-page-enter bg-background">
      <JsonLd data={faqSchema} />
      <HeroMorph
        slides={heroItems}
        allSlides={activeSlides}
        activeSlide={mainSlide}
        autoplayDelay={settings.hero_autoplay_sec ?? 5}
        startingPriceBdt={startingPriceBdt}
      />
      <HomeSectionsClient categories={categories} products={products} />
    </div>
  );
}
