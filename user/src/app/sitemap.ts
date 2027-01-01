import type { MetadataRoute } from 'next';
import { getActiveProducts, getCategories, getPublicSettings } from '@/lib/api-server';

export const runtime = 'edge';
export const revalidate = 60;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [settings, products, categories] = await Promise.all([
    getPublicSettings(),
    getActiveProducts(),
    getCategories(),
  ]);
  const base = (settings.canonical_domain || 'https://khandanifood.bd').replace(/\/+$/, '');
  const now = new Date();

  const activeCategorySlugs = new Set(
    products
      .filter((p) => p.status === 'Active')
      .map((p) => p.category_slug)
      .filter(Boolean)
  );

  return [
    { url: `${base}/`, lastModified: now, changeFrequency: 'daily', priority: 1 },
    { url: `${base}/products`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
    ...categories
      .filter((c) => c.show_on_website && activeCategorySlugs.has(c.slug))
      .map((c) => ({
        url: `${base}/category/${c.slug}`,
        lastModified: now,
        changeFrequency: 'weekly' as const,
        priority: 0.8,
      })),
    ...products
      .filter((p) => p.status === 'Active')
      .map((p) => ({
        url: `${base}/products/${p.slug}`,
        lastModified: new Date(p.created_at),
        changeFrequency: 'weekly' as const,
        priority: 0.9,
      })),
    { url: `${base}/guides/khati-sorisar-tel-chenar-upay`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${base}/about`, lastModified: now, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${base}/delivery-return`, lastModified: now, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${base}/contact`, lastModified: now, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${base}/privacy`, lastModified: now, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${base}/terms`, lastModified: now, changeFrequency: 'monthly', priority: 0.3 },
  ];
}
