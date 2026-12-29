import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getActiveProducts, getCategories, getPublicSettings } from '@/lib/api-server';
import { ProductCard } from '@/components/ProductCard';
import { JsonLd } from '@/components/JsonLd';

export const revalidate = 60;

export async function generateStaticParams() {
  const categories = await getCategories();
  return categories.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const [categories, products] = await Promise.all([
    getCategories(),
    getActiveProducts({ category: slug }),
  ]);
  const cat = categories.find((c) => c.slug === slug);
  if (!cat) return { title: 'Category Not Found' };

  const isEmpty = products.length === 0;
  const keywords =
    slug === 'mustard-oil'
      ? [
          'খাঁটি সরিষার তেল দাম',
          'ঘানি ভাঙা সরিষার তেল',
          'সরিষার তেল ঢাকা',
          'cold pressed mustard oil Bangladesh',
          'sorishar tel price BD',
        ]
      : slug === 'dates'
        ? [
            'প্রিমিয়াম খেজুর দাম বাংলাদেশ',
            'খেজুর ১ কেজি দাম',
            'dates price in Bangladesh',
            'premium khejur online BD',
          ]
        : [cat.name_bn, cat.name, 'Khandani Foods', 'খানদানী ফুডস'];

  return {
    title: `${cat.name_bn} (${cat.name}) — খাঁটি ও প্রাকৃতিক`,
    description: `${cat.name_bn} (${cat.name}) — খাঁটি ও প্রাকৃতিক পণ্য সারা বাংলাদেশে ক্যাশ অন ডেলিভারিতে অর্ডার করুন।`,
    keywords,
    alternates: { canonical: `/category/${cat.slug}` },
    robots: isEmpty ? { index: false, follow: true } : undefined,
    openGraph: {
      url: `/category/${cat.slug}`,
      title: `${cat.name_bn} (${cat.name}) — খানদানী ফুডস`,
      description: `${cat.name_bn} — খাঁটি ও প্রাকৃতিক পণ্য সারা বাংলাদেশে ক্যাশ অন ডেলিভারি।`,
    },
  };
}

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [settings, categories, products] = await Promise.all([
    getPublicSettings(),
    getCategories(),
    getActiveProducts({ category: slug }),
  ]);
  const cat = categories.find((c) => c.slug === slug);
  if (!cat) notFound();

  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: settings.canonical_domain },
      { '@type': 'ListItem', position: 2, name: cat.name_bn, item: `${settings.canonical_domain}/category/${cat.slug}` },
    ],
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <JsonLd data={breadcrumb} />
      <nav aria-label="Breadcrumb" className="text-xs font-bn text-muted-foreground mb-4">
        <Link href="/" className="hover:text-foreground">হোম</Link> /{' '}
        <span className="text-foreground font-semibold">{cat.name_bn}</span>
      </nav>
      <h1 className="font-bn text-3xl font-bold">
        {cat.name_bn} <span className="font-display text-xl text-muted-foreground">({cat.name})</span>
      </h1>

      {products.length > 0 ? (
        <div className="mt-7 grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
          {products.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      ) : (
        <div className="mt-10 rounded-2xl border border-dashed border-border bg-card p-12 text-center font-bn space-y-3">
          <p className="text-lg font-bold">এই ক্যাটাগরির পণ্য শীঘ্রই আসছে</p>
          <Link href="/products" className="inline-block rounded-lg bg-forest-900 px-5 py-2 text-sm font-semibold text-gold-50">
            অন্যান্য পণ্য দেখুন
          </Link>
        </div>
      )}
    </div>
  );
}
