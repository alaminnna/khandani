'use client';

const API_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL || 'https://khandani.onrender.com/api/v1'
).replace(/\/+$/, '');
const USE_MOCKS = (process.env.NEXT_PUBLIC_USE_MOCKS ?? 'false') === 'true';

declare global {
  interface Window {
    dataLayer?: Array<Record<string, unknown>>;
    fbq?: (...args: unknown[]) => void;
    gtag?: (...args: unknown[]) => void;
  }
}

export function trackEvent(event: {
  event_name: 'PageView' | 'ViewContent' | 'Search' | 'AddToCart' | 'InitiateCheckout' | 'Purchase';
  content_ids?: string[];
  value?: number;
  order_id?: string;
  search_string?: string;
  items?: Array<{ id: string; name: string; price: number; quantity: number }>;
}) {
  if (typeof window === 'undefined') return;
  try {
    if (localStorage.getItem('kf_consent_v1') === 'declined') return;
  } catch {
    // ignore storage errors
  }

  // Deterministic event_id for Purchase ensures exact browser + server CAPI deduplication
  const event_id =
    event.event_name === 'Purchase' && event.order_id
      ? `pur_${event.order_id}`
      : `evt_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  const payload = {
    ...event,
    event_id,
    currency: 'BDT',
    page_url: window.location.href,
  };

  const gaMap = {
    PageView: 'page_view',
    ViewContent: 'view_item',
    Search: 'search',
    AddToCart: 'add_to_cart',
    InitiateCheckout: 'begin_checkout',
    Purchase: 'purchase',
  };

  if (typeof window.gtag === 'function') {
    window.gtag('event', gaMap[event.event_name], {
      currency: 'BDT',
      value: event.value,
      transaction_id: event.order_id,
      search_term: event.search_string,
      items: event.items,
      event_id,
    });
  }
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ event: gaMap[event.event_name], event_id, ecommerce: payload });

  if (typeof window.fbq === 'function') {
    const fbData: Record<string, unknown> = { currency: 'BDT' };
    if (event.value !== undefined) fbData.value = event.value;
    if (event.content_ids?.length) {
      fbData.content_ids = event.content_ids;
      fbData.content_type = 'product';
    }
    if (event.order_id) fbData.order_id = event.order_id;
    window.fbq('track', event.event_name, fbData, { eventID: event_id });
  }

  // Only forward high-value funnel events to Render CAPI (PageView/Search already hit Meta Pixel directly)
  const shouldForwardCapi =
    event.event_name === 'Purchase' ||
    event.event_name === 'InitiateCheckout' ||
    event.event_name === 'AddToCart' ||
    event.event_name === 'ViewContent';

  if (!USE_MOCKS && shouldForwardCapi) {
    const bodyStr = JSON.stringify(payload);
    const url = `${API_BASE}/events`;
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const sent = navigator.sendBeacon(
        url,
        new Blob([bodyStr], { type: 'application/json' })
      );
      if (sent) return;
    }
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: bodyStr,
      keepalive: true,
    }).catch(() => {});
  }
}
