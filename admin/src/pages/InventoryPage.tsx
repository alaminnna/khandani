import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Boxes,
  History,
  Layers,
  PackageCheck,
  Search,
  SlidersHorizontal,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { adminApi, type InventoryRow } from '@/lib/api';
import { assetUrl, cn, formatBdt, formatDateTime } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, Label, Modal, Skeleton } from '@/components/ui/primitives';

type FilterTab = 'all' | 'healthy' | 'low' | 'archived';

const QUICK_DELTAS = [-10, -5, -1, 10, 25, 50];

function stockHealth(stock: number) {
  if (stock <= 0) return { label: 'Out of stock', variant: 'danger' as const, bar: 'bg-red-500', pct: 0 };
  if (stock <= 20) return { label: 'Critical', variant: 'danger' as const, bar: 'bg-red-500', pct: Math.min(100, (stock / 100) * 100) };
  if (stock <= 50) return { label: 'Low stock', variant: 'warning' as const, bar: 'bg-amber-500', pct: Math.min(100, (stock / 100) * 100) };
  return { label: 'Healthy', variant: 'success' as const, bar: 'bg-emerald-500', pct: Math.min(100, (stock / 100) * 100) };
}

export default function InventoryPage() {
  const qc = useQueryClient();
  const [target, setTarget] = useState<InventoryRow | null>(null);
  const [delta, setDelta] = useState(0);
  const [reason, setReason] = useState('');
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<FilterTab>('all');
  const [lowThreshold, setLowThreshold] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('kf_low_stock_threshold_v1'));
      return saved > 0 ? saved : 50;
    } catch {
      return 50;
    }
  });

  const handleExportCsv = () => {
    const header = ['Product', 'Category', 'Size', 'SKU', 'Stock', 'Price BDT', 'Status'];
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
    toast.success('Inventory CSV exported');
  };

  const { data, isLoading } = useQuery({
    queryKey: ['admin-inventory'],
    queryFn: adminApi.getInventory,
  });

  const adjustMut = useMutation({
    mutationFn: adminApi.adjustStock,
    onSuccess: () => {
      toast.success('Stock updated successfully');
      setTarget(null);
      setDelta(0);
      setReason('');
      qc.invalidateQueries({ queryKey: ['admin-inventory'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const rows = data?.rows ?? [];
  const adjustments = data?.adjustments ?? [];

  const stats = useMemo(() => {
    const activeRows = rows.filter((r) => r.status === 'Active');
    const totalUnits = activeRows.reduce((s, r) => s + r.stock, 0);
    const lowCount = activeRows.filter((r) => r.stock <= lowThreshold).length;
    const stockValue = activeRows.reduce((s, r) => s + r.stock * r.price_bdt, 0);
    return {
      totalVariants: activeRows.length,
      totalUnits,
      lowCount,
      stockValue,
    };
  }, [rows, lowThreshold]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (tab === 'all' && r.status === 'Archived') return false;
      if (tab === 'healthy' && (r.status !== 'Active' || r.stock <= lowThreshold)) return false;
      if (tab === 'low' && (r.status !== 'Active' || r.stock > lowThreshold)) return false;
      if (tab === 'archived' && r.status !== 'Archived') return false;
      if (q) {
        return (
          r.product_name.toLowerCase().includes(q) ||
          r.category.toLowerCase().includes(q) ||
          r.size.toLowerCase().includes(q) ||
          r.sku.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [rows, search, tab, lowThreshold]);

  const imageByVariant = useMemo(() => {
    const map = new Map<string, string>();
    rows.forEach((r) => {
      if (r.image) map.set(r.variant_id, r.image);
    });
    return map;
  }, [rows]);

  const tabs: Array<{ key: FilterTab; label: string; count: number }> = [
    { key: 'all', label: 'Active Variants', count: rows.filter((r) => r.status === 'Active').length },
    { key: 'healthy', label: 'Healthy', count: rows.filter((r) => r.status === 'Active' && r.stock > lowThreshold).length },
    { key: 'low', label: 'Low Stock', count: rows.filter((r) => r.status === 'Active' && r.stock <= lowThreshold).length },
    { key: 'archived', label: 'Archived', count: rows.filter((r) => r.status === 'Archived').length },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Inventory</h1>
          <p className="text-sm text-muted-foreground">
            Track live variant stock, visual thumbnails, low-stock alerts, and adjustment logs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-1.5 text-xs">
            <span className="text-muted-foreground">Low threshold:</span>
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
            Export CSV
          </Button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: 'Total Variants',
            value: stats.totalVariants,
            sub: 'Active & archived SKUs',
            icon: Layers,
            accent: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
          },
          {
            label: 'Units in Stock',
            value: stats.totalUnits.toLocaleString('en-BD'),
            sub: 'Active sellable inventory',
            icon: PackageCheck,
            accent: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
          },
          {
            label: 'Low Stock Alerts',
            value: stats.lowCount,
            sub: 'Variants at or below 50 units',
            icon: AlertTriangle,
            accent: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
          },
          {
            label: 'Stock Value',
            value: formatBdt(stats.stockValue),
            sub: 'Based on current selling price',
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

      {/* Toolbar: Tabs + Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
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

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search product, SKU, size..."
            className="pl-9"
          />
        </div>
      </div>

      {/* Inventory Table with Product Images */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-5 py-3.5 font-semibold">Product</th>
                <th className="px-4 py-3.5 font-semibold">Size / Variant</th>
                <th className="px-4 py-3.5 font-semibold">SKU</th>
                <th className="px-4 py-3.5 font-semibold text-right">Unit Price</th>
                <th className="px-4 py-3.5 font-semibold">Stock Level</th>
                <th className="px-4 py-3.5 font-semibold text-right">Value</th>
                <th className="px-5 py-3.5 font-semibold text-right">Action</th>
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
                    No inventory items match your filter.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const health = stockHealth(row.stock);
                  const rowValue = row.stock * row.price_bdt;
                  return (
                    <tr
                      key={row.variant_id}
                      className="group transition-colors hover:bg-muted/35"
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3.5">
                          <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-border bg-muted shadow-xs">
                            <img
                              src={assetUrl(row.image)}
                              alt={row.product_name}
                              width={56}
                              height={56}
                              loading="lazy"
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="font-semibold text-foreground truncate">
                                {row.product_name}
                              </p>
                              {row.status === 'Archived' && (
                                <Badge variant="muted">Archived</Badge>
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
                            <span className="text-sm font-bold tabular-nums">{row.stock} pcs</span>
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
                          onClick={() => {
                            setTarget(row);
                            setDelta(0);
                            setReason('');
                          }}
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5" />
                          Adjust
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
        <div className="flex items-center gap-2 border-b border-border px-5 py-3.5">
          <History className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-bold">Adjustment History</h2>
          <span className="ml-auto text-xs text-muted-foreground">
            {adjustments.length} record{adjustments.length === 1 ? '' : 's'}
          </span>
        </div>
        <div className="divide-y divide-border">
          {adjustments.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-muted-foreground">
              No stock adjustments logged yet.
            </p>
          ) : (
            adjustments.map((adj) => {
              const isPositive = adj.delta >= 0;
              const img = imageByVariant.get(adj.variant_id);
              return (
                <div
                  key={adj.id}
                  className="flex flex-wrap items-center gap-4 px-5 py-3.5 transition-colors hover:bg-muted/30"
                >
                  <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-border bg-muted">
                    <img
                      src={assetUrl(img)}
                      alt={adj.product_name}
                      width={40}
                      height={40}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">
                      {adj.product_name}{' '}
                      <span className="text-xs font-normal text-muted-foreground">
                        ({adj.size})
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground truncate">{adj.reason}</p>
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
          title="Adjust Variant Stock"
        >
          <form
            className="space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (delta === 0) {
                toast.error('Please enter a non-zero quantity change.');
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
              <img
                src={assetUrl(target.image)}
                alt={target.product_name}
                width={60}
                height={60}
                className="h-14 w-14 rounded-xl border border-border object-cover bg-white"
              />
              <div className="min-w-0 flex-1">
                <p className="font-bold truncate">{target.product_name}</p>
                <p className="text-xs text-muted-foreground">
                  {target.size} · <span className="font-mono">{target.sku}</span>
                </p>
              </div>
              <div className="text-right tabular-nums">
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                  Preview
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
              <Label>Quick adjust</Label>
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
                    Reset
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="stock-delta">Quantity Change (use negative to subtract)</Label>
              <Input
                id="stock-delta"
                type="number"
                required
                value={delta}
                onChange={(e) => setDelta(Number(e.target.value))}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="stock-reason">Reason *</Label>
              <Input
                id="stock-reason"
                required
                placeholder="e.g. New batch bottled / Damaged carton"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <Button type="button" variant="outline" onClick={() => setTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={adjustMut.isPending || delta === 0}>
                Apply Adjustment
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
