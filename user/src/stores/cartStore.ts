'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface CartItem {
  variant_id: string;
  product_id: string;
  slug: string;
  name: string;
  name_bn: string;
  size: string;
  sku: string;
  price_bdt: number;
  image: string;
  qty: number;
  max_stock: number;
}

interface CartState {
  items: CartItem[];
  addItem: (item: Omit<CartItem, 'qty'>, qty?: number) => void;
  updateQty: (variantId: string, qty: number) => void;
  removeItem: (variantId: string) => void;
  clearCart: () => void;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      addItem: (incoming, qty = 1) =>
        set((state) => {
          const existing = state.items.find((i) => i.variant_id === incoming.variant_id);
          if (existing) {
            return {
              items: state.items.map((i) =>
                i.variant_id === incoming.variant_id
                  ? { ...i, qty: Math.min(i.max_stock || 99, i.qty + qty) }
                  : i
              ),
            };
          }
          return { items: [...state.items, { ...incoming, qty }] };
        }),
      updateQty: (variantId, qty) => {
        if (qty <= 0) {
          get().removeItem(variantId);
          return;
        }
        set((state) => ({
          items: state.items.map((i) =>
            i.variant_id === variantId ? { ...i, qty: Math.min(i.max_stock || 99, qty) } : i
          ),
        }));
      },
      removeItem: (variantId) =>
        set((state) => ({ items: state.items.filter((i) => i.variant_id !== variantId) })),
      clearCart: () => set({ items: [] }),
    }),
    { name: 'kf_next_cart_v1' }
  )
);
