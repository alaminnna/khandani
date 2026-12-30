import { SEED_CATEGORIES, SEED_HERO_SLIDES, SEED_PRODUCTS, SEED_SETTINGS } from './seed';
import type { Category, HeroSlide, Product, PublicSettings } from './types';

const API_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL || 'https://khandani.onrender.com/api/v1'
).replace(/\/+$/, '');
const USE_MOCKS = (process.env.NEXT_PUBLIC_USE_MOCKS ?? 'false') === 'true';

async function serverFetch<T>(path: string, tags: string[], revalidate = 60): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    next: { revalidate, tags },
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`API ${path} failed (${res.status})`);
  return res.json() as Promise<T>;
}

export async function getPublicSettings(): Promise<PublicSettings> {
  if (USE_MOCKS) return SEED_SETTINGS;
  return serverFetch<PublicSettings>('/settings/public', ['settings'], 120);
}

export async function getCategories(): Promise<Category[]> {
  const prods = await getActiveProducts();
  const base = USE_MOCKS
    ? SEED_CATEGORIES
    : await serverFetch<Category[]>('/categories', ['categories'], 120);
  return base
    .filter((c) => c.show_on_website)
    .sort((a, b) => a.sort - b.sort)
    .map((c) => ({
      ...c,
      product_count: prods.filter((p) => p.category_slug === c.slug).length,
    }));
}

export async function getHeroSlides(): Promise<HeroSlide[]> {
  if (USE_MOCKS) return SEED_HERO_SLIDES.filter((s) => s.active).sort((a, b) => a.order - b.order);
  return serverFetch<HeroSlide[]>('/hero-slides', ['hero-slides'], 60);
}

export async function getActiveProducts(params?: {
  category?: string;
  search?: string;
  sort?: string;
}): Promise<Product[]> {
  let list: Product[];
  if (USE_MOCKS) {
    list = SEED_PRODUCTS.filter((p) => p.status === 'Active');
  } else {
    const data = await serverFetch<{ items: Product[] }>('/products?per_page=100', ['products'], 60);
    list = data.items;
  }

  if (params?.category) {
    list = list.filter((p) => p.category_slug === params.category);
  }
  if (params?.search) {
    const q = params.search.toLowerCase().trim();
    list = list.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.name_bn.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.description_bn.toLowerCase().includes(q) ||
        p.description_en.toLowerCase().includes(q)
    );
  }
  if (params?.sort === 'price_asc') {
    list = [...list].sort(
      (a, b) => Math.min(...a.variants.map((v) => v.price_bdt)) - Math.min(...b.variants.map((v) => v.price_bdt))
    );
  } else if (params?.sort === 'price_desc') {
    list = [...list].sort(
      (a, b) => Math.min(...b.variants.map((v) => v.price_bdt)) - Math.min(...a.variants.map((v) => v.price_bdt))
    );
  }
  return list;
}

export async function getProductBySlug(slug: string): Promise<{ product: Product; related: Product[] } | null> {
  const all = await getActiveProducts();
  const product = all.find((p) => p.slug === slug);
  if (!product) return null;
  return { product, related: all.filter((p) => p.id !== product.id).slice(0, 4) };
}
