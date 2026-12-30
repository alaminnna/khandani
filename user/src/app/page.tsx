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
  const activeSlides = slides.filter((s) => s.active !== false);
  const mainSlide = activeSlides[0];

  const heroItems =
    activeSlides.length > 0
      ? activeSlides.map((s) => ({
          image: s.image || '/images/202612291111_hero-banner_optimized.webp',
          alt: s.title_en || s.title_bn || 'Khandani Foods hero banner',
        }))
      : [
          {
            image: '/images/202612291111_hero-banner_optimized.webp',
            alt: 'Khandani Foods cold-pressed mustard oil hero banner',
          },
        ];

  return (
    <div className="animate-page-enter bg-background">
      <HeroMorph
        slides={heroItems}
        allSlides={activeSlides}
        activeSlide={mainSlide}
        autoplayDelay={settings.hero_autoplay_sec ?? 5}
      />
      <HomeSectionsClient categories={categories} products={products} />
    </div>
  );
}
