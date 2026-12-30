import type { Metadata } from 'next';
import { getActiveProducts, getCategories, getHeroSlides, getPublicSettings } from '@/lib/api-server';
import { HeroMorph } from '@/components/HeroMorph';
import { HomeSectionsClient } from '@/components/HomeSectionsClient';
import { JsonLd } from '@/components/JsonLd';

export const revalidate = 60;

export const metadata: Metadata = {
  title: {
    absolute: 'Khandani Food BD | খানদানী ফুড — খাঁটি সরিষার তেল | khandanifood.bd',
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
          text: 'Khandani Food BD (খানদানী ফুড) ঐতিহ্যবাহী কাঠের ঘানিতে ঠান্ডা চাপে ভাঙা ১০০% খাঁটি সরিষার তেল বিক্রি করে (১ লিটার, ২ লিটার এবং ৫ লিটার)।',
        },
      },
      {
        '@type': 'Question',
        name: 'Khandani Food থেকে কীভাবে অর্ডার করবো?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'সরাসরি khandanifood.bd ওয়েবসাইট থেকে পণ্য নির্বাচন করে ক্যাশ অন ডেলিভারিতে অর্ডার করতে পারবেন। অথবা কল করুন +880 18 9631 5082 নম্বরে।',
        },
      },
      {
        '@type': 'Question',
        name: 'সারা বাংলাদেশে ডেলিভারি সময় কত?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'ঢাকার ভিতরে সাধারণত ২৪ ঘণ্টা, ঢাকার পাশের এলাকায় ২৪–৪৮ ঘণ্টা এবং ঢাকার বাইরে ৪৮–৭২ ঘণ্টার মধ্যে ক্যাশ অন ডেলিভারি করা হয়।',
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
