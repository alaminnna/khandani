'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  CheckCircle2,
  Home,
  PackageCheck,
  PhoneCall,
  Truck,
} from 'lucide-react';
import { trackEvent } from '@/lib/tracking';
import { useLangStore } from '@/stores/langStore';
import {
  AnimatedReceiptPrinter,
  type ReceiptSnapshot,
} from '@/components/AnimatedReceiptPrinter';

function SuccessInner() {
  const sp = useSearchParams();
  const lang = useLangStore((s) => s.lang);
  const isEn = lang === 'en';

  const orderNumber = sp.get('order') || '';
  const total = Number(sp.get('total') || 0);
  const phone = sp.get('phone') || '';

  const [receipt, setReceipt] = useState<ReceiptSnapshot>({
    order_number: orderNumber,
    total,
    phone,
  });

  // Always jump straight to the top before the printer machine animation begins
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    }
  }, []);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('kf_last_order_receipt');
      if (raw) {
        const parsed = JSON.parse(raw) as ReceiptSnapshot;
        if (!orderNumber || parsed.order_number === orderNumber) {
          setReceipt({
            ...parsed,
            order_number: parsed.order_number || orderNumber,
            total: parsed.total ?? total,
            phone: parsed.phone || phone,
          });
          return;
        }
      }
    } catch {
      // ignore storage error
    }
    setReceipt({ order_number: orderNumber, total, phone });
  }, [orderNumber, total, phone]);

  useEffect(() => {
    if (orderNumber) {
      const key = `kf_purchase_fired_${orderNumber}`;
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, '1');
        trackEvent({ event_name: 'Purchase', order_id: orderNumber, value: total });
      }
    }
  }, [orderNumber, total]);

  const activeOrderNo = receipt.order_number || orderNumber;
  const activePhone = receipt.phone || phone;

  const steps = [
    {
      icon: PackageCheck,
      label: isEn ? 'Order Received' : 'অর্ডার গ্রহণ হয়েছে',
      active: true,
    },
    {
      icon: PhoneCall,
      label: isEn ? 'Confirmation Call' : 'কনফার্মেশন কল',
      active: false,
    },
    {
      icon: Truck,
      label: isEn ? 'Fast Delivery' : 'হোম ডেলিভারি',
      active: false,
    },
  ];

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:py-12 pb-24 md:pb-16">
      {/* Top Celebration Header */}
      <div className="no-print text-center space-y-3 mb-7">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 ring-8 ring-emerald-50 animate-check-pop">
          <CheckCircle2 className="h-9 w-9" />
        </div>

        <p
          className="text-base text-[#A36F0D] leading-none"
          style={{ fontFamily: '"Palm Coffee", cursive' }}
        >
          {isEn ? 'Thank you for your order' : 'Alhamdulillah · JazakAllah'}
        </p>

        <h1
          className="text-3xl sm:text-4xl text-[#0B2E1F] leading-[1.25]"
          style={{
            fontFamily: isEn
              ? 'var(--font-baloo-da-2), sans-serif'
              : '"Kobiguru", var(--font-hind-siliguri), serif',
            fontWeight: isEn ? 700 : 400,
          }}
        >
          <span className="relative inline-block">
            {isEn ? 'Order Confirmed!' : 'আপনার অর্ডার সফল হয়েছে!'}
            <svg
              viewBox="0 0 220 12"
              aria-hidden="true"
              className="absolute -bottom-1 left-0 w-full h-2.5"
              fill="none"
            >
              <path d="M2 8 Q 110 1 218 7" stroke="#D9A441" strokeWidth="3" strokeLinecap="round" />
            </svg>
          </span>
        </h1>

        <p className="font-bn text-sm sm:text-[15px] text-[#5B6056] max-w-md mx-auto pt-1">
          {isEn
            ? 'Our team will call you shortly to confirm your delivery details.'
            : 'আমরা খুব শীঘ্রই কল করে আপনার অর্ডার ও ডেলিভারি সময় নিশ্চিত করব।'}
        </p>

        {/* Mini 3-step timeline */}
        <div className="mx-auto max-w-md pt-3">
          <div className="grid grid-cols-3 gap-2 rounded-2xl border border-[#E6DAC6] bg-[#FFFDFA] p-3">
            {steps.map(({ icon: Icon, label, active }, idx) => (
              <div key={label} className="flex flex-col items-center gap-1.5 text-center">
                <span
                  className={
                    active
                      ? 'flex h-9 w-9 items-center justify-center rounded-full bg-[#0B2E1F] text-[#E3B341]'
                      : 'flex h-9 w-9 items-center justify-center rounded-full bg-[#F3ECDD] text-[#5B6056]'
                  }
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className="font-bn text-[11px] font-semibold leading-tight text-[#0B2E1F]">
                  {idx + 1}. {label}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Animated Thermal Receipt Printer Component */}
      <AnimatedReceiptPrinter receipt={receipt} isEn={isEn} />

      {/* Action Buttons (clean: Track + Home only) */}
      <div className="no-print mx-auto mt-8 max-w-[360px] grid gap-2.5 sm:grid-cols-2">
        <Link prefetch={false}
          href={`/track?order_number=${encodeURIComponent(activeOrderNo)}&phone=${encodeURIComponent(activePhone)}`}
          className="inline-flex h-12 items-center justify-center gap-1.5 rounded-xl bg-[#0B2E1F] font-bn text-sm font-semibold text-[#FBF6EC] hover:bg-[#143d2c] active:scale-[0.98] transition-colors"
        >
          <Truck className="h-4 w-4 text-[#E3B341]" />
          {isEn ? 'Track Order' : 'অর্ডার ট্র্যাক করুন'}
        </Link>
        <Link prefetch={false}
          href="/"
          className="inline-flex h-12 items-center justify-center gap-1.5 rounded-xl border border-[#E6DAC6] bg-[#FFFDFA] font-bn text-sm font-semibold text-[#0B2E1F] hover:bg-[#F3ECDD] active:scale-[0.98] transition-colors"
        >
          <Home className="h-4 w-4 text-[#0B2E1F]" />
          {isEn ? 'Back to Home' : 'হোমে ফিরুন'}
        </Link>
      </div>
    </div>
  );
}

export default function OrderSuccessPage() {
  return (
    <Suspense
      fallback={
        <div className="p-16 text-center font-bn text-sm text-[#5B6056]">লোড হচ্ছে...</div>
      }
    >
      <SuccessInner />
    </Suspense>
  );
}
