'use client';

import type { CreateOrderInput, CreateOrderResponse, TrackOrderResponse } from './types';
import { SEED_PRODUCTS } from './seed';
import {
  calculateDeliveryQuote,
  DEFAULT_DELIVERY_CONFIG,
  estimateVariantWeightKg,
  type DeliveryEngineConfig,
} from './delivery';

const API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8080/api/v1').replace(/\/+$/, '');
const USE_MOCKS = (process.env.NEXT_PUBLIC_USE_MOCKS ?? 'true') === 'true';
const MOCK_ORDERS_KEY = 'kf_next_mock_orders_v1';
const DELIVERY_CFG_KEY = 'kf_delivery_config_v1';

export async function getDeliveryConfig(): Promise<DeliveryEngineConfig> {
  if (!USE_MOCKS) {
    try {
      const res = await fetch(`${API_BASE}/settings/delivery`, { cache: 'no-store' });
      if (res.ok) return (await res.json()) as DeliveryEngineConfig;
    } catch {
      // fall through to default config
    }
  }
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(DELIVERY_CFG_KEY);
      if (raw) return JSON.parse(raw) as DeliveryEngineConfig;
    } catch {
      // ignore
    }
  }
  return DEFAULT_DELIVERY_CONFIG;
}

interface MockOrder {
  order_number: string;
  phone: string;
  area: 'inside_dhaka' | 'outside_dhaka';
  subtotal: number;
  delivery_charge: number;
  total: number;
  status: string;
  payment_status: string;
  courier: string | null;
  tracking_code: string | null;
  created_at: string;
  items: Array<{ product_name: string; size: string; qty: number; unit_price_bdt: number }>;
  timeline: Array<{ status: string; label: string; note?: string; timestamp: string }>;
}

const DEFAULT_MOCK_ORDERS: MockOrder[] = [
  {
    order_number: 'KF-2026-1001',
    phone: '01711223344',
    area: 'inside_dhaka',
    subtotal: 2050,
    delivery_charge: 60,
    total: 2110,
    status: 'shipped',
    payment_status: 'unpaid',
    courier: 'steadfast',
    tracking_code: 'STDF-BD-8829104',
    created_at: '2026-12-27T09:15:00Z',
    items: [
      { product_name: 'Khandani Mustard Oil', size: '5L', qty: 1, unit_price_bdt: 1450 },
      { product_name: 'Khandani Mustard Oil', size: '2L', qty: 1, unit_price_bdt: 600 },
    ],
    timeline: [
      { status: 'pending', label: 'অর্ডার গ্রহণ করা হয়েছে', timestamp: '2026-12-27T09:15:00Z' },
      { status: 'confirmed', label: 'Steadfast কুরিয়ারে নিশ্চিত হয়েছে', timestamp: '2026-12-27T11:30:00Z' },
      { status: 'shipped', label: 'কুরিয়ারে পাঠানো হয়েছে', note: 'Tracking: STDF-BD-8829104', timestamp: '2026-12-28T08:40:00Z' },
    ],
  },
];

function loadMockOrders(): MockOrder[] {
  try {
    const raw = localStorage.getItem(MOCK_ORDERS_KEY);
    if (raw) return JSON.parse(raw) as MockOrder[];
  } catch {
    // ignore
  }
  return DEFAULT_MOCK_ORDERS;
}

export async function createOrder(input: CreateOrderInput): Promise<CreateOrderResponse> {
  if (!USE_MOCKS) {
    const res = await fetch(`${API_BASE}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      throw new Error(err?.error?.message || 'অর্ডার সম্পন্ন করা যায়নি।');
    }
    return res.json() as Promise<CreateOrderResponse>;
  }

  await new Promise((r) => setTimeout(r, 250));
  const items = input.items.map((it) => {
    for (const p of SEED_PRODUCTS) {
      const v = p.variants.find((vr) => vr.id === it.variant_id);
      if (v) {
        return { product_name: p.name, size: v.size, qty: it.qty, unit_price_bdt: v.price_bdt };
      }
    }
    throw new Error('পণ্যটি পাওয়া যায়নি।');
  });

  const subtotal = items.reduce((s, i) => s + i.unit_price_bdt * i.qty, 0);
  const rawWeightKg = items.reduce((s, i) => s + estimateVariantWeightKg(i.size) * i.qty, 0);
  const code = (input.coupon_code || '').trim().toUpperCase();
  const discount =
    code === 'KHANDANI100' && subtotal >= 1000
      ? 100
      : code === 'PURE10' && subtotal >= 1500
      ? Math.round(subtotal * 0.1)
      : 0;
  const deliveryCfg = await getDeliveryConfig();
  const quote = calculateDeliveryQuote(
    input.area === 'inside_dhaka' ? 'inside_dhaka' : 'outside_dhaka',
    rawWeightKg,
    subtotal,
    deliveryCfg
  );
  const delivery_charge = quote.customer_charge;
  const total = Math.max(0, subtotal - discount) + delivery_charge;
  const order_number = `KF-2026-${1002 + Math.floor(Math.random() * 890)}`;
  const now = new Date().toISOString();

  const existing = loadMockOrders();
  const created: MockOrder = {
    order_number,
    phone: input.phone.replace(/[^\d]/g, ''),
    area: input.area,
    subtotal,
    delivery_charge,
    total,
    status: 'pending',
    payment_status: 'unpaid',
    courier: null,
    tracking_code: null,
    created_at: now,
    items,
    timeline: [{ status: 'pending', label: 'অর্ডার গ্রহণ করা হয়েছে', timestamp: now }],
  };
  try {
    localStorage.setItem(MOCK_ORDERS_KEY, JSON.stringify([created, ...existing]));
  } catch {
    // ignore
  }
  return { order_number, subtotal, discount, delivery_charge, total, status: 'pending' };
}

export async function validateCoupon(code: string, subtotal: number) {
  if (!USE_MOCKS) {
    const res = await fetch(`${API_BASE}/coupons/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, subtotal }),
    });
    return res.json() as Promise<{ valid: boolean; code: string; discount_bdt: number; message: string }>;
  }
  const c = code.trim().toUpperCase();
  if (c === 'KHANDANI100' && subtotal >= 1000) return { valid: true, code: c, discount_bdt: 100, message: '৳১০০ ছাড় প্রয়োগ হয়েছে!' };
  if (c === 'PURE10' && subtotal >= 1500) {
    const d = Math.round(subtotal * 0.1);
    return { valid: true, code: c, discount_bdt: d, message: `১০% ছাড় (৳${d}) প্রয়োগ হয়েছে!` };
  }
  return { valid: false, code: c, discount_bdt: 0, message: 'কুপন কোডটি সঠিক নয় বা ন্যূনতম অর্ডার পূরণ হয়নি।' };
}

export async function trackOrder(orderNumber: string, phone: string): Promise<TrackOrderResponse> {
  if (!USE_MOCKS) {
    const q = new URLSearchParams({ order_number: orderNumber, phone });
    const res = await fetch(`${API_BASE}/orders/track?${q.toString()}`);
    if (!res.ok) throw new Error('অর্ডারটি খুঁজে পাওয়া যায়নি।');
    return res.json() as Promise<TrackOrderResponse>;
  }
  const cleanPhone = phone.replace(/[^\d]/g, '');
  const cleanOrder = orderNumber.trim().toUpperCase();
  const match = loadMockOrders().find(
    (o) => o.order_number.toUpperCase() === cleanOrder && o.phone === cleanPhone
  );
  if (!match) throw new Error('এই অর্ডার নম্বর ও মোবাইল নম্বরে কোনো অর্ডার পাওয়া যায়নি।');
  return match;
}
