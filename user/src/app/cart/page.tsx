'use client';

import Image from 'next/image';
import Link from 'next/link';
import { Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { useCartStore } from '@/stores/cartStore';
import { useLangStore } from '@/stores/langStore';
import { assetUrl, formatBdt } from '@/lib/utils';

export default function CartPage() {
  const { items, updateQty, removeItem } = useCartStore();
  const isEn = useLangStore((s) => s.lang) === 'en';
  const subtotal = items.reduce((s, i) => s + i.price_bdt * i.qty, 0);

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <h1 className="font-bn text-3xl font-bold text-[#0B2E1F] mb-6">
        {isEn ? 'Your Cart' : 'আপনার কার্ট'}
      </h1>
      {items.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#E6DAC6] bg-[#FFFDFA] p-14 text-center space-y-4">
          <ShoppingBag className="mx-auto h-10 w-10 text-[#A36F0D]" />
          <p className="font-bn text-lg font-bold text-[#0B2E1F]">
            {isEn ? 'Your cart is empty' : 'কার্ট খালি'}
          </p>
          <Link prefetch={false} href="/products" className="inline-block rounded-xl bg-[#0B2E1F] px-6 py-3 font-bn font-semibold text-[#FBF6EC]">
            {isEn ? 'Browse Products' : 'পণ্য দেখুন'}
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <div key={item.variant_id} className="flex gap-4 rounded-2xl border border-[#E6DAC6] bg-[#FFFDFA] p-4">
              <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-[#EFE7D6]">
                <Image src={assetUrl(item.image)} alt={isEn ? item.name : item.name_bn} fill sizes="80px" className="object-contain bg-[#F7F0DD]" />
              </div>
              <div className="flex flex-1 flex-col">
                <div className="flex justify-between">
                  <div>
                    <p className="font-bold text-[#0B2E1F]">{isEn ? item.name : item.name_bn}</p>
                    <p className="text-xs text-muted-foreground">{item.size}</p>
                  </div>
                  <button type="button" onClick={() => removeItem(item.variant_id)} aria-label="Remove">
                    <Trash2 className="h-4 w-4 text-muted-foreground hover:text-red-600" />
                  </button>
                </div>
                <div className="mt-auto flex items-center justify-between pt-2">
                  <div className="inline-flex items-center rounded-lg border border-input">
                    <button type="button" onClick={() => updateQty(item.variant_id, item.qty - 1)} className="p-2"><Minus className="h-3.5 w-3.5" /></button>
                    <span className="w-8 text-center font-bold text-sm">{item.qty}</span>
                    <button type="button" onClick={() => updateQty(item.variant_id, item.qty + 1)} className="p-2"><Plus className="h-3.5 w-3.5" /></button>
                  </div>
                  <span className="font-bold tabular-nums">{formatBdt(item.price_bdt * item.qty)}</span>
                </div>
              </div>
            </div>
          ))}
          <div className="rounded-2xl border border-[#E6DAC6] bg-[#FFFDFA] p-5 flex flex-wrap items-center justify-between gap-4">
            <p className="font-bn text-lg font-bold">
              {isEn ? 'Subtotal:' : 'সাবটোটাল:'} <span className="tabular-nums text-[#0B2E1F]">{formatBdt(subtotal)}</span>
            </p>
            <Link prefetch={false} href="/order" className="rounded-xl bg-[#0B2E1F] px-8 py-3 font-bn font-semibold text-[#FBF6EC]">
              {isEn ? 'Order Now →' : 'অর্ডার করুন →'}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
