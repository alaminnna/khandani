'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Cookie } from 'lucide-react';
import { useLangStore } from '@/stores/langStore';

const CONSENT_KEY = 'kf_consent_v1';

export function ConsentBanner() {
  const isEn = useLangStore((s) => s.lang === 'en');
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(CONSENT_KEY);
      if (!saved) setVisible(true);
    } catch {
      setVisible(false);
    }
  }, []);

  const choose = (val: 'accepted' | 'declined') => {
    try {
      localStorage.setItem(CONSENT_KEY, val);
      window.dispatchEvent(new Event('kf:consent-changed'));
    } catch {
      // ignore
    }
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div
      role="region"
      aria-label={isEn ? 'Cookie consent' : 'কুকি সম্মতি'}
      className="fixed bottom-20 left-3 right-3 z-40 mx-auto max-w-xl rounded-2xl border border-border bg-card p-4 shadow-xl md:bottom-5 md:left-5 md:right-auto animate-fade-up"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-[#A36F0D] dark:text-[#E3B341]">
          <Cookie className="h-4 w-4" />
        </span>
        <div className="space-y-2.5 text-xs font-bn">
          <p className="leading-relaxed text-foreground/90">
            {isEn ? (
              <>
                We use cookies for basic analytics & smoother checkout. Read our{' '}
                <Link prefetch={false} href="/privacy" className="font-semibold underline text-[#A36F0D] dark:text-[#E3B341]">
                  Privacy Policy
                </Link>
                .
              </>
            ) : (
              <>
                ভালো অভিজ্ঞতা ও সাইট বিশ্লেষণের জন্য আমরা কুকি ব্যবহার করি। বিস্তারিত জানুন{' '}
                <Link prefetch={false} href="/privacy" className="font-semibold underline text-[#A36F0D] dark:text-[#E3B341]">
                  প্রাইভেসি পলিসি
                </Link>
                -তে।
              </>
            )}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => choose('accepted')}
              className="rounded-xl bg-[#0B2E1F] px-4 py-2 text-xs font-semibold text-[#FBF6EC] hover:bg-[#143d2c]"
            >
              {isEn ? 'Accept' : 'সম্মত আছি'}
            </button>
            <button
              type="button"
              onClick={() => choose('declined')}
              className="rounded-xl border border-border px-4 py-2 text-xs font-semibold text-muted-foreground hover:bg-muted"
            >
              {isEn ? 'Decline' : 'প্রত্যাখ্যান'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
