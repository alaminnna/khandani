import Link from 'next/link';
import { getActiveProducts } from '@/lib/api-server';
import { ProductCard } from '@/components/ProductCard';

export default async function NotFound() {
  const popular = (await getActiveProducts()).slice(0, 4);
  return (
    <div className="mx-auto max-w-6xl px-4 py-16 text-center space-y-8">
      <div className="space-y-2">
        <p className="text-sm font-bold text-gold-700">404</p>
        <h1 className="font-bn text-3xl font-bold text-foreground">পৃষ্ঠাটি খুঁজে পাওয়া যায়নি / Page Not Found</h1>
        <p className="font-bn text-sm text-muted-foreground">
          নিচের জনপ্রিয় পণ্যগুলো দেখুন অথবা হোমপেজে ফিরে যান। · Explore our popular products or return home.
        </p>
        <Link prefetch={false} href="/" className="mt-3 inline-block rounded-xl bg-forest-900 px-6 py-2.5 text-sm font-bn font-semibold text-gold-50 hover:bg-[#143d2c] transition-colors">
          হোমে ফিরে যান / Go Home
        </Link>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4 text-left">
        {popular.map((p) => (
          <ProductCard key={p.id} product={p} />
        ))}
      </div>
    </div>
  );
}
