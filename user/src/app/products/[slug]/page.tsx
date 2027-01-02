import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getActiveProducts, getProductBySlug, getPublicSettings } from '@/lib/api-server';
import { ProductDetailClient } from '@/components/ProductDetailClient';
import { ProductReviews } from '@/components/ProductReviews';
import { ProductCard } from '@/components/ProductCard';
import { JsonLd } from '@/components/JsonLd';
import { calculateDeliveryQuote, estimateVariantWeightKg } from '@/lib/delivery';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';
export const dynamicParams = true;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const data = await getProductBySlug(slug);
  if (!data) return { title: 'Product Not Found' };
  const { product } = data;
  const minPrice = product.variants.length > 0 ? Math.min(...product.variants.map((v) => v.price_bdt)) : product.base_price_bdt;
  const isOil = product.slug.includes('mustard-oil') || product.category_slug.includes('mustard');
  const keywords = isOil
    ? [
        'সরিষার তেল',
        'খাঁটি সরিষার তেল দাম',
        'ঘানি ভাঙা সরিষার তেল',
        'সরিষার তেল ১ লিটার দাম',
        'sorisar tel',
        'sorisar tel dam',
        'khanti sorisar tel',
        'cold pressed mustard oil price in Bangladesh',
        'khanti ghani bhanga sorishar tel',
        'Khandani Mustard Oil',
      ]
    : [
        'প্রিমিয়াম খেজুর দাম বাংলাদেশ',
        'খেজুর ১ কেজি দাম',
        'dates price in Bangladesh 1kg',
        'premium khejur online order BD',
        'Khandani Premium Dates',
      ];
  const fullOgImg = product.images[0]
    ? product.images[0].startsWith('http')
      ? product.images[0]
      : `${product.images[0].startsWith('/') ? '' : '/'}${product.images[0]}`
    : undefined;
  return {
    title: product.seo_title
      ? { absolute: product.seo_title }
      : { absolute: `${product.name_bn} — ৳${minPrice} থেকে | Khandani Food BD` },
    description: product.seo_description || product.description_bn,
    keywords,
    alternates: { canonical: `/products/${product.slug}` },
    openGraph: {
      url: `/products/${product.slug}`,
      title: `${product.name_bn} — ৳${minPrice} থেকে | Khandani Food BD`,
      description: product.seo_description || product.description_bn,
      images: fullOgImg ? [fullOgImg] : undefined,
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

  const { product, related, reviews_summary } = data;
  const minPrice = product.variants.length > 0 ? Math.min(...product.variants.map((v) => v.price_bdt)) : product.base_price_bdt;
  const maxPrice = product.variants.length > 0 ? Math.max(...product.variants.map((v) => v.price_bdt)) : product.base_price_bdt;
  const productUrl = `${settings.canonical_domain}/products/${product.slug}`;
  const normalizedImages = product.images.map((i) =>
    i.startsWith('http')
      ? i
      : `${settings.canonical_domain}${i.startsWith('/') ? '' : '/'}${i}`
  );

  const productSchema = {
    '@context': 'https://schema.org',
    '@type': 'ProductGroup',
    productGroupID: product.sku || product.id,
    name: product.name,
    alternateName: product.name_bn,
    image: normalizedImages,
    description: product.description_en || product.description_bn,
    category: product.category,
    brand: { '@type': 'Brand', name: 'Khandani Food' },
    variesBy: ['https://schema.org/size'],
    ...(reviews_summary && reviews_summary.count > 0
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: Number(reviews_summary.average.toFixed(1)),
            reviewCount: reviews_summary.count,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
    hasVariant: product.variants.map((v) => {
      const variantWeightKg = estimateVariantWeightKg(v.size);
      const quoteInside = calculateDeliveryQuote('inside_dhaka', variantWeightKg, v.price_bdt);
      const vImg = v.image
        ? v.image.startsWith('http')
          ? v.image
          : `${settings.canonical_domain}${v.image.startsWith('/') ? '' : '/'}${v.image}`
        : normalizedImages[0];
      return {
        '@type': 'Product',
        name: `${product.name} — ${v.size}`,
        sku: v.sku,
        size: v.size,
        image: vImg,
        description: product.description_en || product.description_bn,
        offers: {
          '@type': 'Offer',
          url: productUrl,
          priceCurrency: 'BDT',
          price: v.price_bdt,
          itemCondition: 'https://schema.org/NewCondition',
          availability:
            v.stock > 0
              ? 'https://schema.org/InStock'
              : 'https://schema.org/OutOfStock',
          seller: { '@type': 'Organization', name: 'Khandani Food' },
          shippingDetails: {
            '@type': 'OfferShippingDetails',
            shippingRate: {
              '@type': 'MonetaryAmount',
              value: quoteInside.customer_charge,
              currency: 'BDT',
            },
            shippingDestination: {
              '@type': 'DefinedRegion',
              addressCountry: 'BD',
            },
          },
          hasMerchantReturnPolicy: {
            '@type': 'MerchantReturnPolicy',
            applicableCountry: 'BD',
            returnPolicyCategory:
              'https://schema.org/MerchantReturnFiniteReturnWindow',
            merchantReturnDays: 1,
            returnMethod: 'https://schema.org/ReturnByMail',
          },
        },
      };
    }),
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
        <Link prefetch={false} href="/" className="hover:text-foreground">হোম</Link> /{' '}
        <Link prefetch={false} href={`/category/${product.category_slug}`} className="hover:text-foreground">{product.category}</Link> /{' '}
        <span className="text-foreground font-semibold">{product.name_bn}</span>
      </nav>

      <ProductDetailClient product={product} settings={settings} reviewsSummary={reviews_summary} />

      <ProductReviews slug={product.slug} />

      <div className="mt-8 rounded-2xl border border-border bg-card px-5 py-4 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm font-bn">
        <span className="text-muted-foreground">
          খাঁটি ঘানি ভাঙা সরিষার তেল চেনার সহজ ৫টি ঘরোয়া পরীক্ষা জানুন।
        </span>
        <Link
          href="/guides/khati-sorisar-tel-chenar-upay"
          prefetch={false}
          className="font-semibold text-[#0B2E1F] dark:text-[#E3B341] underline underline-offset-4 hover:opacity-80"
        >
          গাইডটি পড়ুন →
        </Link>
      </div>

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
