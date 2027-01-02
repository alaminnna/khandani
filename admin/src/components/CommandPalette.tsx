import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Package,
  Search,
  ShoppingCart,
  Users,
  X,
} from 'lucide-react';
import { adminApi } from '@/lib/api';
import { cn, formatBdt } from '@/lib/utils';
import { useIsEn } from '@/stores/langStore';

interface SearchResult {
  id: string;
  group: 'orders' | 'products' | 'customers';
  title: string;
  subtitle: string;
  to: string;
  badge?: string;
}

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const isEn = useIsEn();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);

  const { data: ordersData } = useQuery({
    queryKey: ['cmd-orders'],
    queryFn: () => adminApi.getOrders({ page: 1 }),
    enabled: open,
    staleTime: 60_000,
  });

  const { data: products } = useQuery({
    queryKey: ['cmd-products'],
    queryFn: adminApi.getProducts,
    enabled: open,
    staleTime: 60_000,
  });

  const { data: customersResp } = useQuery({
    queryKey: ['cmd-customers'],
    queryFn: () => adminApi.getCustomers({ page: 1, per_page: 50 }),
    enabled: open,
    staleTime: 60_000,
  });
  const customers = customersResp?.items ?? [];

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const results = useMemo<SearchResult[]>(() => {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matches = (hay: string) =>
      tokens.length === 0 || tokens.every((t) => hay.includes(t));
    const out: SearchResult[] = [];

    if (
      tokens.length === 0 ||
      matches('create order new manual order phone facebook whatsapp')
    ) {
      out.push({
        id: 'action-new-order',
        group: 'orders',
        title: isEn ? '+ New Manual Order' : '+ নতুন ম্যানুয়াল অর্ডার',
        subtitle: isEn ? 'Create phone / Facebook / WhatsApp order' : 'ফোন / ফেসবুক / হোয়াটসঅ্যাপ অর্ডার',
        to: '/orders/new',
      });
    }

    for (const o of ordersData?.items ?? []) {
      const hay = `${o.order_number} ${o.customer_name} ${o.phone}`.toLowerCase();
      if (matches(hay)) {
        out.push({
          id: `o-${o.id}`,
          group: 'orders',
          title: `${o.order_number} — ${o.customer_name}`,
          subtitle: `${o.phone} · ${formatBdt(o.total)}`,
          to: `/orders/${encodeURIComponent(o.order_number)}`,
          badge: o.status,
        });
      }
      if (out.filter((x) => x.group === 'orders').length >= 5) break;
    }

    for (const p of products ?? []) {
      if (p.status === 'Archived') continue;
      const hay = `${p.name} ${p.name_bn} ${p.sku} ${p.category || ''}`.toLowerCase();
      if (matches(hay)) {
        out.push({
          id: `p-${p.id}`,
          group: 'products',
          title: isEn ? p.name : p.name_bn || p.name,
          subtitle: `${p.sku} · ${formatBdt(p.base_price_bdt)}`,
          to: `/products/${p.id}`,
          badge: p.status,
        });
      }
      if (out.filter((x) => x.group === 'products').length >= 4) break;
    }

    for (const c of customers ?? []) {
      const hay = `${c.name} ${c.phone}`.toLowerCase();
      if (matches(hay)) {
        out.push({
          id: `c-${c.phone}`,
          group: 'customers',
          title: c.name,
          subtitle: `${c.phone} · ${c.order_count} orders`,
          to: '/customers',
        });
      }
      if (out.filter((x) => x.group === 'customers').length >= 4) break;
    }

    return out;
  }, [query, ordersData, products, customers, isEn]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIdx((i) => Math.min(Math.max(0, results.length - 1), i + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIdx((i) => Math.max(0, i - 1));
      } else if (e.key === 'Enter' && results[activeIdx]) {
        e.preventDefault();
        navigate(results[activeIdx].to);
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, results, activeIdx, navigate, onClose]);

  if (!open) return null;

  const iconFor = (g: SearchResult['group']) => {
    if (g === 'orders') return ShoppingCart;
    if (g === 'products') return Package;
    return Users;
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-start justify-center bg-black/50 p-4 pt-[12vh]"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Global search' : 'গ্লোবাল সার্চ'}
      onClick={onClose}
    >
      <div
        className="animate-adm-in w-full max-w-xl overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-border px-4 py-3">
          <Search className="h-4 w-4 text-muted-foreground shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              isEn
                ? 'Search orders, products, customers by phone or name...'
                : 'অর্ডার, পণ্য বা গ্রাহক খুঁজুন (নাম / মোবাইল নম্বর)...'
            }
            className="flex-1 bg-transparent text-sm focus:outline-none placeholder:text-muted-foreground"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2">
          {results.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              {isEn ? 'No matching results.' : 'কোনো ফলাফল পাওয়া যায়নি।'}
            </p>
          ) : (
            <ul className="space-y-0.5">
              {results.map((item, idx) => {
                const Icon = iconFor(item.group);
                const active = idx === activeIdx;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onMouseEnter={() => setActiveIdx(idx)}
                      onClick={() => {
                        navigate(item.to);
                        onClose();
                      }}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors',
                        active ? 'bg-muted text-foreground' : 'hover:bg-muted/60'
                      )}
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary dark:text-[#E3B341]">
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{item.title}</p>
                        <p className="truncate text-xs text-muted-foreground font-mono">
                          {item.subtitle}
                        </p>
                      </div>
                      {item.badge && (
                        <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold capitalize text-accent-foreground">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-border bg-muted/40 px-4 py-2 text-[11px] text-muted-foreground">
          <span>{isEn ? 'Use ↑ ↓ to navigate · Enter to open' : '↑ ↓ দিয়ে সরান · Enter দিয়ে খুলুন'}</span>
          <span className="font-mono">ESC</span>
        </div>
      </div>
    </div>
  );
}
