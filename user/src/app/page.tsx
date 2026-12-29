import { getActiveProducts, getCategories, getHeroSlides, getPublicSettings } from '@/lib/api-server';
import { HeroMorph } from '@/components/HeroMorph';
import { HomeSectionsClient } from '@/components/HomeSectionsClient';

export const revalidate = 60;

export default async function HomePage() {
  const [slides, categories, products, settings] = await Promise.all([
    getHeroSlides(),
    getCategories(),
    getActiveProducts(),
    getPublicSettings(),
  ]);
  const mainSlide = slides[0];

  const heroItems = [
    {
      image: mainSlide?.image || '/images/202612291111_hero-banner_optimized.webp',
      alt: 'Khandani Foods cold-pressed mustard oil hero banner',
    },
    {
      image: '/images/202611221654_Golden_mustard_field_and_rural_village.png',
      alt: 'Golden mustard fields in rural Bangladesh',
    },
    {
      image: '/images/202611170946_premiumDates.jpg',
      alt: 'Khandani Foods handpicked premium dates',
    },
    {
      image: '/images/202611181036_product-5l-card.webp',
      alt: 'Khandani Mustard Oil 5L family jar',
    },
  ];

  return (
    <div className="animate-page-enter bg-background">
      <HeroMorph
        slides={heroItems}
        activeSlide={mainSlide}
        autoplayDelay={settings.hero_autoplay_sec ?? 5}
      />
      <HomeSectionsClient categories={categories} products={products} />
    </div>
  );
}
