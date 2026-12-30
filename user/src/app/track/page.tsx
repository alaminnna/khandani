'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Check,
  ClipboardPaste,
  Copy,
  ExternalLink,
  Loader2,
  MessageCircle,
  Package,
  Phone,
  Printer,
  RotateCcw,
  Search,
  ShieldCheck,
  Truck,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { useLangStore } from '@/stores/langStore';
import { playFeedback } from '@/lib/feedback';
import { cn, formatBdt } from '@/lib/utils';

const API_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL || 'https://khandani.onrender.com/api/v1'
).replace(/\/+$/, '');
const LAST_TRACK_KEY = 'kf_last_track_q_v1';
const SUPPORT_PHONE = '+8801896315082';
const WHATSAPP_URL = 'https://wa.me/8801896315082';

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
function toBn(val: string | number): string {
  return String(val).replace(/\d/g, (d) => BN_DIGITS[Number(d)]);
}

function fmtMoney(amount: number, isEn: boolean): string {
  const s = formatBdt(amount);
  return isEn ? s : toBn(s);
}

interface TrackedItem {
  product_name: string;
  size: string;
  qty: number;
  unit_price_bdt: number;
}

interface TrackedOrder {
  order_number: string;
  masked_name?: string;
  status: string;
  payment_status: string;
  area: string;
  zone_label_bn?: string;
  zone_label_en?: string;
  eta_bn?: string;
  eta_en?: string;
  subtotal?: number;
  delivery_charge: number;
  total: number;
  courier: string | null;
  tracking_code: string | null;
  created_at: string;
  items: TrackedItem[];
}

const STEPS = [
  { key: 'pending', bn: 'অর্ডার পেয়েছি', en: 'Received' },
  { key: 'confirmed', bn: 'নিশ্চিত', en: 'Confirmed' },
  { key: 'shipped', bn: 'কুরিয়ারে দেওয়া', en: 'Dispatched' },
  { key: 'in_transit', bn: 'পথে আছে', en: 'On the way' },
  { key: 'delivered', bn: 'ডেলিভারি হয়েছে', en: 'Delivered' },
];

function getStepIndex(status: string): number {
  if (status === 'shipped') return 2;
  const idx = STEPS.findIndex((s) => s.key === status);
  return idx === -1 ? 0 : idx;
}

function getCourierTrackUrl(courier: string | null, code: string | null): string | null {
  if (!courier || !code) return null;
  const c = courier.toLowerCase();
  if (c.includes('steadfast')) return `https://steadfast.com.bd/t/${encodeURIComponent(code)}`;
  if (c.includes('pathao')) return `https://merchant.pathao.com/tracking?consignment_id=${encodeURIComponent(code)}`;
  return null;
}

function getVariantThumb(size: string): string {
  const s = (size || '').toLowerCase();
  if (s.includes('5l')) return '/images/oil-5l.webp';
  if (s.includes('2l')) return '/images/oil-2l.webp';
  return '/images/oil-1l.webp';
}

function formatDate(iso: string, isEn: boolean): string {
  try {
    return new Date(iso).toLocaleDateString(isEn ? 'en-GB' : 'bn-BD', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

function SwooshWord({ children }: { children: string }) {
  return (
    <span className="kf-hero-accent relative inline-block whitespace-nowrap">
      {children}
      <svg
        viewBox="0 0 120 14"
        aria-hidden="true"
        className="absolute -bottom-1 left-0 w-full h-3"
        fill="none"
      >
        <path
          d="M3 10 Q 60 1 117 9"
          stroke="#D9A441"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

function TrackInner() {
  const sp = useSearchParams();
  const isEn = useLangStore((s) => s.lang) === 'en';
  const inputWrapRef = useRef<HTMLDivElement>(null);

  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [orders, setOrders] = useState<TrackedOrder[]>([]);
  const [selectedNo, setSelectedNo] = useState('');
  const [err, setErr] = useState('');

  const runSearch = async (raw: string) => {
    const q = raw.trim();
    if (!q) return;
    setLoading(true);
    setErr('');
    try {
      const res = await fetch(`${API_BASE}/orders/track?q=${encodeURIComponent(q)}`);
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(
          body?.error?.message ||
            (isEn
              ? 'Order not found. Please check your number.'
              : 'এই নম্বরে অর্ডার পাওয়া যায়নি, নম্বরটা আবার দেখুন')
        );
      }
      const data = await res.json();
      const list: TrackedOrder[] = Array.isArray(data?.orders) ? data.orders : [];
      if (list.length === 0) {
        throw new Error(
          isEn
            ? 'Order not found. Please check your number.'
            : 'এই নম্বরে অর্ডার পাওয়া যায়নি, নম্বরটা আবার দেখুন'
        );
      }
      setOrders(list);
      setSelectedNo(list[0].order_number);
      try {
        localStorage.setItem(LAST_TRACK_KEY, q);
      } catch {
        // ignore
      }
    } catch (e) {
      setOrders([]);
      setSelectedNo('');
      setErr(
        e instanceof Error
          ? e.message
          : isEn
          ? 'Order not found. Please check your number.'
          : 'এই নম্বরে অর্ডার পাওয়া যায়নি, নম্বরটা আবার দেখুন'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const fromUrl = sp.get('order') || sp.get('order_number') || sp.get('q') || '';
    if (fromUrl) {
      setQuery(fromUrl);
      runSearch(fromUrl);
      return;
    }
    try {
      const saved = localStorage.getItem(LAST_TRACK_KEY);
      if (saved) setQuery(saved);
    } catch {
      // ignore
    }
  }, []);

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text?.trim()) {
        setQuery(text.trim());
        toast.success(isEn ? 'Pasted' : 'পেস্ট হয়েছে');
      }
    } catch {
      toast.error(isEn ? 'Could not access clipboard' : 'ক্লিপবোর্ড থেকে পড়া যায়নি');
    }
  };

  const copyText = (text: string, label: string) => {
    navigator.clipboard?.writeText(text).then(
      () => toast.success(isEn ? `${label} copied` : `${label} কপি হয়েছে`),
      () => {}
    );
  };

  const active = orders.find((o) => o.order_number === selectedNo) || orders[0] || null;
  const isNegative = active && (active.status === 'cancelled' || active.status === 'returned');
  const activeIdx = active ? getStepIndex(active.status) : 0;
  const courierUrl = active ? getCourierTrackUrl(active.courier, active.tracking_code) : null;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:py-14 space-y-6">
      {/* Hero Strip — Twisted Handwritten Typography + Gold Accent Swoosh */}
      <div className="text-center space-y-3 no-print">
        <p
          className="kf-hero-eyebrow inline-block text-base sm:text-xl leading-none"
          style={{
            fontFamily: isEn
              ? '"Palm Coffee", cursive'
              : '"TB Mainak Hatekhori", var(--font-hind-siliguri), cursive',
          }}
        >
          {isEn ? 'Order Tracking' : 'অর্ডার ট্র্যাক'}
        </p>

        <h1
          className="kf-hero-title leading-[1.3] mx-auto"
          style={{
            fontFamily: isEn
              ? 'var(--font-baloo-da-2), sans-serif'
              : '"Kobiguru", var(--font-hind-siliguri), serif',
            fontSize: 'clamp(2.1rem, 5.2vw, 3.3rem)',
            fontWeight: isEn ? 700 : 400,
          }}
        >
          {isEn ? (
            <>
              Where is your <SwooshWord>order?</SwooshWord>
            </>
          ) : (
            <>
              আপনার অর্ডার <SwooshWord>কোথায়?</SwooshWord>
            </>
          )}
        </h1>

        <p className="font-bn text-sm sm:text-base text-[#5B6056]">
          {isEn
            ? 'Enter your order number (KF-...) or mobile number (01...)'
            : 'অর্ডার নম্বর (KF-...) অথবা মোবাইল নম্বর (01...) দিয়ে এখনই অবস্থা জানুন'}
        </p>
      </div>

      {/* Centered Single-Box Track Card */}
      <div
        ref={inputWrapRef}
        className="no-print mx-auto max-w-xl rounded-2xl border border-[#E6DAC6] bg-[#FFFDFA] p-5 sm:p-6 shadow-sm space-y-4"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runSearch(query);
          }}
          className="space-y-3"
        >
          <div className="relative">
            <input
              value={query}
              onFocus={() =>
                setTimeout(() => {
                  inputWrapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }, 120)
              }
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                isEn
                  ? 'KF-2026-XXXXXX or 01XXXXXXXXX'
                  : 'KF-2026-XXXXXX অথবা 01XXXXXXXXX'
              }
              aria-label={isEn ? 'Order or mobile number' : 'অর্ডার বা মোবাইল নম্বর'}
              required
              className="h-[54px] w-full rounded-xl border-2 border-[#D9CFBE] bg-[#FBF6EC] pl-4 pr-20 text-base font-mono text-[#0B2E1F] placeholder:font-bn placeholder:text-[#6B6F65] focus:border-[#0B2E1F] focus:outline-none focus:ring-2 focus:ring-[#0B2E1F]/20"
            />
            <button
              type="button"
              onClick={handlePaste}
              className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-9 items-center gap-1 rounded-lg border border-[#E6DAC6] bg-[#F3ECDD] px-2.5 text-xs font-bn font-semibold text-[#0B2E1F] hover:bg-[#EAE0CA]"
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
              {isEn ? 'Paste' : 'পেস্ট'}
            </button>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#0B2E1F] font-bn text-base font-bold text-[#FBF6EC] hover:bg-[#143d2c] active:scale-[0.98] transition-all disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="h-5 w-5 animate-spin text-[#E3B341]" />
            ) : (
              <Search className="h-5 w-5 text-[#E3B341]" />
            )}
            {loading
              ? isEn ? 'Checking…' : 'খুঁজছি…'
              : isEn ? 'Track Order' : 'ট্র্যাক করুন'}
          </button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bn text-[#5B6056]">
          <span>
            {isEn ? 'Example: KF-2026-1001 or 01896315082' : 'উদাহরণ: KF-2026-1001 বা 01896315082'}
          </span>
          <a
            href={`tel:${SUPPORT_PHONE}`}
            className="inline-flex items-center gap-1 font-semibold text-[#0B2E1F] hover:underline"
          >
            <Phone className="h-3.5 w-3.5" />
            {isEn ? 'Need help?' : 'সাহায্য দরকার?'}
          </a>
        </div>
      </div>

      {/* Loading Skeleton */}
      {loading && (
        <div className="mx-auto max-w-2xl rounded-2xl border border-[#E6DAC6] bg-[#FFFDFA] p-6 space-y-4 animate-pulse">
          <div className="flex justify-between">
            <div className="h-6 w-36 rounded-lg bg-[#EAE0CA]" />
            <div className="h-6 w-24 rounded-full bg-[#EAE0CA]" />
          </div>
          <div className="h-16 w-full rounded-xl bg-[#F3ECDD]" />
          <div className="h-20 w-full rounded-xl bg-[#F3ECDD]" />
        </div>
      )}

      {/* Friendly Error Card + Retry + Call / WhatsApp */}
      {!loading && err && (
        <div className="animate-fade-up mx-auto max-w-xl rounded-2xl border border-red-200 bg-red-50 p-5 text-center space-y-3">
          <p className="font-bn text-sm font-semibold text-red-900">{err}</p>
          <div className="flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={() => runSearch(query)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#0B2E1F]/25 bg-white px-4 text-xs font-bn font-bold text-[#0B2E1F]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {isEn ? 'Retry' : 'আবার চেষ্টা করুন'}
            </button>
            <a
              href={`tel:${SUPPORT_PHONE}`}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0B2E1F] px-4 text-xs font-bn font-bold text-[#FBF6EC]"
            >
              <Phone className="h-3.5 w-3.5 text-[#E3B341]" />
              {isEn ? 'Call Us' : 'কল করুন'}
            </a>
            <a
              href={WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#0B2E1F]/25 bg-white px-4 text-xs font-bn font-bold text-[#0B2E1F]"
            >
              <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
              WhatsApp
            </a>
          </div>
        </div>
      )}

      {/* Multiple Orders Picker */}
      {!loading && orders.length > 1 && (
        <div className="no-print mx-auto max-w-2xl space-y-2">
          <p className="font-bn text-xs font-bold text-[#5B6056]">
            {isEn
              ? `${orders.length} orders found — pick one:`
              : `এই নম্বরে ${toBn(orders.length)}টি অর্ডার পাওয়া গেছে — একটি বাছুন:`}
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {orders.map((o) => {
              const selected = o.order_number === active?.order_number;
              return (
                <button
                  key={o.order_number}
                  type="button"
                  onClick={() => setSelectedNo(o.order_number)}
                  className={cn(
                    'flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition-all',
                    selected
                      ? 'border-2 border-[#0B2E1F] bg-[#F3ECDD]'
                      : 'border-[#E6DAC6] bg-[#FFFDFA] hover:bg-[#F3ECDD]'
                  )}
                >
                  <div>
                    <p className="font-mono text-sm font-bold text-[#0B2E1F]">{o.order_number}</p>
                    <p className="font-bn text-xs text-[#5B6056]">{formatDate(o.created_at, isEn)}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-bn text-sm font-bold text-[#0B2E1F] tabular-nums">
                      {fmtMoney(o.total, isEn)}
                    </p>
                    <p className="text-[11px] font-bold uppercase text-[#5B6056]">{o.status}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Result Card — Responsive 5-Step Timeline (vertical phone / horizontal PC) */}
      {!loading && active && (
        <div className="print-receipt-only animate-fade-up mx-auto max-w-2xl rounded-2xl border border-[#E6DAC6] bg-[#FFFDFA] p-5 sm:p-7 shadow-sm space-y-6">
          {/* Header */}
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#E6DAC6]">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="font-mono text-lg sm:text-xl font-bold text-[#0B2E1F]">
                  {active.order_number}
                </span>
                <button
                  type="button"
                  onClick={() => copyText(active.order_number, isEn ? 'Order number' : 'অর্ডার নম্বর')}
                  aria-label="Copy order number"
                  className="no-print inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#F3ECDD] text-[#0B2E1F] hover:bg-[#EAE0CA]"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="font-bn text-xs text-[#5B6056]">
                {formatDate(active.created_at, isEn)}
                {active.masked_name ? ` · ${active.masked_name}` : ''}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span
                className={cn(
                  'rounded-full px-3 py-1 text-xs font-bn font-bold',
                  isNegative
                    ? 'bg-red-50 text-red-700 border border-red-200'
                    : active.status === 'delivered'
                    ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                    : 'bg-[#0B2E1F] text-[#E3B341]'
                )}
              >
                {isNegative
                  ? active.status === 'cancelled'
                    ? isEn ? 'Cancelled' : 'বাতিল হয়েছে'
                    : isEn ? 'Returned' : 'রিটার্ন হয়েছে'
                  : isEn
                  ? STEPS[activeIdx]?.en
                  : STEPS[activeIdx]?.bn}
              </span>
              <button
                type="button"
                onClick={() => {
                  playFeedback('print');
                  const onAfterPrint = () => {
                    playFeedback('success');
                    window.removeEventListener('afterprint', onAfterPrint);
                  };
                  window.addEventListener('afterprint', onAfterPrint);
                  try {
                    window.print();
                  } catch {
                    playFeedback('error');
                    window.removeEventListener('afterprint', onAfterPrint);
                  }
                }}
                className="no-print inline-flex h-8 items-center gap-1 rounded-lg border border-[#E6DAC6] bg-[#FBF6EC] px-2.5 text-xs font-bn font-semibold text-[#0B2E1F] hover:bg-[#F3ECDD]"
              >
                <Printer className="h-3.5 w-3.5" />
                {isEn ? 'Print' : 'প্রিন্ট'}
              </button>
            </div>
          </div>

          {/* Status Timeline */}
          {isNegative ? (
            <div className="flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-red-900 font-bn">
              <XCircle className="h-6 w-6 shrink-0 text-red-600" />
              <div className="text-sm">
                <p className="font-bold">
                  {active.status === 'cancelled'
                    ? isEn ? 'This order has been cancelled.' : 'এই অর্ডারটি বাতিল করা হয়েছে।'
                    : isEn ? 'This order was returned.' : 'এই অর্ডারটি রিটার্ন হয়েছে।'}
                </p>
                <p className="text-xs opacity-90">
                  {isEn
                    ? 'Need help? Call us 9 AM–9 PM at +880 18 9631 5082.'
                    : 'কোনো প্রশ্ন থাকলে সকাল ৯টা–রাত ৯টার মধ্যে কল করুন।'}
                </p>
              </div>
            </div>
          ) : (
            <ol className="flex flex-col gap-3.5 sm:grid sm:grid-cols-5 sm:gap-2">
              {STEPS.map((step, idx) => {
                const done = idx < activeIdx || active.status === 'delivered';
                const current = idx === activeIdx && active.status !== 'delivered';
                return (
                  <li
                    key={step.key}
                    className="flex items-center gap-3 sm:flex-col sm:text-center sm:gap-2"
                  >
                    <div className="relative flex h-8 w-8 shrink-0 items-center justify-center">
                      {current && (
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500/35" />
                      )}
                      {done ? (
                        <span className="relative flex h-7 w-7 items-center justify-center rounded-full bg-[#D9A441] text-[#0B2E1F]">
                          <Check className="h-4 w-4 stroke-[3]" />
                        </span>
                      ) : current ? (
                        <span className="relative h-5 w-5 rounded-full bg-emerald-600 ring-4 ring-emerald-500/20" />
                      ) : (
                        <span className="relative h-4 w-4 rounded-full bg-[#D1CBC0]" />
                      )}
                    </div>
                    <span
                      className={cn(
                        'font-bn text-xs sm:text-[11px] leading-snug',
                        done || current ? 'font-bold text-[#0B2E1F]' : 'text-[#6B6F65]'
                      )}
                    >
                      {isEn ? step.en : step.bn}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}

          {/* Courier Tracking Box */}
          {active.tracking_code && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E6DAC6] bg-[#F3ECDD] p-3.5">
              <div className="flex items-center gap-2 min-w-0">
                <Truck className="h-4 w-4 shrink-0 text-[#0B2E1F]" />
                <div className="min-w-0 text-xs">
                  <p className="font-bn text-[#5B6056]">
                    {active.courier || (isEn ? 'Courier' : 'কুরিয়ার')}
                  </p>
                  <p className="font-mono font-bold text-[#0B2E1F] truncate">
                    {active.tracking_code}
                  </p>
                </div>
              </div>
              <div className="no-print flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => copyText(active.tracking_code!, isEn ? 'Tracking code' : 'ট্র্যাকিং কোড')}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#0B2E1F]/20 bg-white px-2.5 text-[11px] font-bn font-bold text-[#0B2E1F]"
                >
                  <Copy className="h-3 w-3" /> {isEn ? 'Copy' : 'কপি'}
                </button>
                {courierUrl && (
                  <a
                    href={courierUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#0B2E1F] px-2.5 text-[11px] font-bn font-bold text-[#FBF6EC]"
                  >
                    {isEn ? 'Track' : 'দেখুন'} <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>
          )}

          {/* Items with Thumbnail + Order Summary */}
          <div className="space-y-3 pt-4 border-t border-[#E6DAC6] font-bn text-sm">
            {active.items.length > 0 && (
              <ul className="space-y-2.5">
                {active.items.map((it, idx) => (
                  <li key={idx} className="flex items-center justify-between gap-3 text-[#0B2E1F]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={getVariantThumb(it.size)}
                        alt={it.product_name}
                        width={44}
                        height={44}
                        className="h-11 w-11 shrink-0 rounded-xl border border-[#E6DAC6] bg-[#F7F0DD] object-contain p-0.5"
                      />
                      <div className="min-w-0">
                        <p className="font-semibold truncate">{it.product_name}</p>
                        <p className="text-xs text-[#5B6056]">
                          {it.size} × {isEn ? it.qty : toBn(it.qty)}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 font-bold tabular-nums">
                      {fmtMoney(it.unit_price_bdt * it.qty, isEn)}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <div className="space-y-1.5 pt-3 border-t border-[#E6DAC6] text-xs text-[#5B6056]">
              <div className="flex justify-between">
                <span>{isEn ? 'Subtotal' : 'সাবটোটাল'}</span>
                <span className="tabular-nums font-semibold text-[#0B2E1F]">
                  {fmtMoney(active.subtotal ?? active.total - active.delivery_charge, isEn)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>
                  {isEn ? 'Delivery' : 'ডেলিভারি'} (
                  {isEn ? active.zone_label_en || active.area : active.zone_label_bn || active.area}
                  )
                </span>
                <span className="tabular-nums font-semibold text-[#0B2E1F]">
                  {fmtMoney(active.delivery_charge, isEn)}
                </span>
              </div>
              {(active.eta_bn || active.eta_en) && (
                <div className="flex justify-between">
                  <span>{isEn ? 'Estimated delivery' : 'আনুমানিক সময়'}</span>
                  <span className="font-semibold text-[#0B2E1F]">
                    {isEn ? active.eta_en : active.eta_bn}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[#E6DAC6] text-base font-bold text-[#0B2E1F]">
              <span>{isEn ? 'Total (COD)' : 'মোট (ক্যাশ অন ডেলিভারি)'}</span>
              <span className="tabular-nums">{fmtMoney(active.total, isEn)}</span>
            </div>
          </div>
        </div>
      )}

      {/* Trust Row */}
      <div className="no-print mx-auto max-w-2xl grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-center font-bn text-xs text-[#5B6056]">
        <div className="flex items-center justify-center gap-1.5 rounded-xl border border-[#E6DAC6] bg-[#FFFDFA] px-3 py-2.5">
          <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
          <span>{isEn ? 'Cash on Delivery' : 'ক্যাশ অন ডেলিভারি'}</span>
        </div>
        <a
          href={`tel:${SUPPORT_PHONE}`}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-[#E6DAC6] bg-[#FFFDFA] px-3 py-2.5 hover:bg-[#F3ECDD]"
        >
          <Phone className="h-4 w-4 text-[#0B2E1F] shrink-0" />
          <span>{isEn ? 'Support: 9 AM–9 PM' : 'সাপোর্ট: সকাল ৯–রাত ৯'}</span>
        </a>
        <Link prefetch={false}
          href="/delivery-return"
          className="flex items-center justify-center gap-1.5 rounded-xl border border-[#E6DAC6] bg-[#FFFDFA] px-3 py-2.5 hover:bg-[#F3ECDD]"
        >
          <Package className="h-4 w-4 text-[#A36F0D] shrink-0" />
          <span>{isEn ? 'Return Policy' : 'রিটার্ন নীতি'}</span>
        </Link>
      </div>
    </div>
  );
}

export default function TrackPage() {
  return (
    <Suspense fallback={<div className="p-12 text-center font-bn text-sm text-[#5B6056]">খুঁজছি…</div>}>
      <TrackInner />
    </Suspense>
  );
}
