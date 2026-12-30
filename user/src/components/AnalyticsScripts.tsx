'use client';

import { useEffect, useState } from 'react';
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

function injectMetaPixel(pixelId: string) {
  if (typeof window === 'undefined' || !pixelId) return;
  if (window.__kfPixelId === pixelId) return;

  if (!window.fbq) {
    const n: ((...args: unknown[]) => void) & {
      callMethod?: (...args: unknown[]) => void;
      queue: unknown[][];
      push: (...args: unknown[]) => void;
      loaded: boolean;
      version: string;
    } = Object.assign(
      function (...args: unknown[]) {
        if (n.callMethod) n.callMethod(...args);
        else n.queue.push(args);
      },
      {
        queue: [] as unknown[][],
        push: function (...args: unknown[]) {
          n.queue.push(args);
        },
        loaded: true,
        version: '2.0',
      }
    );
    window.fbq = n;
    window._fbq = n;

    const s = document.createElement('script');
    s.async = true;
    s.src = 'https://connect.facebook.net/en_US/fbevents.js';
    s.id = 'kf-meta-pixel-lib';
    document.head.appendChild(s);
  }

  window.__kfPixelId = pixelId;
  window.fbq('init', pixelId);
  window.fbq('track', 'PageView');
}

export function AnalyticsScripts({ settings }: { settings: PublicSettings }) {
  const [allowed, setAllowed] = useState(false);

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
      injectMetaPixel(settings.meta_pixel_id);
      return;
    }
    // Fallback: fetch live public settings once in case SSR HTML was ISR-cached before Pixel was enabled
    let active = true;
    fetch(`${API_BASE}/settings/public`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((live: Partial<PublicSettings> | null) => {
        if (!active || !live) return;
        if (live.meta_pixel_enabled && live.meta_pixel_id) {
          injectMetaPixel(live.meta_pixel_id);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [allowed, settings.meta_pixel_enabled, settings.meta_pixel_id]);

  if (!allowed) return null;

  return (
    <>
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
