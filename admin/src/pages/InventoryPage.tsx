import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Boxes,
  Download,
  History,
  Layers,
  PackageCheck,
  Search,
  SlidersHorizontal,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { adminApi, type InventoryRow } from '@/lib/api';
import { assetUrl, cn, formatBdt, formatDateTime, mediaProxyUrl } from '@/lib/utils';
import { useIsEn } from '@/stores/langStore';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, Label, Modal, Skeleton } from '@/components/ui/primitives';

type FilterTab = 'all' | 'healthy' | 'low' | 'out' | 'archived';
type SortKey = 'stock_asc' | 'stock_desc' | 'value_desc' | 'name';

const QUICK_DELTAS = [-10, -5, -1, 10, 25, 50];

function stockHealth(stock: number, lowThreshold: number, isEn: boolean) {
  const criticalThreshold = Math.max(1, Math.min(20, Math.floor(lowThreshold * 0.4)));
  const maxBar = Math.max(100, lowThreshold * 2);
  if (stock <= 0) {
    return {
      label: isEn ? 'Out of stock' : 'স্টক শেষ',
      variant: 'danger' as const,
      bar: 'bg-red-500',
      pct: 0,
    };
  }
  if (stock <= criticalThreshold) {
    return {
      label: isEn ? 'Critical' : 'জরুরি কম',
      variant: 'danger' as const,
      bar: 'bg-red-500',
      pct: Math.min(100, (stock / maxBar) * 100),
    };
  }
  if (stock <= lowThreshold) {
    return {
      label: isEn ? 'Low stock' : 'কম স্টক',
      variant: 'warning' as const,
      bar: 'bg-amber-500',
      pct: Math.min(100, (stock / maxBar) * 100),
    };
  }
  return {
    label: isEn ? 'Healthy' : 'পর্যাপ্ত',
    variant: 'success' as const,
    bar: 'bg-emerald-500',
    pct: Math.min(100, (stock / maxBar) * 100),
  };
}

export default function InventoryPage() {
  const qc = useQueryClient();
  const isEn = useIsEn();
  const [target, setTarget] = useState<InventoryRow | null>(null);
  const [delta, setDelta] = useState(0);
  const [reason, setReason] = useState('');
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<FilterTab>('all');
  const [sortBy, setSortBy] = useState<SortKey>('stock_asc');
  const [proxyFallback, setProxyFallback] = useState<Record<string, boolean>>({});
  const [lowThreshold, setLowThreshold] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('kf_low_stock_threshold_v1'));
      return saved > 0 ? saved : 50;
    } catch {
      return 50;
    }
  });

  const { data, isLoading } = useQuery({
    queryKey: ['admin-inventory'],
    queryFn: adminApi.getInventory,
  });

  const adjustMut = useMutation({
    mutationFn: adminApi.adjustStock,
    onSuccess: async () => {
      toast.success(isEn ? 'Stock updated successfully' : 'স্টক সফলভাবে আপডেট হয়েছে');
      setTarget(null);
      setDelta(0);
      setReason('');
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['admin-inventory'] }),
        qc.invalidateQueries({ queryKey: ['sidebar-inventory'] }),
        qc.invalidateQueries({ queryKey: ['dashboard'] }),
        qc.invalidateQueries({ queryKey: ['admin-products'] }),
      ]);
      await qc.refetchQueries({ queryKey: ['admin-inventory'] });
    },
    onError: (err) => {
      toast.error(
        err instanceof Error
          ? err.message
          : isEn
          ? 'Failed to update stock'
          : 'স্টক আপডেট করা যায়নি'
      );
    },
  });

  const rows = data?.rows ?? [];
  const adjustments = data?.adjustments ?? [];

  const stats = useMemo(() => {
    const activeRows = rows.filter((r) => r.status === 'Active');
    const archivedRows = rows.filter((r) => r.status === 'Archived');
    const totalUnits = activeRows.reduce((s, r) => s + r.stock, 0);
    const lowCount = activeRows.filter((r) => r.stock <= lowThreshold).length;
    const outCount = activeRows.filter((r) => r.stock <= 0).length;
    const stockValue = activeRows.reduce((s, r) => s + r.stock * r.price_bdt, 0);
    return {
      activeVariants: activeRows.length,
      archivedVariants: archivedRows.length,
      totalUnits,
      lowCount,
      outCount,
      stockValue,
    };
  }, [rows, lowThreshold]);

  const filteredRows = useMemo(() => {
    const tokens = search
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    const list = rows.filter((r) => {
      if (tab === 'all' && r.status === 'Archived') return false;
      if (tab === 'healthy' && (r.status !== 'Active' || r.stock <= lowThreshold)) return false;
      if (tab === 'low' && (r.status !== 'Active' || r.stock > lowThreshold || r.stock <= 0)) return false;
      if (tab === 'out' && (r.status !== 'Active' || r.stock > 0)) return false;
      if (tab === 'archived' && r.status !== 'Archived') return false;
      if (tokens.length > 0) {
        const hay = `${r.product_name} ${r.category} ${r.size} ${r.sku} ${r.status}`.toLowerCase();
        return tokens.every((t) => hay.includes(t));
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'stock_asc') return a.stock - b.stock;
      if (sortBy === 'stock_desc') return b.stock - a.stock;
      if (sortBy === 'value_desc') return b.stock * b.price_bdt - a.stock * a.price_bdt;
      return `${a.product_name} ${a.size}`.localeCompare(`${b.product_name} ${b.size}`);
    });
  }, [rows, search, tab, lowThreshold, sortBy]);

  const imageByVariant = useMemo(() => {
    const map = new Map<string, string>();
    rows.forEach((r) => {
      if (r.image) map.set(r.variant_id, r.image);
    });
    return map;
  }, [rows]);

  const handleExportCsv = () => {
    const header = ['Product', 'Category', 'Size', 'SKU', 'Stock', 'Price BDT', 'Value BDT', 'Status'];
    const lines = [header.join(',')];
    for (const r of filteredRows) {
      lines.push(
        [
          `"${(r.product_name || '').replace(/"/g, '""')}"`,
          `"${(r.category || '').replace(/"/g, '""')}"`,
          `"${(r.size || '').replace(/"/g, '""')}"`,
          `"${(r.sku || '').replace(/"/g, '""')}"`,
          r.stock,
          r.price_bdt,
          r.stock * r.price_bdt,
          r.status,
        ].join(',')
      );
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `khandani-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(isEn ? 'Inventory CSV exported' : 'ইনভেন্টরি CSV ডাউনলোড হয়েছে');
  };

  const handleExportHistoryCsv = () => {
    const header = ['Date', 'Product', 'Size', 'Delta', 'Previous', 'New', 'Reason', 'Actor'];
    const lines = [header.join(',')];
    for (const a of adjustments) {
      lines.push(
        [
          `"${a.created_at || ''}"`,
          `"${(a.product_name || '').replace(/"/g, '""')}"`,
          `"${(a.size || '').replace(/"/g, '""')}"`,
          a.delta,
          a.previous_stock,
          a.new_stock,
          `"${(a.reason || '').replace(/"/g, '""')}"`,
          `"${(a.actor || '').replace(/"/g, '""')}"`,
        ].join(',')
      );
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `khandani-stock-history-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(isEn ? 'History CSV exported' : 'হিস্ট্রি CSV ডাউনলোড হয়েছে');
  };

  const getImgSrc = (key: string, img?: string | null) => {
    if (!img) return '';
    return proxyFallback[key] ? mediaProxyUrl(img) : assetUrl(img);
  };

  const tabs: Array<{ key: FilterTab; label: string; count: number }> = [
    { key: 'all', label: isEn ? 'Active' : 'সক্রিয়', count: stats.activeVariants },
    {
      key: 'healthy',
      label: isEn ? 'Healthy' : 'পর্যাপ্ত',
      count: rows.filter((r) => r.status === 'Active' && r.stock > lowThreshold).length,
    },
    {
      key: 'low',
      label: isEn ? 'Low Stock' : 'কম স্টক',
      count: rows.filter((r) => r.status === 'Active' && r.stock > 0 && r.stock <= lowThreshold).length,
    },
    { key: 'out', label: isEn ? 'Out of Stock' : 'স্টক শেষ', count: stats.outCount },
    { key: 'archived', label: isEn ? 'Archived' : 'আর্কাইভড', count: stats.archivedVariants },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {isEn ? 'Inventory' : 'স্টক ও ইনভেন্টরি'}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isEn
              ? 'Track live variant stock, low-stock alerts, and adjustment logs.'
              : 'ভেরিয়েন্ট অনুযায়ী লাইভ স্টক, কম স্টক সতর্কতা ও পরিবর্তনের ইতিহাস দেখুন।'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-1.5 text-xs">
            <span className="text-muted-foreground">
              {isEn ? 'Low threshold:' : 'কম স্টক সীমা:'}
            </span>
            <input
              type="number"
              min={1}
              max={1000}
              value={lowThreshold}
              onChange={(e) => {
                const v = Math.max(1, Number(e.target.value) || 50);
                setLowThreshold(v);
                try {
                  localStorage.setItem('kf_low_stock_threshold_v1', String(v));
                } catch {}
              }}
              className="w-16 rounded border border-input bg-background px-1.5 py-0.5 text-xs font-semibold tabular-nums"
            />
          </div>
          <Button type="button" variant="outline" size="sm" onClick={handleExportCsv}>
            <Download className="h-3.5 w-3.5" />
            {isEn ? 'Export CSV' : 'CSV এক্সপোর্ট'}
          </Button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: isEn ? 'Active Variants' : 'সক্রিয় ভেরিয়েন্ট',
            value: stats.activeVariants,
            sub: isEn
              ? `${stats.archivedVariants} archived (${stats.activeVariants + stats.archivedVariants} total)`
              : `${stats.archivedVariants}টি আর্কাইভড (মোট ${stats.activeVariants + stats.archivedVariants})`,
            icon: Layers,
            accent: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
          },
          {
            label: isEn ? 'Units in Stock' : 'মোট স্টক সংখ্যা',
            value: stats.totalUnits.toLocaleString('en-BD'),
            sub: isEn ? 'Active sellable inventory' : 'বিক্রয়যোগ্য সক্রিয় স্টক',
            icon: PackageCheck,
            accent: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
          },
          {
            label: isEn ? 'Low Stock Alerts' : 'কম স্টক সতর্কতা',
            value: stats.lowCount,
            sub: isEn
              ? `Active variants at or below ${lowThreshold} units`
              : `${lowThreshold} বা তার কম ইউনিটের সক্রিয় ভেরিয়েন্ট`,
            icon: AlertTriangle,
            accent: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
          },
          {
            label: isEn ? 'Stock Value' : 'স্টকের মোট মূল্য',
            value: formatBdt(stats.stockValue),
            sub: isEn ? 'Based on current selling price' : 'বর্তমান বিক্রয় মূল্যের ভিত্তিতে',
            icon: Wallet,
            accent: 'bg-primary/15 text-primary',
          },
        ].map(({ label, value, sub, icon: Icon, accent }) => (
          <Card key={label} className="p-5 flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">{label}</p>
              <p className="mt-1.5 text-2xl font-extrabold tabular-nums tracking-tight">{value}</p>
              <p className="mt-1 text-[11px] text-muted-foreground">{sub}</p>
            </div>
            <div className={cn('rounded-xl p-2.5 shrink-0', accent)}>
              <Icon className="h-5 w-5" />
            </div>
          </Card>
        ))}
      </div>

      {/* Toolbar: Tabs + Search + Sort */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all',
                tab === t.key
                  ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                  : 'border-border bg-card hover:bg-muted text-foreground/80'
              )}
            >
              {t.label}
              <span
                className={cn(
                  'rounded-full px-1.5 py-0.5 text-[10px] tabular-nums',
                  tab === t.key ? 'bg-white/20' : 'bg-muted text-muted-foreground'
                )}
              >
                {t.count}
              </span>
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isEn ? 'Search product, SKU, size...' : 'পণ্য, SKU, সাইজ খুঁজুন...'}
              className="pl-9"
            />
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="h-9 rounded-md border border-input bg-background px-3 text-xs font-medium"
            aria-label={isEn ? 'Sort inventory' : 'সাজান'}
          >
            <option value="stock_asc">{isEn ? 'Stock: Low to High' : 'স্টক: কম থেকে বেশি'}</option>
            <option value="stock_desc">{isEn ? 'Stock: High to Low' : 'স্টক: বেশি থেকে কম'}</option>
            <option value="value_desc">{isEn ? 'Value: High to Low' : 'মূল্য: বেশি থেকে কম'}</option>
            <option value="name">{isEn ? 'Name: A–Z' : 'নাম: A–Z'}</option>
          </select>
        </div>
      </div>

      {/* Inventory Table with Product Images */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-5 py-3.5 font-semibold">{isEn ? 'Product' : 'পণ্য'}</th>
                <th className="px-4 py-3.5 font-semibold">{isEn ? 'Size / Variant' : 'সাইজ / ভেরিয়েন্ট'}</th>
                <th className="px-4 py-3.5 font-semibold">SKU</th>
                <th className="px-4 py-3.5 font-semibold text-right">{isEn ? 'Unit Price' : 'দর'}</th>
                <th className="px-4 py-3.5 font-semibold">{isEn ? 'Stock Level' : 'স্টক অবস্থা'}</th>
                <th className="px-4 py-3.5 font-semibold text-right">{isEn ? 'Value' : 'মূল্য'}</th>
                <th className="px-5 py-3.5 font-semibold text-right">{isEn ? 'Action' : 'অ্যাকশন'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={7} className="px-5 py-3">
                      <Skeleton className="h-12 w-full" />
                    </td>
                  </tr>
                ))
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-muted-foreground">
                    <Boxes className="mx-auto mb-2 h-8 w-8 opacity-40" />
                    {isEn ? 'No inventory items match your filter.' : 'আপনার ফিল্টার অনুযায়ী কোনো পণ্য পাওয়া যায়নি।'}
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const health = stockHealth(row.stock, lowThreshold, isEn);
                  const rowValue = row.stock * row.price_bdt;
                  return (
                    <tr
                      key={row.variant_id}
                      className="group transition-colors hover:bg-muted/35"
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3.5">
                          <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-border bg-muted shadow-xs">
                            {row.image ? (
                              <img
                                src={getImgSrc(row.variant_id, row.image)}
                                alt={row.product_name}
                                width={48}
                                height={48}
                                loading="lazy"
                                onError={() => {
                                  if (!proxyFallback[row.variant_id]) {
                                    setProxyFallback((prev) => ({ ...prev, [row.variant_id]: true }));
                                  }
                                }}
                                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                                <Boxes className="h-4 w-4 opacity-50" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="font-semibold text-foreground truncate">
                                {row.product_name}
                              </p>
                              {row.status === 'Archived' && (
                                <Badge variant="muted">{isEn ? 'Archived' : 'আর্কাইভড'}</Badge>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground">{row.category}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="inline-flex items-center rounded-md border border-border bg-muted/60 px-2.5 py-1 text-xs font-semibold">
                          {row.size}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-muted-foreground">
                        {row.sku}
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums text-xs font-medium">
                        {formatBdt(row.price_bdt)}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="min-w-[140px] space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-bold tabular-nums">
                              {row.stock} {isEn ? 'pcs' : 'টি'}
                            </span>
                            <Badge variant={health.variant}>{health.label}</Badge>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                            <div
                              className={cn('h-full rounded-full transition-all', health.bar)}
                              style={{ width: `${health.pct}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums text-xs font-semibold text-foreground/85">
                        {formatBdt(rowValue)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={row.status === 'Archived'}
                          title={
                            row.status === 'Archived'
                              ? isEn
                                ? 'Restore product before adjusting stock'
                                : 'স্টক পরিবর্তনের আগে পণ্য সক্রিয় করুন'
                              : undefined
                          }
                          onClick={() => {
                            setTarget(row);
                            setDelta(0);
                            setReason('');
                          }}
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5" />
                          {isEn ? 'Adjust' : 'সমন্বয়'}
                        </Button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Adjustment History */}
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-5 py-3.5">
          <History className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-bold">
            {isEn ? 'Adjustment History' : 'স্টক পরিবর্তনের ইতিহাস'}
          </h2>
          <span className="ml-auto text-xs text-muted-foreground">
            {adjustments.length}{' '}
            {isEn ? (adjustments.length === 1 ? 'record' : 'records') : 'টি রেকর্ড'}
          </span>
          {adjustments.length > 0 && (
            <Button type="button" variant="outline" size="sm" onClick={handleExportHistoryCsv}>
              <Download className="h-3 w-3" />
              CSV
            </Button>
          )}
        </div>
        <div className="divide-y divide-border">
          {adjustments.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-muted-foreground">
              {isEn ? 'No stock adjustments logged yet.' : 'এখনো কোনো স্টক পরিবর্তন রেকর্ড হয়নি।'}
            </p>
          ) : (
            adjustments.map((adj) => {
              const isPositive = adj.delta >= 0;
              const img = imageByVariant.get(adj.variant_id);
              const imgKey = `hist-${adj.id}`;
              return (
                <div
                  key={adj.id}
                  className="flex flex-wrap items-center gap-4 px-5 py-3.5 transition-colors hover:bg-muted/30"
                >
                  <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-border bg-muted">
                    {img ? (
                      <img
                        src={getImgSrc(imgKey, img)}
                        alt={adj.product_name}
                        width={40}
                        height={40}
                        onError={() => {
                          if (!proxyFallback[imgKey]) {
                            setProxyFallback((prev) => ({ ...prev, [imgKey]: true }));
                          }
                        }}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                        <Boxes className="h-4 w-4 opacity-40" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">
                      {adj.product_name}{' '}
                      <span className="text-xs font-normal text-muted-foreground">
                        ({adj.size})
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground truncate">
                      {adj.reason}
                      {adj.actor ? ` · ${adj.actor}` : ''}
                    </p>
                  </div>
                  <div
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold tabular-nums',
                      isPositive
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-red-500/15 text-red-700 dark:text-red-300'
                    )}
                  >
                    {isPositive ? (
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    ) : (
                      <ArrowDownRight className="h-3.5 w-3.5" />
                    )}
                    {isPositive ? `+${adj.delta}` : adj.delta}
                  </div>
                  <div className="text-right text-xs text-muted-foreground tabular-nums min-w-[110px]">
                    <p className="font-semibold text-foreground">
                      {adj.previous_stock} → {adj.new_stock}
                    </p>
                    <p>{formatDateTime(adj.created_at)}</p>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </Card>

      {/* Adjust Stock Modal */}
      {target && (
        <Modal
          open
          onClose={() => setTarget(null)}
          title={isEn ? 'Adjust Variant Stock' : 'ভেরিয়েন্ট স্টক সমন্বয়'}
        >
          <form
            className="space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (delta === 0) {
                toast.error(
                  isEn
                    ? 'Please enter a non-zero quantity change.'
                    : 'শূন্য ছাড়া অন্য একটি সংখ্যা লিখুন।'
                );
                return;
              }
              if (!reason.trim()) {
                toast.error(isEn ? 'Reason is required.' : 'কারণ উল্লেখ করা বাধ্যতামূলক।');
                return;
              }
              adjustMut.mutate({
                variant_id: target.variant_id,
                delta,
                reason: reason.trim(),
              });
            }}
          >
            {/* Product Preview Header */}
            <div className="flex items-center gap-3.5 rounded-xl border border-border bg-muted/40 p-3.5">
              {target.image ? (
                <img
                  src={getImgSrc(`modal-${target.variant_id}`, target.image)}
                  alt={target.product_name}
                  width={56}
                  height={56}
                  className="h-14 w-14 rounded-xl border border-border object-cover bg-white"
                />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-border bg-muted">
                  <Boxes className="h-5 w-5 text-muted-foreground opacity-50" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="font-bold truncate">{target.product_name}</p>
                <p className="text-xs text-muted-foreground">
                  {target.size} · <span className="font-mono">{target.sku}</span>
                </p>
              </div>
              <div className="text-right tabular-nums">
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                  {isEn ? 'Preview' : 'প্রিভিউ'}
                </p>
                <p className="text-sm font-extrabold">
                  {target.stock} →{' '}
                  <span className={delta >= 0 ? 'text-emerald-600' : 'text-red-600'}>
                    {Math.max(0, target.stock + delta)}
                  </span>
                </p>
              </div>
            </div>

            {/* Quick Delta Chips */}
            <div className="space-y-1.5">
              <Label>{isEn ? 'Quick adjust' : 'দ্রুত সমন্বয়'}</Label>
              <div className="flex flex-wrap gap-2">
                {QUICK_DELTAS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDelta((cur) => cur + d)}
                    className={cn(
                      'rounded-lg border px-3 py-1.5 text-xs font-bold tabular-nums transition-colors',
                      d > 0
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300'
                        : 'border-red-500/30 bg-red-500/10 text-red-700 hover:bg-red-500/20 dark:text-red-300'
                    )}
                  >
                    {d > 0 ? `+${d}` : d}
                  </button>
                ))}
                {delta !== 0 && (
                  <button
                    type="button"
                    onClick={() => setDelta(0)}
                    className="rounded-lg border border-border px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted"
                  >
                    {isEn ? 'Reset' : 'রিসেট'}
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="stock-delta">
                {isEn
                  ? 'Quantity Change (use negative to subtract)'
                  : 'পরিমাণ পরিবর্তন (কমাতে মাইনাস চিহ্ন দিন)'}
              </Label>
              <Input
                id="stock-delta"
                type="number"
                required
                value={delta}
                onChange={(e) => setDelta(Number(e.target.value))}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="stock-reason">{isEn ? 'Reason *' : 'কারণ *'}</Label>
              <Input
                id="stock-reason"
                required
                placeholder={
                  isEn
                    ? 'e.g. New batch bottled / Damaged carton'
                    : 'যেমন: নতুন ব্যাচ বোতলজাত / ক্ষতিগ্রস্ত কার্টন'
                }
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <Button type="button" variant="outline" onClick={() => setTarget(null)}>
                {isEn ? 'Cancel' : 'বাতিল'}
              </Button>
              <Button type="submit" disabled={adjustMut.isPending || delta === 0}>
                {adjustMut.isPending
                  ? isEn
                    ? 'Saving...'
                    : 'সংরক্ষণ হচ্ছে...'
                  : isEn
                  ? 'Apply Adjustment'
                  : 'সমন্বয় প্রয়োগ করুন'}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
