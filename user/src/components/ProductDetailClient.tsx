'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Minus,
  Phone,
  Plus,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Star,
  Truck,
  X,
  ArrowRight,
  ZoomIn,
} from 'lucide-react';
import { toast } from 'sonner';
import type { Product, PublicSettings } from '@/lib/types';
import { assetUrl, cn, formatBdt } from '@/lib/utils';
import { calculateDeliveryQuote, estimateVariantWeightKg } from '@/lib/delivery';
import { useCartStore } from '@/stores/cartStore';
import { useLangStore } from '@/stores/langStore';
import { trackEvent } from '@/lib/tracking';
import { playFeedback } from '@/lib/feedback';

export function ProductDetailClient({
  product,
  settings,
  reviewsSummary,
}: {
  product: Product;
  settings: PublicSettings;
  reviewsSummary?: { count: number; average: number };
}) {
  const router = useRouter();
  const lang = useLangStore((s) => s.lang);
  const isEn = lang === 'en';
  const addItem = useCartStore((s) => s.addItem);
  const cartCount = useCartStore((s) => s.items.reduce((sum, i) => sum + i.qty, 0));

  // Build unique gallery list (product images + any variant image not already listed)
  const galleryImages = Array.from(
    new Set([
      ...product.images,
      ...product.variants.map((v) => v.image).filter((x): x is string => Boolean(x)),
    ])
  );
  if (galleryImages.length === 0) {
    galleryImages.push('/images/202611181035_product-1l-card.png');
  }

  const [variantId, setVariantId] = useState(product.variants[0]?.id || '');
  const [activeSlide, setActiveSlide] = useState(0);
  const [qty, setQty] = useState(1);
  const [descExpanded, setDescExpanded] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [badgePop, setBadgePop] = useState(false);

  const trackRef = useRef<HTMLDivElement>(null);

  const variant = product.variants.find((v) => v.id === variantId) ?? product.variants[0];
  const currentImg = galleryImages[activeSlide] || galleryImages[0];

  const hasCompareAt = Boolean(
    variant?.compare_at_bdt && variant.compare_at_bdt > variant.price_bdt
  );
  const saveAmount = hasCompareAt ? variant!.compare_at_bdt! - variant!.price_bdt : 0;
  const discountPct = hasCompareAt
    ? Math.round((saveAmount / variant!.compare_at_bdt!) * 100)
    : 0;

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 180);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    trackEvent({
      event_name: 'ViewContent',
      content_ids: [product.id],
      value: variant?.price_bdt ?? product.base_price_bdt,
      items: [
        {
          id: product.id,
          name: product.name,
          price: variant?.price_bdt ?? product.base_price_bdt,
          quantity: 1,
        },
      ],
    });
  }, [product.id]);

  const scrollToSlide = (idx: number) => {
    setActiveSlide(idx);
    const el = trackRef.current;
    if (el) {
      el.scrollTo({ left: idx * el.clientWidth, behavior: 'smooth' });
    }
  };

  const handleGalleryScroll = () => {
    const el = trackRef.current;
    if (!el || !el.clientWidth) return;
    const idx = Math.round(el.scrollLeft / el.clientWidth);
    if (idx !== activeSlide && idx >= 0 && idx < galleryImages.length) {
      setActiveSlide(idx);
    }
  };

  const handleSelectVariant = (id: string, image?: string) => {
    playFeedback('tap');
    setVariantId(id);
    setQty(1);
    if (image) {
      const idx = galleryImages.indexOf(image);
      if (idx !== -1) scrollToSlide(idx);
    }
  };

  const handleShare = async () => {
    const shareUrl = typeof window !== 'undefined' ? window.location.href : '';
    try {
      if (navigator.share) {
        await navigator.share({
          title: `${product.name_bn} — ${product.name}`,
          text: `${product.name} (${variant?.size}) — ${formatBdt(variant?.price_bdt ?? product.base_price_bdt)}`,
          url: shareUrl,
        });
      } else {
        await navigator.clipboard.writeText(shareUrl);
        toast.success('লিঙ্ক কপি হয়েছে!');
      }
    } catch {
      // user cancelled share sheet
    }
  };

  const handleAddToCart = () => {
    if (!variant || variant.stock <= 0) return;
    addItem(
      {
        variant_id: variant.id,
        product_id: product.id,
        slug: product.slug,
        name: product.name,
        name_bn: product.name_bn,
        size: variant.size,
        sku: variant.sku,
        price_bdt: variant.price_bdt,
        image: variant.image || galleryImages[0],
        max_stock: variant.stock,
      },
      qty
    );
    setBadgePop(true);
    setTimeout(() => setBadgePop(false), 350);
    trackEvent({
      event_name: 'AddToCart',
      content_ids: [product.id],
      value: variant.price_bdt * qty,
    });
    playFeedback('success');
    toast.success(`কার্টে যোগ হয়েছে (${variant.size})`);
  };

  const orderHref = `/order?product=${encodeURIComponent(product.slug)}&variant=${encodeURIComponent(variant?.id || '')}`;
  const telHref = `tel:${settings.support_phone.replace(/\s/g, '')}`;

  const stockState =
    !variant || variant.stock <= 0
      ? { label: isEn ? 'Out of stock' : 'স্টক শেষ', cls: 'text-red-600', dot: 'bg-red-500' }
      : variant.stock <= 20
      ? {
          label: isEn ? `Low stock (${variant.stock} left)` : `সীমিত স্টক (${variant.stock} টি বাকি)`,
          cls: 'text-amber-700',
          dot: 'bg-amber-500',
        }
      : { label: isEn ? 'In stock' : 'স্টকে আছে', cls: 'text-emerald-700', dot: 'bg-emerald-500' };

  const isLongDesc = (product.description_bn + product.description_en).length > 260;

  return (
    <div className="pb-6 md:pb-0">
      {/* Mobile Sticky Mini-Header on Scroll */}
      <div
        className={cn(
          'fixed left-0 right-0 top-0 z-40 flex h-14 items-center justify-between gap-2 px-3 transition-all duration-200 md:hidden',
          scrolled
            ? 'bg-card/98 border-b border-border shadow-md backdrop-blur translate-y-0 opacity-100'
            : 'pointer-events-none -translate-y-full opacity-0'
        )}
      >
        <button
          type="button"
          onClick={() => router.back()}
          aria-label="Go back"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-card"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <p className="flex-1 truncate font-bn text-sm font-bold">{product.name_bn || product.name}</p>
        <a
          href={telHref}
          aria-label="Call"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-card"
        >
          <Phone className="h-4 w-4 text-gold-700" />
        </a>
        <Link prefetch={false}
          href="/cart"
          aria-label={`Cart (${cartCount})`}
          className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-forest-900 text-gold-50"
        >
          <ShoppingBag className="h-4 w-4" />
          {cartCount > 0 && (
            <span
              className={cn(
                'absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-gold-500 px-1 text-[9px] font-bold text-forest-950 tabular-nums',
                badgePop && 'animate-badge-pop'
              )}
            >
              {cartCount}
            </span>
          )}
        </Link>
      </div>

      {/* Main Two-Column PC / Single-Column Phone Layout */}
      <div className="grid gap-6 lg:grid-cols-2 lg:gap-10">
        {/* Image Gallery */}
        <div className="space-y-3 -mx-4 sm:mx-0">
          <div className="relative bg-card sm:rounded-3xl sm:border sm:border-border overflow-hidden">
            {/* Swipe Track */}
            <div
              ref={trackRef}
              onScroll={handleGalleryScroll}
              className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto"
            >
              {galleryImages.map((img, i) => (
                <div
                  key={img}
                  onDoubleClick={() => setZoomOpen(true)}
                  onClick={() => setZoomOpen(true)}
                  className="relative aspect-square w-full shrink-0 snap-center cursor-zoom-in bg-[#F7F0DD]"
                >
                  <Image
                    src={assetUrl(img)}
                    alt={product.image_alts?.[img] || `${product.name} ${product.name_bn} ${i + 1}`}
                    fill
                    priority={i === 0}
                    sizes="(max-width: 1023px) 100vw, 50vw"
                    className="object-contain"
                  />
                </div>
              ))}
            </div>

            {/* Discount Badge Top-Left */}
            {discountPct > 0 && (
              <span className="absolute left-3 top-3 rounded-full bg-[#0B2E1F] px-2.5 py-1 text-xs font-bold text-[#E3B341] shadow-sm tabular-nums">
                -{discountPct}%
              </span>
            )}

            {/* Share + Zoom Top-Right */}
            <div className="absolute right-3 top-3 flex gap-2">
              <button
                type="button"
                onClick={handleShare}
                aria-label="Share product"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-card/90 text-foreground shadow-md backdrop-blur hover:bg-card active:scale-95"
              >
                <Share2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setZoomOpen(true)}
                aria-label="Zoom image"
                className="hidden sm:flex h-10 w-10 items-center justify-center rounded-full bg-card/90 text-foreground shadow-md backdrop-blur hover:bg-card"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
            </div>

            {/* Dot Indicators */}
            {galleryImages.length > 1 && (
              <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1.5 rounded-full bg-black/35 px-2.5 py-1.5 backdrop-blur-sm">
                {galleryImages.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    aria-label={`View image ${i + 1}`}
                    onClick={() => scrollToSlide(i)}
                    className={cn(
                      'h-2 rounded-full transition-all',
                      activeSlide === i ? 'w-5 bg-gold-400' : 'w-2 bg-white/65'
                    )}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Thumbnail Strip */}
          {galleryImages.length > 1 && (
            <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 sm:px-0 pb-1">
              {galleryImages.map((img, i) => (
                <button
                  key={img}
                  type="button"
                  onClick={() => scrollToSlide(i)}
                  className={cn(
                    'relative h-16 w-16 sm:h-20 sm:w-20 shrink-0 overflow-hidden rounded-xl border-2 bg-[#F7F0DD] transition-all',
                    activeSlide === i
                      ? 'border-gold-600 ring-2 ring-gold-200'
                      : 'border-border opacity-75 hover:opacity-100'
                  )}
                >
                  <Image
                    src={assetUrl(img)}
                    alt={`${product.name} thumbnail ${i + 1}`}
                    fill
                    sizes="80px"
                    className="object-contain"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Details Column */}
        <div className="flex flex-col space-y-4">
          <div>
            <Link prefetch={false}
              href={`/category/${product.category_slug}`}
              className="text-base text-[#A36F0D] leading-none hover:underline"
              style={{ fontFamily: '"Palm Coffee", cursive' }}
            >
              {product.category}
            </Link>
            <h1
              className="mt-1.5 text-3xl sm:text-4xl text-[#0B2E1F] leading-[1.28]"
              style={{
                fontFamily: isEn
                  ? 'var(--font-baloo-da-2), sans-serif'
                  : '"Kobiguru", var(--font-hind-siliguri), serif',
                fontWeight: isEn ? 700 : 400,
              }}
            >
              <span className="relative inline-block">
                {isEn ? product.name : product.name_bn}
                <svg
                  viewBox="0 0 160 12"
                  aria-hidden="true"
                  className="absolute -bottom-1 left-0 w-full h-2.5"
                  fill="none"
                >
                  <path d="M2 8 Q 80 1 158 7" stroke="#D9A441" strokeWidth="3" strokeLinecap="round" />
                </svg>
              </span>
            </h1>
            {reviewsSummary && reviewsSummary.count > 0 && (
              <a
                href="#reviews"
                className="mt-2 inline-flex items-center gap-1.5 text-xs font-bn font-semibold text-foreground/85 hover:text-[#A36F0D] transition-colors"
              >
                <span className="inline-flex items-center gap-0.5 text-[#D9A441]">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star
                      key={i}
                      className={cn(
                        'h-3.5 w-3.5',
                        i < Math.round(reviewsSummary.average)
                          ? 'fill-current'
                          : 'text-muted-foreground/30'
                      )}
                    />
                  ))}
                </span>
                <span className="tabular-nums font-bold">
                  {reviewsSummary.average.toFixed(1)}
                </span>
                <span className="text-muted-foreground">
                  ({reviewsSummary.count} {isEn ? 'review(s)' : 'টি রিভিউ'})
                </span>
              </a>
            )}
            <p className="mt-2 font-bn text-sm font-medium text-[#5B6056]">
              {isEn ? `${product.category} · ${product.variants.map((v) => v.size).join(' / ')}` : product.variants.map((v) => v.size).join(' · ')}
            </p>
            <p className={cn('mt-2 inline-flex items-center gap-1.5 text-xs font-bn font-semibold', stockState.cls)}>
              <span className={cn('h-2 w-2 rounded-full', stockState.dot)} />
              {stockState.label}
              {variant?.sku && (
                <span className="ml-2 font-mono text-[11px] font-normal text-muted-foreground">
                  SKU: {variant.sku}
                </span>
              )}
            </p>
          </div>

          {/* Price Block */}
          {variant && (
            <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-[#E6DAC6] bg-[#FFFDFA] px-4 py-3.5 tabular-nums">
              <span className="text-3xl font-extrabold text-[#0B2E1F] leading-none">
                {formatBdt(variant.price_bdt)}
              </span>
              {hasCompareAt && (
                <>
                  <span className="text-base text-[#767B71] line-through">
                    {formatBdt(variant.compare_at_bdt!)}
                  </span>
                  <span className="rounded-full bg-[#0B2E1F] px-2.5 py-0.5 text-xs font-bn font-semibold text-[#E3B341]">
                    {isEn ? `Save ${formatBdt(saveAmount)}` : `সাশ্রয় ${formatBdt(saveAmount)}`}
                  </span>
                </>
              )}
            </div>
          )}

          {/* Variant Selector */}
          <div className="space-y-2">
            <p className="font-bn text-sm font-bold">{isEn ? 'Select Size / Pack' : 'সাইজ / প্যাক বেছে নিন'}</p>
            <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
              {product.variants.map((v) => {
                const active = v.id === variant?.id;
                const outOfStock = v.stock <= 0;
                return (
                  <button
                    key={v.id}
                    type="button"
                    disabled={outOfStock}
                    onClick={() => handleSelectVariant(v.id, v.image)}
                    className={cn(
                      'relative min-h-[54px] rounded-2xl border-2 px-3 py-2 text-center transition-all active:scale-[0.97]',
                      active
                        ? 'border-gold-600 bg-accent ring-2 ring-gold-200'
                        : 'border-border bg-card hover:border-gold-300',
                      outOfStock && 'opacity-45 cursor-not-allowed line-through'
                    )}
                  >
                    {active && (
                      <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-gold-600 text-white shadow">
                        <Check className="h-3 w-3 stroke-[3]" />
                      </span>
                    )}
                    <span className="block text-sm font-bold">{v.size}</span>
                    <span className="block text-[11px] text-muted-foreground tabular-nums">
                      {outOfStock ? 'স্টক শেষ' : formatBdt(v.price_bdt)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quantity Stepper */}
          <div className="flex items-center justify-between rounded-2xl border border-border bg-card px-4 py-2.5">
            <span className="font-bn text-sm font-bold">{isEn ? 'Quantity' : 'পরিমাণ'}</span>
            <div className="inline-flex items-center gap-1 rounded-xl border border-input bg-background p-0.5">
              <button
                type="button"
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                aria-label="Decrease quantity"
                className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-muted active:scale-95"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="w-10 text-center text-base font-extrabold tabular-nums">{qty}</span>
              <button
                type="button"
                onClick={() => setQty((q) => Math.min(variant?.stock || 20, q + 1))}
                aria-label="Increase quantity"
                className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-muted active:scale-95"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="hidden md:flex gap-3">
            <Link
              href={orderHref}
              prefetch={false}
              className="inline-flex h-14 flex-1 items-center justify-center gap-2 rounded-2xl bg-[#0B2E1F] font-bn text-base font-semibold text-[#FBF6EC] shadow-sm hover:bg-[#143d2c] active:scale-[0.98] transition-colors whitespace-nowrap px-3"
            >
              <span>
                {isEn
                  ? `Order Now — ${formatBdt((variant?.price_bdt ?? 0) * qty)}`
                  : `অর্ডার করুন — ${formatBdt((variant?.price_bdt ?? 0) * qty)}`}
              </span>
              <ArrowRight className="h-5 w-5 text-[#E3B341] shrink-0" />
            </Link>
            <button
              type="button"
              onClick={handleAddToCart}
              disabled={!variant || variant.stock <= 0}
              className="inline-flex h-14 items-center justify-center gap-2 rounded-2xl border border-[#0B2E1F]/25 bg-[#FFFDFA] px-6 font-bn text-sm font-semibold text-[#0B2E1F] hover:bg-[#F3ECDD] active:scale-[0.98] disabled:opacity-50 whitespace-nowrap"
            >
              <ShoppingBag className="h-4 w-4 shrink-0" /> {isEn ? 'Add to Cart' : 'কার্টে যোগ'}
            </button>
          </div>

          {/* Weight-Aware 3-Zone Delivery & COD Line (exact checkout parity) */}
          {(() => {
            const w = estimateVariantWeightKg(variant?.size || '1L') * qty;
            const sub = (variant?.price_bdt || product.base_price_bdt) * qty;
            const qIn = calculateDeliveryQuote('inside_dhaka', w, sub);
            const qSub = calculateDeliveryQuote('dhaka_suburb', w, sub);
            const qOut = calculateDeliveryQuote('outside_dhaka', w, sub);
            const toBn = (s: string | number) =>
              String(s).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);
            const fp = (n: number) => (isEn ? formatBdt(n) : toBn(formatBdt(n)));
            return (
              <div className="rounded-2xl border border-[#E6DAC6] bg-[#FFFDFA] p-4 space-y-2 text-xs sm:text-sm font-bn">
                <div className="flex items-start gap-2.5">
                  <Truck className="h-4 w-4 text-[#A36F0D] shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-semibold text-[#0B2E1F]">
                      {isEn
                        ? `Inside Dhaka (${qIn.eta_en}): ${fp(qIn.customer_charge)} · Suburb (${qSub.eta_en}): ${fp(qSub.customer_charge)} · Outside (${qOut.eta_en}): ${fp(qOut.customer_charge)}`
                        : `ঢাকার ভিতরে: ${fp(qIn.customer_charge)} · ঢাকার পাশের এলাকা: ${fp(qSub.customer_charge)} · ঢাকার বাইরে: ${fp(qOut.customer_charge)}`}
                    </p>
                    <p className="text-[11px] text-[#5B6056]">
                      {isEn
                        ? `Calculated for ${qIn.billable_weight_kg} kg (incl. packaging). Free delivery on ৳3,000+ up to 5 kg.`
                        : `${toBn(qIn.billable_weight_kg)} কেজি (প্যাকিংসহ) ওজন অনুযায়ী হিসাব। ৳৩,০০০+ অর্ডারে ফ্রি ডেলিভারি (৫ কেজি পর্যন্ত)।`}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0" />
                  <span className="text-[#5B6056]">
                    {isEn
                      ? 'Cash on Delivery — pay when you receive'
                      : 'ক্যাশ অন ডেলিভারি — পণ্য হাতে পেয়ে টাকা দিন'}
                  </span>
                </div>
              </div>
            );
          })()}
        </div>
      </div>

      {/* Compact Pack Price Table (1L / 2L / 5L — real DB variants, click to select) */}
      {product.variants.length > 0 && (
        <section className="mt-8 rounded-3xl border border-border bg-card p-5 sm:p-6">
          <div className="flex items-baseline justify-between gap-2 mb-3">
            <h2 className="font-bn text-lg sm:text-xl font-bold text-foreground">
              {isEn ? `${product.name} — Price by Pack Size` : `${product.name_bn} — পরিমাণভেদে দাম`}
            </h2>
            <span className="text-[11px] font-bn text-muted-foreground">
              {isEn ? 'Tap a row to select' : 'নির্বাচন করতে ক্লিক করুন'}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm font-bn">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="py-2 pr-3 font-semibold">{isEn ? 'Pack' : 'পরিমাণ'}</th>
                  <th className="py-2 pr-3 font-semibold">{isEn ? 'Price' : 'দাম'}</th>
                  <th className="py-2 pr-3 font-semibold">{isEn ? 'Per Liter' : 'প্রতি লিটার'}</th>
                  <th className="py-2 text-right font-semibold">{isEn ? 'Status' : 'অবস্থা'}</th>
                </tr>
              </thead>
              <tbody>
                {product.variants.map((v) => {
                  const litersMatch = v.size.match(/(\d+(?:\.\d+)?)\s*(?:l|লিটার|ltr)/i);
                  const liters = litersMatch ? parseFloat(litersMatch[1]) : 0;
                  const perLiter = liters > 0 ? Math.round(v.price_bdt / liters) : null;
                  const isSelected = variant?.id === v.id;
                  const toBn = (s: string | number) =>
                    String(s).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);
                  return (
                    <tr
                      key={v.id}
                      onClick={() => handleSelectVariant(v.id, v.image)}
                      className={cn(
                        'cursor-pointer border-b border-border/60 last:border-0 transition-colors hover:bg-muted/60',
                        isSelected && 'bg-[#FBF6EC] dark:bg-[#102C1F]'
                      )}
                    >
                      <td className="py-2.5 pr-3 font-bold text-foreground whitespace-nowrap">
                        {v.size}
                      </td>
                      <td className="py-2.5 pr-3 font-extrabold tabular-nums text-foreground whitespace-nowrap">
                        {isEn ? formatBdt(v.price_bdt) : toBn(formatBdt(v.price_bdt))}
                        {v.compare_at_bdt && v.compare_at_bdt > v.price_bdt && (
                          <span className="ml-1.5 text-[11px] font-normal text-muted-foreground line-through">
                            {isEn ? formatBdt(v.compare_at_bdt) : toBn(formatBdt(v.compare_at_bdt))}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 tabular-nums text-muted-foreground whitespace-nowrap">
                        {perLiter !== null
                          ? isEn
                            ? `~${formatBdt(perLiter)}/L`
                            : `~${toBn(formatBdt(perLiter))}/লি.`
                          : '—'}
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap">
                        {v.stock > 0 ? (
                          <span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                            {isEn ? 'In Stock' : 'স্টকে আছে'}
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700 dark:bg-red-950/60 dark:text-red-300">
                            {isEn ? 'Out of Stock' : 'স্টক শেষ'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Description Section */}
      {(product.description_bn || product.description_en) && (
        <section className="mt-8 rounded-3xl border border-border bg-card p-5 sm:p-7 space-y-3">
          <h2 className="font-bn text-lg sm:text-xl font-bold">
            {isEn ? 'Product Details' : 'পণ্যের বিবরণ'}
          </h2>
          <div
            className={cn(
              'space-y-3 text-[15px] leading-relaxed',
              isLongDesc && !descExpanded && 'line-clamp-5'
            )}
          >
            {isEn ? (
              <p className="text-foreground/90">{product.description_en || product.description_bn}</p>
            ) : (
              <p className="font-bn text-foreground/90">{product.description_bn || product.description_en}</p>
            )}
          </div>
          {isLongDesc && (
            <button
              type="button"
              onClick={() => setDescExpanded((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-bn font-bold text-gold-700 hover:underline"
            >
              {descExpanded ? (isEn ? 'Show less' : 'সংক্ষেপে দেখুন') : (isEn ? 'Read more' : 'আরও পড়ুন')}
              <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', descExpanded && 'rotate-180')} />
            </button>
          )}
        </section>
      )}

      {/* Sticky Phone Bottom Action Bar (replaces bottom nav cleanly on this page) */}
      <div
        className="fixed bottom-0 left-0 right-0 z-[60] border-t border-[#E6DAC6] bg-[#FBF6EC] px-3 py-2.5 shadow-[0_-6px_24px_rgba(11,46,31,0.12)] md:hidden"
        style={{ paddingBottom: 'calc(10px + env(safe-area-inset-bottom, 0px))' }}
      >
        <div className="flex items-center gap-2">
          <div className="min-w-[74px]">
            <p className="text-[10px] font-medium text-[#5B6056] leading-none">{variant?.size}</p>
            <p className="mt-0.5 text-lg font-extrabold leading-none text-[#0B2E1F] tabular-nums">
              {formatBdt((variant?.price_bdt ?? product.base_price_bdt) * qty)}
            </p>
          </div>
          <button
            type="button"
            onClick={handleAddToCart}
            disabled={!variant || variant.stock <= 0}
            className="inline-flex h-12 items-center justify-center gap-1 rounded-xl border border-[#0B2E1F]/30 bg-[#FFFDFA] px-3 font-bn text-xs font-semibold text-[#0B2E1F] active:scale-[0.97] whitespace-nowrap disabled:opacity-45"
          >
            <ShoppingBag className="h-4 w-4 shrink-0" />
            {isEn ? 'Add' : 'কার্টে যোগ'}
          </button>
          <Link
            href={orderHref}
            prefetch={false}
            className="inline-flex h-12 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0B2E1F] px-3 font-bn text-sm font-semibold text-[#FBF6EC] shadow-sm active:scale-[0.97] whitespace-nowrap"
          >
            <span>{isEn ? 'Order Now' : 'অর্ডার করুন'}</span>
            <ArrowRight className="h-4 w-4 shrink-0 text-[#E3B341]" />
          </Link>
        </div>
      </div>

      {/* Fullscreen Image Zoom Modal */}
      {zoomOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
          onClick={() => setZoomOpen(false)}
        >
          <button
            type="button"
            aria-label="Close zoom"
            onClick={() => setZoomOpen(false)}
            className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white hover:bg-white/25"
          >
            <X className="h-6 w-6" />
          </button>
          <div className="relative h-[80vh] w-full max-w-4xl">
            <Image
              src={assetUrl(currentImg)}
              alt={product.name}
              fill
              sizes="100vw"
              className="object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
