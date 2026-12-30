'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Printer, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { cn, formatBdt } from '@/lib/utils';
import { playFeedback } from '@/lib/feedback';

export interface ReceiptItem {
  name: string;
  name_bn: string;
  size: string;
  qty: number;
  price_bdt: number;
}

export interface ReceiptSnapshot {
  order_number: string;
  created_at?: string;
  customer_name?: string;
  phone?: string;
  address?: string;
  area_label_bn?: string;
  area_label_en?: string;
  zone_label_bn?: string;
  zone_label_en?: string;
  billable_weight_kg?: number;
  subtotal?: number;
  discount?: number;
  coupon_code?: string;
  delivery_charge?: number;
  total: number;
  payment_method?: string;
  items?: ReceiptItem[];
}

function buildBarcodeBars(seed: string): number[] {
  const src = seed || 'KF-ORDER-0001';
  const bars: number[] = [];
  for (let i = 0; i < 42; i++) {
    const ch = src.charCodeAt(i % src.length);
    const val = (ch * (i + 7) + i * 13) % 10;
    bars.push(val > 6 ? 3 : val > 3 ? 2 : 1);
  }
  return bars;
}

export function AnimatedReceiptPrinter({
  receipt,
  isEn,
}: {
  receipt: ReceiptSnapshot;
  isEn: boolean;
}) {
  const [printRun, setPrintRun] = useState(1);
  const [phase, setPhase] = useState<'entering' | 'printing' | 'retracting' | 'done'>('entering');
  const [copied, setCopied] = useState(false);

  // Button morphs into printer -> paper feeds UP with stepped thermal pauses + synced haptic/sound
  useEffect(() => {
    const startTimer = setTimeout(() => {
      setPhase('printing');
      playFeedback('print');
    }, 420);
    const doneTimer = setTimeout(() => {
      setPhase('done');
      playFeedback('success');
    }, 3120);
    return () => {
      clearTimeout(startTimer);
      clearTimeout(doneTimer);
    };
  }, [printRun]);

  const isPrinting = phase === 'printing' || phase === 'retracting';

  const bars = useMemo(() => buildBarcodeBars(receipt.order_number), [receipt.order_number]);

  const formattedTime = useMemo(() => {
    try {
      const d = receipt.created_at ? new Date(receipt.created_at) : new Date();
      return new Intl.DateTimeFormat(isEn ? 'en-BD' : 'bn-BD', {
        timeZone: 'Asia/Dhaka',
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(d);
    } catch {
      return '';
    }
  }, [receipt.created_at, isEn]);

  const handleCopy = async () => {
    if (!receipt.order_number) return;
    try {
      await navigator.clipboard.writeText(receipt.order_number);
      setCopied(true);
      playFeedback('tap');
      toast.success(isEn ? 'Order number copied' : 'অর্ডার নম্বর কপি হয়েছে');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error(isEn ? 'Copy failed' : 'কপি করা যায়নি');
    }
  };

  const handleReplay = () => {
    if (phase === 'retracting') return;
    setPhase('retracting');
    setTimeout(() => {
      setPrintRun((n) => n + 1);
      setPhase('printing');
    }, 560);
  };

  const handlePrint = () => {
    playFeedback('print');
    setPhase('done');
    if (typeof window === 'undefined') return;

    const onAfterPrint = () => {
      playFeedback('success');
      window.removeEventListener('afterprint', onAfterPrint);
    };
    window.addEventListener('afterprint', onAfterPrint, { once: true });

    requestAnimationFrame(() => {
      try {
        window.print();
      } catch {
        window.removeEventListener('afterprint', onAfterPrint);
        playFeedback('error');
        toast.error(isEn ? 'Print failed or blocked' : 'প্রিন্ট করা যায়নি');
      }
    });
  };

  return (
    <div className="mx-auto w-full max-w-[360px]">
      {/* Receipt Clip Viewport — paper rises UP from the slot below (tap to skip animation) */}
      <div
        onClick={() => {
          if (phase === 'entering' || phase === 'printing') {
            setPhase('done');
          }
        }}
        title={phase !== 'done' ? (isEn ? 'Tap to skip' : 'স্কিপ করতে ট্যাপ করুন') : undefined}
        className={cn(
          'relative z-10 overflow-hidden px-3 pt-4 -mb-2',
          phase !== 'done' && 'cursor-pointer'
        )}
      >
        <div
          key={printRun}
          className={cn(
            'print-receipt-only relative text-[#18241B] [filter:drop-shadow(0_10px_22px_rgba(6,26,17,0.16))_drop-shadow(0_2px_5px_rgba(6,26,17,0.08))]',
            phase === 'entering' && 'translate-y-[102%]',
            phase === 'printing' && 'animate-receipt-feed-up',
            phase === 'retracting' && 'animate-receipt-retract-down',
            phase === 'done' && 'translate-y-0'
          )}
        >
          {/* Crisp SVG Sawtooth Perforated TOP Tear Edge (shadow hugs the teeth naturally) */}
          <svg
            aria-hidden="true"
            viewBox="0 0 360 12"
            preserveAspectRatio="none"
            className="block h-3 w-full"
          >
            <path
              d="M0 12 L0 12 L9 1 L18 12 L27 1 L36 12 L45 1 L54 12 L63 1 L72 12 L81 1 L90 12 L99 1 L108 12 L117 1 L126 12 L135 1 L144 12 L153 1 L162 12 L171 1 L180 12 L189 1 L198 12 L207 1 L216 12 L225 1 L234 12 L243 1 L252 12 L261 1 L270 12 L279 1 L288 12 L297 1 L306 12 L315 1 L324 12 L333 1 L342 12 L351 1 L360 12 Z"
              fill="#FFFDF7"
            />
          </svg>

          {/* Main Thermal Paper Body (subtle curled warm paper gradient) */}
          <div className="bg-gradient-to-b from-[#FFFDF8] via-[#FFFDF7] to-[#F7F1E3] border-x border-[#E8DECC]">
            {/* Paper Header */}
            <div className="px-5 pt-4 pb-3.5 text-center border-b border-dashed border-[#CFC2AC]">
              <p
                className="text-2xl text-[#0B2E1F] leading-none"
                style={{ fontFamily: '"Palm Coffee", cursive' }}
              >
                Khandani Foods
              </p>
              <p className="mt-1 font-bn text-[11px] text-[#5B6056]">
                {isEn ? 'Pure & Authentic Bangladeshi Food' : 'খাঁটি স্বাদের বিশ্বস্ত ঠিকানা'}
              </p>
              <div className="mt-2 flex items-center justify-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-700/20 px-2.5 py-0.5 font-bn text-[10px] font-bold text-emerald-800">
                  <Check className="h-3 w-3 stroke-[2.5]" />
                  {isEn ? 'Verified Order' : 'অর্ডার নিশ্চিত'}
                </span>
                {formattedTime && (
                  <span className="font-mono text-[10px] text-[#6B6F65]">{formattedTime}</span>
                )}
              </div>
            </div>

          {/* Order Number Box (tap number or button to copy) */}
          <div className="px-5 py-3 border-b border-dashed border-[#CFC2AC] flex items-center justify-between gap-2 bg-[#FBF6EC]/75">
            <button
              type="button"
              onClick={handleCopy}
              className="text-left group focus:outline-none"
              title={isEn ? 'Tap to copy order number' : 'অর্ডার নম্বর কপি করতে ট্যাপ করুন'}
            >
              <p className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-[#6B6F65]">
                {isEn ? 'Order No' : 'অর্ডার নম্বর'}
              </p>
              <p className="font-mono text-[18px] font-bold text-[#0B2E1F] tracking-wide group-hover:text-[#A36F0D] transition-colors">
                {receipt.order_number || '—'}
              </p>
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="no-print inline-flex h-8 items-center gap-1 rounded-lg border border-[#E6DAC6] bg-[#FFFDFA] px-2.5 text-[11px] font-bn font-semibold text-[#0B2E1F] hover:bg-[#F3ECDD] active:scale-95"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-700" />
                  {isEn ? 'Copied' : 'কপি'}
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-[#A36F0D]" />
                  {isEn ? 'Copy' : 'কপি'}
                </>
              )}
            </button>
          </div>

          {/* Customer details */}
          {(receipt.customer_name || receipt.phone || receipt.address) && (
            <div className="px-5 py-2.5 border-b border-dashed border-[#CFC2AC] space-y-1 text-[12px] font-bn">
              {receipt.customer_name && (
                <div className="flex justify-between gap-3">
                  <span className="text-[#6B6F65] shrink-0">{isEn ? 'Customer' : 'গ্রাহক'}</span>
                  <span className="font-semibold text-right text-[#0B2E1F]">{receipt.customer_name}</span>
                </div>
              )}
              {receipt.phone && (
                <div className="flex justify-between gap-3">
                  <span className="text-[#6B6F65] shrink-0">{isEn ? 'Phone' : 'মোবাইল'}</span>
                  <span className="font-mono font-semibold text-right text-[#0B2E1F]">{receipt.phone}</span>
                </div>
              )}
              {receipt.address && (
                <div className="flex justify-between gap-3">
                  <span className="text-[#6B6F65] shrink-0">{isEn ? 'Address' : 'ঠিকানা'}</span>
                  <span className="text-right text-[#0B2E1F] leading-snug">{receipt.address}</span>
                </div>
              )}
            </div>
          )}

          {/* Itemized Products */}
          {receipt.items && receipt.items.length > 0 && (
            <div className="px-5 py-2.5 border-b border-dashed border-[#CFC2AC] space-y-1.5 text-[12px] font-bn">
              <div className="flex justify-between font-mono text-[10px] uppercase tracking-wider text-[#6B6F65]">
                <span>{isEn ? 'Item' : 'পণ্য'}</span>
                <span>{isEn ? 'Amount' : 'মূল্য'}</span>
              </div>
              {receipt.items.map((it, idx) => (
                <div key={`${it.name}-${it.size}-${idx}`} className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0B2E1F] leading-snug">
                      {isEn ? it.name : it.name_bn}
                    </p>
                    <p className="text-[11px] text-[#6B6F65] font-mono">
                      {it.size} × {it.qty}
                    </p>
                  </div>
                  <span className="font-mono font-bold text-[#0B2E1F] tabular-nums shrink-0">
                    {formatBdt(it.price_bdt * it.qty)}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Totals */}
          <div className="px-5 py-3 space-y-1.5 text-[12px] font-bn border-b border-dashed border-[#CFC2AC]">
            {typeof receipt.subtotal === 'number' && (
              <div className="flex justify-between">
                <span className="text-[#5B6056]">{isEn ? 'Subtotal' : 'পণ্যের মূল্য'}</span>
                <span className="font-mono tabular-nums">{formatBdt(receipt.subtotal)}</span>
              </div>
            )}
            {typeof receipt.delivery_charge === 'number' && (
              <div className="flex justify-between">
                <span className="text-[#5B6056]">
                  {isEn ? 'Delivery' : 'ডেলিভারি'}
                  {receipt.billable_weight_kg
                    ? isEn
                      ? ` (${receipt.billable_weight_kg}kg)`
                      : ` (${receipt.billable_weight_kg} কেজি)`
                    : ''}
                </span>
                <span className="font-mono tabular-nums">
                  {receipt.delivery_charge === 0
                    ? isEn
                      ? 'FREE'
                      : 'ফ্রি'
                    : formatBdt(receipt.delivery_charge)}
                </span>
              </div>
            )}
            <div className="flex items-baseline justify-between pt-2 border-t border-[#E6DAC6]">
              <span className="text-sm font-bold text-[#0B2E1F]">
                {isEn ? 'TOTAL (COD)' : 'সর্বমোট (COD)'}
              </span>
              <span className="font-mono text-xl font-extrabold text-[#A36F0D] tabular-nums">
                {formatBdt(receipt.total)}
              </span>
            </div>
          </div>

          {/* COD Stamp + Barcode */}
          <div className="px-5 pt-3 pb-5 text-center space-y-2">
            <span className="inline-block rounded-full border border-emerald-700/40 bg-emerald-50 px-3 py-1 font-bn text-[10px] font-bold text-emerald-800 tracking-wide">
              {isEn
                ? 'CASH ON DELIVERY · PAY ON RECEIPT'
                : 'ক্যাশ অন ডেলিভারি · পণ্য হাতে পেয়ে টাকা দিন'}
            </span>

            <div className="pt-0.5 flex justify-center">
              <svg
                viewBox="0 0 180 32"
                className="h-8 w-44 text-[#0B2E1F]"
                role="img"
                aria-label={`Barcode for ${receipt.order_number}`}
              >
                {(() => {
                  let x = 4;
                  return bars.map((w, i) => {
                    const el =
                      i % 2 === 0 ? (
                        <rect key={i} x={x} y={0} width={w} height={32} fill="currentColor" />
                      ) : null;
                    x += w + 1.5;
                    return el;
                  });
                })()}
              </svg>
            </div>
            <p className="font-mono text-[9px] tracking-[0.2em] text-[#6B6F65]">
              {receipt.order_number || 'KHANDANI-FOODS'}
            </p>
          </div>
          </div>
        </div>

        {/* Subtle contact shadow right where paper emerges from the slot */}
        <div className="no-print pointer-events-none absolute left-3 right-3 bottom-0 z-10 h-5 bg-gradient-to-t from-[#061A11]/22 via-[#061A11]/6 to-transparent" />
      </div>

      {/* Bottom Thermal Printer Housing — sleek brushed POS dock */}
      <div className="no-print animate-printer-in relative z-20 rounded-t-[16px] rounded-b-[26px] border border-[#0B2E1F] bg-gradient-to-b from-[#0E3A27] via-[#0B2E1F] to-[#082217] px-5 pt-3.5 pb-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_18px_36px_rgba(6,26,17,0.34),0_2px_8px_rgba(6,26,17,0.16)]">
        {/* Paper exit slot at top of printer (smoothly opens as button morphs!) */}
        <div className="relative">
          <div className="animate-slot-open h-3.5 w-full rounded-full bg-[#05150E] shadow-[inset_0_3px_8px_rgba(0,0,0,0.9),0_1px_0_rgba(255,255,255,0.08)] flex items-center px-2">
            <div className="h-[1.5px] w-full rounded-full bg-white/10" />
          </div>
          {isPrinting && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-4 -top-1 h-2 rounded-full bg-[#E3B341]/30 blur-sm animate-pulse"
            />
          )}
        </div>

        <div className="mt-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={cn(
                'h-2.5 w-2.5 shrink-0 rounded-full transition-all duration-500',
                isPrinting
                  ? 'animate-pulse bg-[#E3B341] shadow-[0_0_10px_#E3B341]'
                  : 'bg-emerald-400 shadow-[0_0_10px_#34D399]'
              )}
            />
            <div className="min-w-0 leading-tight">
              <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#E3B341] truncate">
                {isPrinting
                  ? isEn
                    ? 'Printing…'
                    : 'প্রিন্ট হচ্ছে…'
                  : isEn
                  ? 'Order confirmed'
                  : 'অর্ডার সফল'}
              </p>
              <p className="font-mono text-[8.5px] uppercase tracking-[0.2em] text-[#FBF6EC]/40">
                Khandani · POS
              </p>
            </div>
          </div>

          {/* Subtle icon-only Replay & Print controls (zero bulky pill stack) */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleReplay}
              aria-label={isEn ? 'Replay print animation' : 'আবার প্রিন্ট দেখুন'}
              title={isEn ? 'Replay' : 'আবার প্রিন্ট'}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-[#FBF6EC]/15 bg-[#143d2c] text-[#E3B341] hover:bg-[#1c513b] active:scale-95 transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handlePrint}
              aria-label={isEn ? 'Print or save PDF' : 'রসিদ প্রিন্ট / PDF'}
              title={isEn ? 'Print / PDF' : 'প্রিন্ট / PDF'}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E3B341] text-[#0B2E1F] shadow-sm hover:bg-[#ecc25a] active:scale-95 transition-colors"
            >
              <Printer className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
