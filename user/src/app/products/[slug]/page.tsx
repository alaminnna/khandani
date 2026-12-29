import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getActiveProducts, getProductBySlug, getPublicSettings } from '@/lib/api-server';
import { ProductDetailClient } from '@/components/ProductDetailClient';
import { ProductCard } from '@/components/ProductCard';
import { JsonLd } from '@/components/JsonLd';

export const revalidate = 60;

export async function generateStaticParams() {
  const products = await getActiveProducts();
  return products.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const data = await getProductBySlug(slug);
  if (!data) return { title: 'Product Not Found' };
  const { product } = data;
  const minPrice = Math.min(...product.variants.map((v) => v.price_bdt));
  return {
    title: product.seo_title || `${product.name_bn} (${product.name})`,
    description: product.seo_description || product.description_bn,
    alternates: { canonical: `/products/${product.slug}` },
    openGraph: {
      title: `${product.name_bn} (${product.name}) — ৳${minPrice}`,
      description: product.seo_description || product.description_bn,
      images: product.images[0] ? [product.images[0]] : undefined,
    },
  };
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [data, settings] = await Promise.all([
    getProductBySlug(slug),
    getPublicSettings(),
  ]);
  if (!data) notFound();

  const { product, related } = data;
  const minPrice = Math.min(...product.variants.map((v) => v.price_bdt));
  const productUrl = `${settings.canonical_domain}/products/${product.slug}`;

  const productSchema = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    image: product.images.map((i) => `${settings.canonical_domain}${i}`),
    description: product.description_en,
    sku: product.sku,
    brand: { '@type': 'Brand', name: 'Khandani Foods' },
    offers: {
      '@type': 'Offer',
      url: productUrl,
      priceCurrency: 'BDT',
      price: minPrice,
      availability: 'https://schema.org/InStock',
    },
  };

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: settings.canonical_domain },
      { '@type': 'ListItem', position: 2, name: product.category, item: `${settings.canonical_domain}/category/${product.category_slug}` },
      { '@type': 'ListItem', position: 3, name: product.name, item: productUrl },
    ],
  };

  return (
    <div className="mx-auto max-w-7xl px-4 pt-6 pb-24 sm:px-6 sm:pt-10 md:pb-12">
      <JsonLd data={productSchema} />
      <JsonLd data={breadcrumbSchema} />
      <nav aria-label="Breadcrumb" className="mb-5 text-xs font-bn text-muted-foreground">
        <Link href="/" className="hover:text-foreground">হোম</Link> /{' '}
        <Link href={`/category/${product.category_slug}`} className="hover:text-foreground">{product.category}</Link> /{' '}
        <span className="text-foreground font-semibold">{product.name_bn}</span>
      </nav>

      <ProductDetailClient product={product} settings={settings} />

      {related.length > 0 && (
        <section className="mt-12">
          <div className="mb-5">
            <p
              className="text-base text-[#A36F0D] leading-none"
              style={{ fontFamily: '"Palm Coffee", cursive' }}
            >
              You May Also Like
            </p>
            <h2
              className="mt-1 text-2xl sm:text-3xl text-[#0B2E1F]"
              style={{ fontFamily: '"Kobiguru", var(--font-hind-siliguri), serif' }}
            >
              <span className="relative inline-block">
                আরও দেখুন
                <svg viewBox="0 0 100 10" aria-hidden="true" className="absolute -bottom-1 left-0 w-full h-2" fill="none">
                  <path d="M2 7 Q 50 1 98 6" stroke="#D9A441" strokeWidth="3" strokeLinecap="round" />
                </svg>
              </span>
            </h2>
          </div>
          <div className="no-scrollbar flex gap-3 overflow-x-auto snap-x snap-mandatory pb-2 md:grid md:grid-cols-3 md:overflow-visible lg:grid-cols-4 md:gap-4">
            {related.map((p) => (
              <div key={p.id} className="w-[68vw] max-w-[260px] shrink-0 snap-start md:w-auto md:max-w-none">
                <ProductCard product={p} />
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
