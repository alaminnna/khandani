import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getCategoryPageData } from '@/lib/api-server';
import { assetUrl } from '@/lib/utils';
import { ProductCard } from '@/components/ProductCard';
import { JsonLd } from '@/components/JsonLd';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';
export const dynamicParams = true;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const { categories, products } = await getCategoryPageData(slug);
  const cat = categories.find((c) => c.slug === slug);
  if (!cat) return { title: 'Category Not Found' };

  const isEmpty = products.length === 0;
  const keywords =
    slug === 'mustard-oil'
      ? [
          'সরিষার তেল',
          'খাঁটি সরিষার তেল',
          'খাঁটি সরিষার তেল দাম',
          'ঘানি ভাঙা সরিষার তেল',
          'সরিষার তেল ১ লিটার দাম',
          'সরিষার তেল ঢাকা',
          'sorisar tel',
          'sorishar tel',
          'sorisar tel dam',
          'khanti sorisar tel',
          'cold pressed mustard oil Bangladesh',
          'mustard oil price in Bangladesh',
        ]
      : [cat.name_bn, cat.name, 'Khandani Food BD', 'খানদানী ফুড'];

  return {
    title: `${cat.name_bn} (${cat.name}) — খাঁটি ও প্রাকৃতিক`,
    description: `${cat.name_bn} (${cat.name}) — Khandani Food BD-এর খাঁটি ও প্রাকৃতিক পণ্য সারা বাংলাদেশে ক্যাশ অন ডেলিভারিতে অর্ডার করুন।`,
    keywords,
    alternates: { canonical: `/category/${cat.slug}` },
    robots: isEmpty ? { index: false, follow: true } : undefined,
    openGraph: {
      url: `/category/${cat.slug}`,
      title: `${cat.name_bn} (${cat.name}) — Khandani Food BD`,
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
  const { settings, categories, products } = await getCategoryPageData(slug);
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
        <Link prefetch={false} href="/" className="hover:text-foreground">হোম</Link> /{' '}
        <span className="text-foreground font-semibold">{cat.name_bn}</span>
      </nav>
      <div className="flex items-center gap-4">
        {cat.image ? (
          <img
            src={assetUrl(cat.image)}
            alt={cat.name}
            width={64}
            height={64}
            className="h-14 w-14 sm:h-16 sm:w-16 shrink-0 rounded-2xl border border-border object-cover bg-muted"
          />
        ) : null}
        <h1 className="font-bn text-3xl font-bold">
          {cat.name_bn}{' '}
          <span className="font-display text-xl text-muted-foreground">({cat.name})</span>
        </h1>
      </div>

      {products.length > 0 ? (
        <div className="mt-7 grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
          {products.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      ) : (
        <div className="mt-10 rounded-2xl border border-dashed border-border bg-card p-12 text-center font-bn space-y-3">
          <p className="text-lg font-bold">এই ক্যাটাগরির পণ্য শীঘ্রই আসছে</p>
          <Link prefetch={false} href="/products" className="inline-block rounded-lg bg-forest-900 px-5 py-2 text-sm font-semibold text-gold-50">
            অন্যান্য পণ্য দেখুন
          </Link>
        </div>
      )}

      {slug === 'mustard-oil' && (
        <section className="mt-12 space-y-6 rounded-3xl border border-border bg-card p-6 sm:p-8 font-bn">
          <div className="space-y-2">
            <h2 className="text-xl sm:text-2xl font-bold text-foreground">
              খাঁটি ঘানি ভাঙা সরিষার তেল — দাম ও পরিচিতি (Sorishar Tel Price in BD)
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Khandani Food BD (খানদানী ফুড)-এর <strong>ঘানি ভাঙা খাঁটি সরিষার তেল</strong> বাছাইকৃত দেশি সরিষা থেকে
              ঐতিহ্যবাহী ঠান্ডা চাপে (cold-pressed) তৈরি করা হয়। কোনো কেমিক্যাল বা কৃত্রিম ঝাঁজ
              মেশানো হয় না, তাই প্রাকৃতিক ঘ্রাণ, রঙ ও আসল ঝাঁজ অটুট থাকে। ঢাকার ভিতরে ও সারা
              বাংলাদেশে ক্যাশ অন ডেলিভারিতে অর্ডার করতে পারবেন।
            </p>
          </div>

          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-xs sm:text-sm">
              <thead className="bg-muted/60 text-left">
                <tr>
                  <th className="px-3 py-2 font-semibold">সাইজ (Size)</th>
                  <th className="px-3 py-2 font-semibold">অফার দাম</th>
                  <th className="px-3 py-2 font-semibold">রেগুলার দাম</th>
                  <th className="px-3 py-2 font-semibold">অর্ডার</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border tabular-nums">
                <tr>
                  <td className="px-3 py-2 font-medium">1L (১ লিটার)</td>
                  <td className="px-3 py-2 font-bold text-foreground">৳300</td>
                  <td className="px-3 py-2 text-muted-foreground line-through">৳340</td>
                  <td className="px-3 py-2">
                    <Link prefetch={false} href="/products/khandani-mustard-oil" className="font-semibold text-[#A36F0D] dark:text-[#E3B341] hover:underline">
                      অর্ডার করুন
                    </Link>
                  </td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-medium">2L (২ লিটার)</td>
                  <td className="px-3 py-2 font-bold text-foreground">৳600</td>
                  <td className="px-3 py-2 text-muted-foreground line-through">৳680</td>
                  <td className="px-3 py-2">
                    <Link prefetch={false} href="/products/khandani-mustard-oil" className="font-semibold text-[#A36F0D] dark:text-[#E3B341] hover:underline">
                      অর্ডার করুন
                    </Link>
                  </td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-medium">5L (৫ লিটার ফ্যামিলি প্যাক)</td>
                  <td className="px-3 py-2 font-bold text-foreground">৳1,450</td>
                  <td className="px-3 py-2 text-muted-foreground line-through">৳1,700</td>
                  <td className="px-3 py-2">
                    <Link prefetch={false} href="/products/khandani-mustard-oil" className="font-semibold text-[#A36F0D] dark:text-[#E3B341] hover:underline">
                      অর্ডার করুন
                    </Link>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-border bg-background/60 p-4 space-y-1">
              <h3 className="text-sm font-bold text-foreground">
                খাঁটি সরিষার তেল কীভাবে চিনবেন?
              </h3>
              <p className="text-xs leading-relaxed text-muted-foreground">
                খাঁটি ঘানি ভাঙা সরিষার তেলে স্বাভাবিক ও তীব্র প্রাকৃতিক ঝাঁজ থাকে, তেল গাঢ় সোনালি
                হয় এবং ঠান্ডা আবহাওয়ায় জমে না। রান্নার সময় ও ভর্তায় এর আসল ঘ্রাণ আলাদা করে বোঝা যায়।{' '}
                <Link
                  prefetch={false}
                  href="/guides/khati-sorisar-tel-chenar-upay"
                  className="font-semibold text-[#A36F0D] dark:text-[#E3B341] underline underline-offset-2"
                >
                  বিস্তারিত ৫টি পরীক্ষা পড়ুন →
                </Link>
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-background/60 p-4 space-y-1">
              <h3 className="text-sm font-bold text-foreground">
                সরিষার তেল কীভাবে সংরক্ষণ করবেন?
              </h3>
              <p className="text-xs leading-relaxed text-muted-foreground">
                সরাসরি রোদ থেকে দূরে, শুষ্ক ও ঠান্ডা জায়গায় ঢাকনা ভালোভাবে আটকে রাখুন। এতে তেলের
                প্রাকৃতিক ঝাঁজ ও ঘ্রাণ দীর্ঘদিন অটুট থাকে।
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
