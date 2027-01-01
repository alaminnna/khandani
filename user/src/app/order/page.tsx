import { Suspense } from 'react';
import type { Metadata } from 'next';
import { getActiveProducts, getPublicSettings } from '@/lib/api-server';
import { SimpleOrderClient } from '@/components/SimpleOrderClient';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'অর্ডার করুন',
  robots: { index: false, follow: false },
};

export default async function OrderPage() {
  const [products, settings] = await Promise.all([
    getActiveProducts(),
    getPublicSettings(),
  ]);
  return (
    <Suspense fallback={<div className="p-12 text-center font-bn">লোড হচ্ছে...</div>}>
      <SimpleOrderClient products={products} settings={settings} />
    </Suspense>
  );
}
