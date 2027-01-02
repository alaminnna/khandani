import { cache } from 'react';
import { SEED_CATEGORIES, SEED_HERO_SLIDES, SEED_PRODUCTS, SEED_SETTINGS } from './seed';
import type { Category, HeroSlide, Product, PublicSettings } from './types';

const API_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL || 'https://khandani.onrender.com/api/v1'
).replace(/\/+$/, '');
const USE_MOCKS = (process.env.NEXT_PUBLIC_USE_MOCKS ?? 'false') === 'true';

export interface BootstrapPacket {
  settings: PublicSettings;
  categories: Category[];
  hero_slides: HeroSlide[];
  products: Product[];
}

export interface ProductPacket {
  product: Product;
  related: Product[];
  reviews_summary?: { count: number; average: number };
}

async function serverFetch<T>(path: string, tags: string[], revalidate = 5): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...(revalidate <= 0 ? { cache: 'no-store' as const } : { next: { revalidate, tags } }),
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`API ${path} failed (${res.status})`);
  return res.json() as Promise<T>;
}

/**
 * Single deduped bootstrap packet per SSR render (settings + categories + hero + products).
 * Uses React cache() so layout.tsx, page.tsx, and generateMetadata share 1 fetch.
 * Backend already caches in memory with immediate invalidation on admin mutations,
 * so revalidate: 0 (no-store) guarantees zero stale category/product mismatches.
 */
export const getBootstrap = cache(async (): Promise<BootstrapPacket> => {
  if (USE_MOCKS) {
    return {
      settings: SEED_SETTINGS,
      categories: SEED_CATEGORIES,
      hero_slides: SEED_HERO_SLIDES.filter((s) => s.active).sort((a, b) => a.order - b.order),
      products: SEED_PRODUCTS.filter((p) => p.status === 'Active'),
    };
  }
  try {
    const packet = await serverFetch<BootstrapPacket>('/bootstrap', ['bootstrap', 'settings', 'categories', 'hero-slides', 'products'], 5);
    return {
      settings: packet.settings,
      categories: Array.isArray(packet.categories) ? packet.categories : [],
      hero_slides: Array.isArray(packet.hero_slides) ? packet.hero_slides : [],
      products: Array.isArray(packet.products) ? packet.products : [],
    };
  } catch {
    // Graceful fallback to individual endpoints if older backend instance is rolling out
    const [settings, categories, hero_slides, productsWrap] = await Promise.all([
      serverFetch<PublicSettings>('/settings/public', ['settings'], 5),
      serverFetch<Category[]>('/categories', ['categories'], 5),
      serverFetch<HeroSlide[]>('/hero-slides', ['hero-slides'], 5),
      serverFetch<{ items: Product[] }>('/products?per_page=100', ['products'], 5),
    ]);
    return {
      settings,
      categories,
      hero_slides,
      products: productsWrap.items ?? [],
    };
  }
});

/**
 * Uncached bootstrap fetch for force-dynamic edge routes (like /category/[slug]).
 * Deduped per request via React cache() so generateMetadata and page share 1 fetch.
 * Backend already serves from its invalidated RAM cache.
 */
export const getBootstrapFresh = cache(async (): Promise<BootstrapPacket> => {
  if (USE_MOCKS) return getBootstrap();
  try {
    const packet = await serverFetch<BootstrapPacket>('/bootstrap', ['bootstrap', 'categories', 'products'], 0);
    return {
      settings: packet.settings,
      categories: Array.isArray(packet.categories) ? packet.categories : [],
      hero_slides: Array.isArray(packet.hero_slides) ? packet.hero_slides : [],
      products: Array.isArray(packet.products) ? packet.products : [],
    };
  } catch {
    return getBootstrap();
  }
});

export async function getCategoryPageData(slug: string): Promise<{
  settings: PublicSettings;
  categories: Category[];
  products: Product[];
}> {
  const packet = await getBootstrapFresh();
  const target = slug.trim().toLowerCase();
  const categories = packet.categories
    .filter((c) => c.show_on_website)
    .sort((a, b) => a.sort - b.sort)
    .map((c) => {
      const cSlug = (c.slug || '').trim().toLowerCase();
      return {
        ...c,
        product_count: packet.products.filter((p) => (p.category_slug || '').trim().toLowerCase() === cSlug).length,
      };
    });
  const products = packet.products.filter((p) => (p.category_slug || '').trim().toLowerCase() === target);
  return { settings: packet.settings, categories, products };
}

export async function getPublicSettings(): Promise<PublicSettings> {
  const { settings } = await getBootstrap();
  return settings;
}

export async function getCategories(): Promise<Category[]> {
  const { categories, products } = await getBootstrap();
  return categories
    .filter((c) => c.show_on_website)
    .sort((a, b) => a.sort - b.sort)
    .map((c) => {
      const slug = (c.slug || '').trim().toLowerCase();
      return {
        ...c,
        product_count: products.filter((p) => (p.category_slug || '').trim().toLowerCase() === slug).length,
      };
    });
}

export async function getHeroSlides(): Promise<HeroSlide[]> {
  const { hero_slides } = await getBootstrap();
  return hero_slides.filter((s) => s.active !== false).sort((a, b) => a.order - b.order);
}

export async function getActiveProducts(params?: {
  category?: string;
  search?: string;
  sort?: string;
}): Promise<Product[]> {
  const { products } = await getBootstrap();
  let list = products;

  if (params?.category) {
    const target = params.category.trim().toLowerCase();
    list = list.filter((p) => (p.category_slug || '').trim().toLowerCase() === target);
  }
  if (params?.search) {
    const tokens = params.search.toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (tokens.length > 0) {
      list = list.filter((p) => {
        const variantHay = (p.variants || []).map((v) => `${v.sku || ''} ${v.size || ''}`).join(' ');
        const hay = `${p.name} ${p.name_bn} ${p.sku} ${p.slug} ${p.category} ${p.description_bn} ${p.description_en} ${variantHay}`.toLowerCase();
        return tokens.every((t) => hay.includes(t));
      });
    }
  }
  if (params?.sort === 'price_asc') {
    list = [...list].sort((a, b) => {
      const aMin = a.variants.length > 0 ? Math.min(...a.variants.map((v) => v.price_bdt)) : a.base_price_bdt;
      const bMin = b.variants.length > 0 ? Math.min(...b.variants.map((v) => v.price_bdt)) : b.base_price_bdt;
      return aMin - bMin;
    });
  } else if (params?.sort === 'price_desc') {
    list = [...list].sort((a, b) => {
      const aMin = a.variants.length > 0 ? Math.min(...a.variants.map((v) => v.price_bdt)) : a.base_price_bdt;
      const bMin = b.variants.length > 0 ? Math.min(...b.variants.map((v) => v.price_bdt)) : b.base_price_bdt;
      return bMin - aMin;
    });
  }
  return list;
}

export const getProductBySlug = cache(async (slug: string): Promise<ProductPacket | null> => {
  if (!USE_MOCKS) {
    try {
      const res = await fetch(`${API_BASE}/products/${encodeURIComponent(slug)}/packet`, {
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      if (res.status === 404) return null;
      if (res.ok) return (await res.json()) as ProductPacket;
    } catch {
      // Network error — fall back to fresh bootstrap below
    }
  }
  const { products } = await getBootstrapFresh();
  const product = products.find((p) => p.slug === slug);
  if (!product) return null;
  return { product, related: products.filter((p) => p.id !== product.id).slice(0, 4) };
});
