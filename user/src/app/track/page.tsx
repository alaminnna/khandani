'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Search } from 'lucide-react';
import { trackOrder } from '@/lib/api-client';
import { useLangStore } from '@/stores/langStore';
import type { TrackOrderResponse } from '@/lib/types';
import { formatBdt } from '@/lib/utils';

function TrackInner() {
  const sp = useSearchParams();
  const isEn = useLangStore((s) => s.lang) === 'en';
  const [orderNo, setOrderNo] = useState(sp.get('order_number') || '');
  const [phone, setPhone] = useState(sp.get('phone') || '');
  const [result, setResult] = useState<TrackOrderResponse | null>(null);
  const [err, setErr] = useState('');

  const runSearch = async (on: string, ph: string) => {
    setErr('');
    try {
      const res = await trackOrder(on, ph);
      setResult(res);
    } catch (e) {
      setResult(null);
      setErr(
        e instanceof Error
          ? e.message
          : isEn
          ? 'Order not found.'
          : 'পাওয়া যায়নি।'
      );
    }
  };

  useEffect(() => {
    const on = sp.get('order_number');
    const ph = sp.get('phone');
    if (on && ph) runSearch(on, ph);
  }, []);

  return (
    <div className="mx-auto max-w-2xl px-4 py-12 space-y-6">
      <div className="text-center">
        <h1 className="font-bn text-3xl font-bold text-[#0B2E1F]">
          {isEn ? 'Track Your Order' : 'অর্ডার ট্র্যাক করুন'}
        </h1>
        <p className="font-bn text-sm text-muted-foreground mt-1">
          {isEn
            ? 'Enter your order number and phone to check live status'
            : 'অর্ডার নম্বর ও মোবাইল নম্বর দিয়ে আপনার অর্ডারের অবস্থা দেখুন'}
        </p>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          runSearch(orderNo, phone);
        }}
        className="grid gap-3 rounded-2xl border border-[#E6DAC6] bg-[#FFFDFA] p-5 sm:grid-cols-5"
      >
        <input value={orderNo} onChange={(e) => setOrderNo(e.target.value)} placeholder="KF-2026-1001" required className="h-11 rounded-xl border border-input bg-background px-3 text-sm sm:col-span-2" />
        <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01711223344" required className="h-11 rounded-xl border border-input bg-background px-3 text-sm sm:col-span-2" />
        <button type="submit" className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-[#0B2E1F] font-bn font-semibold text-[#FBF6EC]">
          <Search className="h-4 w-4 text-[#E3B341]" /> {isEn ? 'Track' : 'দেখুন'}
        </button>
      </form>
      <p className="text-center text-xs text-muted-foreground">Mock demo: <code>KF-2026-1001</code> / <code>01711223344</code></p>
      {err && <p className="rounded-xl bg-red-50 p-4 text-sm font-bn text-red-700">{err}</p>}
      {result && (
        <div className="rounded-2xl border border-[#E6DAC6] bg-[#FFFDFA] p-6 space-y-4">
          <div className="flex justify-between items-center border-b border-border pb-3">
            <span className="font-mono font-bold text-lg">{result.order_number}</span>
            <span className="rounded-full bg-[#0B2E1F] px-3 py-1 text-xs font-bold uppercase text-[#E3B341]">{result.status}</span>
          </div>
          {result.tracking_code && (
            <p className="rounded-xl bg-[#F3ECDD] p-3 text-sm font-mono font-bold">
              Courier ({result.courier}): {result.tracking_code}
            </p>
          )}
          <p className="text-sm font-bold">{isEn ? 'Total:' : 'মোট:'} {formatBdt(result.total)}</p>
          <ol className="space-y-2 border-l-2 border-[#D9A441] pl-4 text-sm font-bn">
            {result.timeline.map((ev, i) => (
              <li key={i}>
                <p className="font-semibold">{ev.label}</p>
                {ev.note && <p className="text-xs text-muted-foreground">{ev.note}</p>}
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

export default function TrackPage() {
  return (
    <Suspense fallback={<div className="p-12 text-center font-bn">Loading...</div>}>
      <TrackInner />
    </Suspense>
  );
}
