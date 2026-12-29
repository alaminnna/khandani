import type { Metadata } from 'next';
import Link from 'next/link';
import { getActiveProducts, getCategories } from '@/lib/api-server';
import { ProductCard } from '@/components/ProductCard';
import { ProductsToolbar } from '@/components/ProductsToolbar';

export const runtime = 'edge';
export const revalidate = 60;

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ search?: string; category?: string }>;
}): Promise<Metadata> {
  const sp = await searchParams;
  if (sp.search) {
    return {
      title: `"${sp.search}" এর সার্চ ফলাফল`,
      robots: { index: false, follow: true },
    };
  }
  return {
    title: 'সব পণ্য (All Products) — খাঁটি সরিষার তেল ও খেজুর',
    description: 'খানদানী ফুডসের সব খাঁটি পণ্য — ঘানি ভাঙা সরিষার তেল (1L/2L/5L) ও প্রিমিয়াম খেজুর (1kg–10kg) ক্যাশ অন ডেলিভারিতে অর্ডার করুন।',
    keywords: [
      'খানদানী ফুডস পণ্য',
      'খাঁটি সরিষার তেল দাম',
      'প্রিমিয়াম খেজুর দাম বাংলাদেশ',
      'mustard oil price BD',
      'dates price Bangladesh',
      'online organic food BD',
    ],
    alternates: { canonical: '/products' },
    openGraph: {
      url: '/products',
      title: 'সব পণ্য — খানদানী ফুডস',
      description: 'ঘানি ভাঙা সরিষার তেল ও প্রিমিয়াম খেজুর — সারা দেশে ক্যাশ অন ডেলিভারি।',
    },
  };
}

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ search?: string; category?: string; sort?: string }>;
}) {
  const sp = await searchParams;
  const [categories, products] = await Promise.all([
    getCategories(),
    getActiveProducts({ category: sp.category, search: sp.search, sort: sp.sort }),
  ]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 pb-12 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-bn text-3xl font-bold">
            {sp.search ? `"${sp.search}" এর ফলাফল` : 'সব পণ্য'}
          </h1>
          <p className="text-sm text-muted-foreground font-bn">
            খাঁটি ও স্বাস্থ্যসম্মতভাবে প্যাক করা পণ্যসমূহ
          </p>
        </div>
      </div>

      <ProductsToolbar
        categories={categories}
        initialSearch={sp.search || ''}
        initialCategory={sp.category || ''}
        initialSort={sp.sort || ''}
      />

      {products.length > 0 ? (
        <div className="mt-7 grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
          {products.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      ) : (
        <div className="mt-12 rounded-2xl border border-dashed border-border bg-card p-12 text-center font-bn space-y-3">
          <p className="text-lg font-bold">কোনো পণ্য পাওয়া যায়নি</p>
          <Link href="/products" className="inline-block rounded-lg bg-forest-900 px-5 py-2 text-sm font-semibold text-gold-50">
            সব পণ্য দেখুন
          </Link>
        </div>
      )}
    </div>
  );
}
