import type { MetadataRoute } from 'next';
import { getPublicSettings } from '@/lib/api-server';

export const revalidate = 300;

export default async function robots(): Promise<MetadataRoute.Robots> {
  const settings = await getPublicSettings();
  const base = (settings.canonical_domain || 'https://khandanifood.bd').replace(/\/+$/, '');
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/order', '/order/success', '/cart', '/track', '/api/', '/preview/'],
      },
      {
        userAgent: ['OAI-SearchBot', 'Claude-SearchBot', 'PerplexityBot', 'Google-Extended'],
        allow: '/',
        disallow: ['/order', '/cart', '/track', '/api/'],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
