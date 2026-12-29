'use client';

const API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8080/api/v1').replace(/\/+$/, '');
const USE_MOCKS = (process.env.NEXT_PUBLIC_USE_MOCKS ?? 'true') === 'true';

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
  const event_id = `evt_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  const payload = { ...event, event_id, currency: 'BDT', page_url: window.location.href };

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
    window.fbq('track', event.event_name, { ...event, currency: 'BDT' }, { eventID: event_id });
  }

  if (!USE_MOCKS) {
    fetch(`${API_BASE}/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {});
  } else {
    console.debug('[KF Next Tracking]', payload);
  }
}
