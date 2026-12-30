'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, ShoppingBag } from 'lucide-react';
import { toast } from 'sonner';
import type { Product } from '@/lib/types';
import { assetUrl, formatBdt } from '@/lib/utils';
import { useCartStore } from '@/stores/cartStore';
import { useLangStore } from '@/stores/langStore';
import { trackEvent } from '@/lib/tracking';
import { playFeedback } from '@/lib/feedback';

export function ProductCard({ product }: { product: Product }) {
  const addItem = useCartStore((s) => s.addItem);
  const lang = useLangStore((s) => s.lang);
  const isEn = lang === 'en';
  const v = product.variants[0];
  const img = v?.image || product.images[0] || '/images/oil-all-variants.webp';
  const alt = product.image_alts?.[img] || `${product.name} ${product.name_bn}`;
  const discount =
    v?.compare_at_bdt && v.compare_at_bdt > v.price_bdt
      ? Math.round(((v.compare_at_bdt - v.price_bdt) / v.compare_at_bdt) * 100)
      : 0;

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-card transition-all duration-200 hover:border-gold-300 hover:shadow-md">
      <Link
        href={`/products/${product.slug}`}
        prefetch={false}
        className="relative aspect-square w-full overflow-hidden bg-[#F7F0DD] block"
      >
        <Image
          src={assetUrl(img)}
          alt={alt}
          fill
          sizes="(max-width: 767px) 50vw, (max-width: 1023px) 33vw, 25vw"
          className="object-contain"
        />
        {discount > 0 && (
          <span className="absolute left-2 top-2 rounded-full bg-[#0B2E1F] px-2 py-0.5 text-[10px] font-bold text-[#E3B341] shadow-sm tabular-nums">
            -{discount}%
          </span>
        )}
      </Link>

      <div className="flex flex-1 flex-col p-2.5 sm:p-3.5">
        <Link prefetch={false}
          href={`/category/${product.category_slug}`}
          className="text-[10px] sm:text-[11px] font-semibold text-gold-700 hover:underline truncate"
        >
          {product.category}
        </Link>
        <Link href={`/products/${product.slug}`} prefetch={false} className="mt-0.5">
          <h3 className="font-bn text-[14px] sm:text-[15px] font-bold leading-snug line-clamp-1 group-hover:text-gold-700 transition-colors">
            {isEn ? product.name : product.name_bn}
          </h3>
          <p className="font-bn text-[11px] sm:text-xs text-muted-foreground truncate">
            {isEn ? product.category : product.variants.map((vr) => vr.size).join(' · ')}
          </p>
        </Link>

        <div className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
          <span className="text-[15px] sm:text-lg font-extrabold text-foreground leading-none">
            {formatBdt(v?.price_bdt ?? product.base_price_bdt)}
          </span>
          {v?.compare_at_bdt && v.compare_at_bdt > v.price_bdt && (
            <span className="text-[11px] text-muted-foreground line-through leading-none">
              {formatBdt(v.compare_at_bdt)}
            </span>
          )}
        </div>

        <div className="mt-auto pt-2.5 flex items-center gap-1.5">
          <Link
            href={`/order?product=${encodeURIComponent(product.slug)}&variant=${encodeURIComponent(v?.id || '')}`}
            prefetch={false}
            className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl bg-[#0B2E1F] px-2 py-2 text-[11px] sm:text-xs font-bn font-semibold text-[#FBF6EC] whitespace-nowrap hover:bg-[#143d2c] active:scale-[0.98] transition-colors"
          >
            <span>{isEn ? 'Order Now' : 'অর্ডার করুন'}</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#E3B341]" />
          </Link>
          <button
            type="button"
            aria-label="Add to cart"
            onClick={() => {
              if (!v) return;
              addItem({
                variant_id: v.id,
                product_id: product.id,
                slug: product.slug,
                name: product.name,
                name_bn: product.name_bn,
                size: v.size,
                sku: v.sku,
                price_bdt: v.price_bdt,
                image: img,
                max_stock: v.stock,
              });
              trackEvent({
                event_name: 'AddToCart',
                content_ids: [product.id],
                value: v.price_bdt,
                items: [{ id: product.id, name: product.name, price: v.price_bdt, quantity: 1 }],
              });
              playFeedback('success');
              toast.success(`কার্টে যোগ হয়েছে (${v.size})`);
            }}
            className="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-xl border border-border bg-background hover:bg-muted active:scale-[0.95] transition-all"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </article>
  );
}
