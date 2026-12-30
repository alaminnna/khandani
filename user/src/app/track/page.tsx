'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  MessageCircle,
  Package,
  Phone,
  Search,
  Truck,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { useLangStore } from '@/stores/langStore';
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
  { key: 'pending', bn: 'অর্ডার পেয়েছি', en: 'Order Received' },
  { key: 'confirmed', bn: 'নিশ্চিত করা হয়েছে', en: 'Confirmed' },
  { key: 'shipped', bn: 'কুরিয়ারে দেওয়া হয়েছে', en: 'Handed to Courier' },
  { key: 'delivered', bn: 'ডেলিভারি হয়েছে', en: 'Delivered' },
];

function getStepIndex(status: string): number {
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

function formatDate(iso: string, isEn: boolean): string {
  try {
    const d = new Date(iso);
    const out = d.toLocaleDateString(isEn ? 'en-GB' : 'bn-BD', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    return out;
  } catch {
    return iso;
  }
}

function TrackInner() {
  const sp = useSearchParams();
  const isEn = useLangStore((s) => s.lang) === 'en';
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
        // ignore storage errors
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

  const active = orders.find((o) => o.order_number === selectedNo) || orders[0] || null;
  const isNegative = active && (active.status === 'cancelled' || active.status === 'returned');
  const activeIdx = active ? getStepIndex(active.status) : 0;
  const courierUrl = active ? getCourierTrackUrl(active.courier, active.tracking_code) : null;

  const copyText = (text: string, label: string) => {
    navigator.clipboard?.writeText(text).then(
      () => toast.success(isEn ? `${label} copied` : `${label} কপি হয়েছে`),
      () => {}
    );
  };

  return (
    <div className="mx-auto max-w-xl px-4 py-10 sm:py-14 space-y-6">
      {/* One Big Centered Track Card */}
      <div className="rounded-3xl border border-[#E6DAC6] bg-[#FFFDFA] p-6 sm:p-8 shadow-sm space-y-5">
        <div className="text-center space-y-1.5">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F3ECDD] text-[#0B2E1F]">
            <Package className="h-6 w-6" />
          </div>
          <h1 className="font-bn text-2xl sm:text-3xl font-bold text-[#0B2E1F]">
            {isEn ? 'Where is your order?' : 'আপনার অর্ডার কোথায়?'}
          </h1>
          <p className="font-bn text-sm text-[#5B6056]">
            {isEn
              ? 'Enter your order number or mobile number'
              : 'অর্ডার নম্বর অথবা মোবাইল নম্বর দিন'}
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runSearch(query);
          }}
          className="space-y-3"
        >
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              isEn
                ? 'e.g. KF-2026-XXXXXX or 01XXXXXXXXX'
                : 'যেমন: KF-2026-XXXXXX অথবা 01XXXXXXXXX'
            }
            aria-label={isEn ? 'Order or mobile number' : 'অর্ডার বা মোবাইল নম্বর'}
            required
            className="h-[54px] w-full rounded-2xl border-2 border-[#D9CFBE] bg-[#FBF6EC] px-4 text-center text-base font-mono text-[#0B2E1F] placeholder:font-bn placeholder:text-[#6B6F65] focus:border-[#0B2E1F] focus:outline-none focus:ring-2 focus:ring-[#0B2E1F]/20"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[#0B2E1F] font-bn text-base font-bold text-[#FBF6EC] hover:bg-[#143d2c] active:scale-[0.98] transition-all disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="h-5 w-5 animate-spin text-[#E3B341]" />
            ) : (
              <Search className="h-5 w-5 text-[#E3B341]" />
            )}
            {loading
              ? isEn ? 'Checking…' : 'খুঁজছি…'
              : isEn ? 'Track Order' : 'অর্ডার দেখুন'}
          </button>
        </form>
      </div>

      {/* Friendly Not Found Error + Call / WhatsApp Help */}
      {err && (
        <div className="animate-fade-up rounded-2xl border border-red-200 bg-red-50 p-5 text-center space-y-3">
          <p className="font-bn text-sm font-semibold text-red-900">{err}</p>
          <div className="flex flex-wrap justify-center gap-2.5">
            <a
              href={`tel:${SUPPORT_PHONE}`}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#0B2E1F] px-4 text-xs font-bn font-bold text-[#FBF6EC]"
            >
              <Phone className="h-3.5 w-3.5 text-[#E3B341]" />
              {isEn ? 'Call Us' : 'কল করুন'}
            </a>
            <a
              href={WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#0B2E1F]/25 bg-white px-4 text-xs font-bn font-bold text-[#0B2E1F]"
            >
              <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
              WhatsApp
            </a>
          </div>
        </div>
      )}

      {/* Multiple Orders Picker (when mobile has >1 order) */}
      {orders.length > 1 && (
        <div className="space-y-2">
          <p className="font-bn text-xs font-bold text-[#5B6056]">
            {isEn
              ? `${orders.length} orders found — tap one to view:`
              : `এই নম্বরে ${toBn(orders.length)}টি অর্ডার পাওয়া গেছে — একটি বাছুন:`}
          </p>
          <div className="grid gap-2">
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

      {/* Active Order Result Card + Beautiful Status Timeline */}
      {active && (
        <div className="animate-fade-up rounded-3xl border border-[#E6DAC6] bg-[#FFFDFA] p-5 sm:p-6 shadow-sm space-y-6">
          {/* Header Row */}
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#E6DAC6]">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="font-mono text-lg font-bold text-[#0B2E1F]">
                  {active.order_number}
                </span>
                <button
                  type="button"
                  onClick={() => copyText(active.order_number, isEn ? 'Order number' : 'অর্ডার নম্বর')}
                  aria-label="Copy order number"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#F3ECDD] text-[#0B2E1F] hover:bg-[#EAE0CA]"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="font-bn text-xs text-[#5B6056]">
                {formatDate(active.created_at, isEn)}
                {active.masked_name ? ` · ${active.masked_name}` : ''}
              </p>
            </div>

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
          </div>

          {/* Cancelled / Returned Clear State */}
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
                  {isEn ? 'Call us if you have any questions.' : 'কোনো প্রশ্ন থাকলে আমাদের কল করুন।'}
                </p>
              </div>
            </div>
          ) : (
            /* Animated 4-Step Progress Timeline */
            <ol className="space-y-4">
              {STEPS.map((step, idx) => {
                const done = idx < activeIdx || active.status === 'delivered';
                const current = idx === activeIdx && active.status !== 'delivered';
                return (
                  <li key={step.key} className="flex items-center gap-3.5">
                    <div className="relative flex h-8 w-8 shrink-0 items-center justify-center">
                      {current && (
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500/35" />
                      )}
                      {done ? (
                        <CheckCircle2 className="relative h-6 w-6 text-emerald-600" />
                      ) : current ? (
                        <span className="relative h-4 w-4 rounded-full bg-emerald-600 ring-4 ring-emerald-500/20" />
                      ) : (
                        <span className="relative h-3.5 w-3.5 rounded-full bg-[#D1CBC0]" />
                      )}
                    </div>
                    <span
                      className={cn(
                        'font-bn text-sm sm:text-base',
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

          {/* Courier Tracking Box (when booked) */}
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
              <div className="flex items-center gap-1.5">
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

          {/* Items & Summary */}
          <div className="space-y-3 pt-4 border-t border-[#E6DAC6] font-bn text-sm">
            {active.items.length > 0 && (
              <ul className="space-y-1.5">
                {active.items.map((it, idx) => (
                  <li key={idx} className="flex items-center justify-between gap-2 text-[#0B2E1F]">
                    <span>
                      {it.product_name} ({it.size} × {isEn ? it.qty : toBn(it.qty)})
                    </span>
                    <span className="font-semibold tabular-nums">
                      {fmtMoney(it.unit_price_bdt * it.qty, isEn)}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E6DAC6] text-xs text-[#5B6056]">
              <span>
                {isEn ? active.zone_label_en || active.area : active.zone_label_bn || active.area}
                {active.eta_bn || active.eta_en
                  ? ` · ${isEn ? active.eta_en : active.eta_bn}`
                  : ''}
              </span>
              <span className="tabular-nums">
                {isEn ? 'Delivery:' : 'ডেলিভারি:'} {fmtMoney(active.delivery_charge, isEn)}
              </span>
            </div>

            <div className="flex items-center justify-between text-base font-bold text-[#0B2E1F]">
              <span>{isEn ? 'Total (COD)' : 'মোট (ক্যাশ অন ডেলিভারি)'}</span>
              <span className="tabular-nums">{fmtMoney(active.total, isEn)}</span>
            </div>
          </div>
        </div>
      )}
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
