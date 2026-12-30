'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import Script from 'next/script';
import type { PublicSettings } from '@/lib/types';

const API_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL || 'https://khandani.onrender.com/api/v1'
).replace(/\/+$/, '');

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
    _fbq?: unknown;
    __kfPixelId?: string;
  }
}

function hasAnalyticsConsent(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem('kf_consent_v1') !== 'declined';
  } catch {
    return true;
  }
}

/**
 * Exact official Meta Pixel base code (preserves native `arguments` object
 * semantics in `n.queue` and `n.callMethod.apply(n, arguments)`).
 */
function injectOfficialMetaPixel(pixelId: string) {
  if (typeof window === 'undefined' || !pixelId) return;
  if (window.__kfPixelId === pixelId) return;

  const w = window as unknown as Record<string, any>;
  if (!w.fbq) {
    const n: any = function () {
      if (n.callMethod) {
        n.callMethod.apply(n, arguments);
      } else {
        n.queue.push(arguments);
      }
    };
    if (!w._fbq) w._fbq = n;
    n.push = n;
    n.loaded = true;
    n.version = '2.0';
    n.queue = [];
    w.fbq = n;

    const t = document.createElement('script');
    t.async = true;
    t.src = 'https://connect.facebook.net/en_US/fbevents.js';
    t.id = 'kf-meta-pixel-lib';
    const s = document.getElementsByTagName('script')[0];
    if (s && s.parentNode) {
      s.parentNode.insertBefore(t, s);
    } else {
      document.head.appendChild(t);
    }
  }

  window.__kfPixelId = pixelId;
  w.fbq('init', pixelId);
  w.fbq('track', 'PageView');
}

export function AnalyticsScripts({ settings }: { settings: PublicSettings }) {
  const pathname = usePathname();
  const [allowed, setAllowed] = useState(false);
  const lastPathRef = useRef<string | null>(null);

  useEffect(() => {
    const check = () => setAllowed(hasAnalyticsConsent());
    check();
    window.addEventListener('storage', check);
    window.addEventListener('kf:consent-changed', check);
    return () => {
      window.removeEventListener('storage', check);
      window.removeEventListener('kf:consent-changed', check);
    };
  }, []);

  useEffect(() => {
    if (!allowed) return;
    if (settings.meta_pixel_enabled && settings.meta_pixel_id) {
      injectOfficialMetaPixel(settings.meta_pixel_id);
      lastPathRef.current = pathname;
      return;
    }
    let active = true;
    fetch(`${API_BASE}/settings/public`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((live: Partial<PublicSettings> | null) => {
        if (!active || !live) return;
        if (live.meta_pixel_enabled && live.meta_pixel_id) {
          injectOfficialMetaPixel(live.meta_pixel_id);
          lastPathRef.current = pathname;
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [allowed, settings.meta_pixel_enabled, settings.meta_pixel_id]);

  // Fire single PageView on client-side route transitions (never double-fires initial mount)
  useEffect(() => {
    if (!allowed || !window.__kfPixelId || typeof window.fbq !== 'function') return;
    if (lastPathRef.current === null || lastPathRef.current === pathname) return;
    lastPathRef.current = pathname;
    window.fbq('track', 'PageView');
  }, [allowed, pathname]);

  if (!allowed) return null;

  return (
    <>
      {settings.meta_pixel_enabled && settings.meta_pixel_id && (
        <noscript>
          <img
            height="1"
            width="1"
            style={{ display: 'none' }}
            src={`https://www.facebook.com/tr?id=${settings.meta_pixel_id}&ev=PageView&noscript=1`}
            alt=""
          />
        </noscript>
      )}
      {settings.gtm_enabled && settings.google_tag_manager_id && (
        <Script id="gtm-loader" strategy="afterInteractive">
          {`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${settings.google_tag_manager_id}');`}
        </Script>
      )}
      {settings.ga4_enabled && settings.ga4_measurement_id && !settings.gtm_enabled && (
        <>
          <Script
            src={`https://www.googletagmanager.com/gtag/js?id=${settings.ga4_measurement_id}`}
            strategy="afterInteractive"
          />
          <Script id="ga4-config" strategy="afterInteractive">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${settings.ga4_measurement_id}');`}
          </Script>
        </>
      )}
    </>
  );
}
