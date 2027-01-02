import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Loader2,
  Phone,
  Printer,
  Search,
  Send,
  Tag,
  Truck,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '@/lib/api';
import {
  assetUrl,
  cn,
  formatBdt,
  formatDateTime,
  formatRelativeTime,
  isPendingOverHours,
} from '@/lib/utils';
import { useIsEn } from '@/stores/langStore';
import type { AdminOrder, CourierProvider, OrderStatus } from '@/types/api';
import { Button } from '@/components/ui/button';
import {
  Badge,
  Card,
  Input,
  Label,
  Modal,
  StatusBadge,
  Textarea,
} from '@/components/ui/primitives';

const TABS: Array<{ key: string; en: string; bn: string }> = [
  { key: 'all', en: 'All', bn: 'সব' },
  { key: 'pending', en: 'Pending', bn: 'অপেক্ষমাণ' },
  { key: 'confirmed', en: 'Confirmed', bn: 'নিশ্চিত' },
  { key: 'shipped', en: 'Shipped', bn: 'পাঠানো হয়েছে' },
  { key: 'delivered', en: 'Delivered', bn: 'ডেলিভার্ড' },
  { key: 'returned', en: 'Returned', bn: 'রিটার্নড' },
  { key: 'cancelled', en: 'Cancelled', bn: 'বাতিল' },
];

const PAGE_SIZES = [10, 20, 50, 100];

function areaLabel(area: string | undefined, isEn = true): string {
  if (area === 'inside_dhaka') return isEn ? 'Inside Dhaka' : 'ঢাকার ভিতরে';
  if (area === 'dhaka_suburb') return isEn ? 'Dhaka Suburb' : 'ঢাকা উপশহর';
  if (area === 'outside_dhaka') return isEn ? 'Outside Dhaka' : 'ঢাকার বাইরে';
  return area || '—';
}

export default function OrdersPage() {
  const isEn = useIsEn();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const status = searchParams.get('status') || 'all';
  const courierFilter = searchParams.get('courier') || 'all';
  const dateFrom = searchParams.get('date_from') || '';
  const dateTo = searchParams.get('date_to') || '';
  const sort = searchParams.get('sort') || 'newest';
  const page = Math.max(1, Number(searchParams.get('page')) || 1);
  const perPageRaw = Number(searchParams.get('per_page')) || 20;
  const perPage = PAGE_SIZES.includes(perPageRaw) ? perPageRaw : 20;
  const urlSearch = searchParams.get('search') || '';

  const [searchInput, setSearchInput] = useState(urlSearch);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkCourier, setBulkCourier] = useState<CourierProvider>('steadfast');
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [printMode, setPrintMode] = useState<'invoice' | 'label' | null>(null);
  const [exporting, setExporting] = useState<'filtered' | 'all' | null>(null);

  const updateParams = (patch: Record<string, string | number | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '' || (k === 'status' && v === 'all') || (k === 'courier' && v === 'all') || (k === 'sort' && v === 'newest') || (k === 'page' && Number(v) <= 1) || (k === 'per_page' && Number(v) === 20)) {
        next.delete(k);
      } else {
        next.set(k, String(v));
      }
    }
    setSearchParams(next, { replace: true });
  };

  useEffect(() => {
    setSearchInput(urlSearch);
  }, [urlSearch]);

  useEffect(() => {
    const t = setTimeout(() => {
      if (searchInput.trim() !== urlSearch) {
        updateParams({ search: searchInput.trim() || null, page: 1 });
      }
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  const { data: counts } = useQuery({
    queryKey: ['order-counts'],
    queryFn: adminApi.getOrderCounts,
  });

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ['orders', { status, search: urlSearch, courier: courierFilter, dateFrom, dateTo, sort, page, perPage }],
    queryFn: () =>
      adminApi.getOrders({
        status,
        search: urlSearch || undefined,
        courier: courierFilter,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        sort,
        page,
        per_page: perPage,
      }),
  });

  const orders = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = data?.total_pages ?? 1;
  const showSkeleton = isLoading || isFetching;
  const pendingIds = orders.filter((o) => o.status === 'pending').map((o) => o.id);
  const activeOrder = orders.find((o) => o.id === activeOrderId) || null;

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ['orders'] });
    qc.invalidateQueries({ queryKey: ['order-counts'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const bulkConfirmMut = useMutation({
    mutationFn: () => adminApi.bulkConfirmOrders(selectedIds, bulkCourier),
    onSuccess: (res) => {
      toast.success(
        isEn
          ? `Confirmed ${res.confirmed_count} order(s) with ${bulkCourier}`
          : `${res.confirmed_count}টি অর্ডার ${bulkCourier}-এ নিশ্চিত হয়েছে`
      );
      setSelectedIds([]);
      invalidateAll();
    },
  });

  const handleExport = async (scope: 'filtered' | 'all') => {
    setExporting(scope);
    try {
      await adminApi.exportOrdersCsv({
        scope,
        status: scope === 'filtered' ? status : undefined,
        search: scope === 'filtered' ? urlSearch || undefined : undefined,
        courier: scope === 'filtered' ? courierFilter : undefined,
        date_from: scope === 'filtered' ? dateFrom || undefined : undefined,
        date_to: scope === 'filtered' ? dateTo || undefined : undefined,
        sort,
      });
      toast.success(
        isEn
          ? `Exported ${scope === 'all' ? 'all' : 'filtered'} orders CSV`
          : `${scope === 'all' ? 'সব' : 'ফিল্টার করা'} অর্ডার CSV ডাউনলোড হয়েছে`
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : isEn ? 'Export failed' : 'এক্সপোর্ট ব্যর্থ হয়েছে');
    } finally {
      setExporting(null);
    }
  };

  const toggleSelectAll = () => {
    if (pendingIds.length === 0) return;
    if (selectedIds.length === pendingIds.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(pendingIds);
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const hasFilters =
    status !== 'all' ||
    urlSearch !== '' ||
    courierFilter !== 'all' ||
    dateFrom !== '' ||
    dateTo !== '' ||
    sort !== 'newest';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{isEn ? 'Orders' : 'অর্ডার সমূহ'}</h1>
          <p className="text-sm text-muted-foreground">
            {isEn
              ? 'Server-paginated orders with filters, courier dispatch, CSV export & invoice printing.'
              : 'সার্ভার পেজিনেশন, ফিল্টার, কুরিয়ার কনফার্ম, CSV এক্সপোর্ট ও ইনভয়েস প্রিন্ট।'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => handleExport('filtered')}
            disabled={exporting !== null || total === 0}
          >
            {exporting === 'filtered' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            {isEn ? `Export Filtered (${total})` : `ফিল্টার CSV (${total})`}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => handleExport('all')}
            disabled={exporting !== null}
          >
            {exporting === 'all' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            {isEn ? 'Export All' : 'সব CSV'}
          </Button>
          <Link
            to="/orders/new"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:opacity-90 whitespace-nowrap"
          >
            {isEn ? '+ New Order' : '+ নতুন অর্ডার'}
          </Link>
          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/30 bg-accent px-3 py-2">
              <span className="text-xs font-semibold">
                {isEn ? `${selectedIds.length} selected` : `${selectedIds.length}টি নির্বাচিত`}
              </span>
              <select
                value={bulkCourier}
                onChange={(e) => setBulkCourier(e.target.value as CourierProvider)}
                className="h-8 rounded-md border border-input bg-card px-2 text-xs"
              >
                <option value="steadfast">Steadfast</option>
                <option value="pathao">Pathao</option>
              </select>
              <Button
                size="sm"
                onClick={() => bulkConfirmMut.mutate()}
                disabled={bulkConfirmMut.isPending}
              >
                {bulkConfirmMut.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                {isEn ? 'Bulk Confirm' : 'বাল্ক কনফার্ম'}
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Status Tabs */}
      <div className="flex flex-wrap gap-1.5">
        {TABS.map((t) => {
          const count = counts?.[t.key] ?? 0;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setSelectedIds([]);
                updateParams({ status: t.key, page: 1 });
              }}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors',
                status === t.key
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card hover:bg-muted'
              )}
            >
              {isEn ? t.en : t.bn}
              <span
                className={cn(
                  'rounded-full px-1.5 py-0.5 text-[10px] tabular-nums',
                  status === t.key ? 'bg-white/20' : 'bg-muted text-muted-foreground'
                )}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={
              isEn
                ? 'Order #, name, phone, tracking...'
                : 'অর্ডার #, নাম, ফোন, ট্র্যাকিং...'
            }
            className="pl-9"
          />
        </div>
        <select
          value={courierFilter}
          onChange={(e) => {
            setSelectedIds([]);
            updateParams({ courier: e.target.value, page: 1 });
          }}
          aria-label={isEn ? 'Filter by courier' : 'কুরিয়ার ফিল্টার'}
          className="h-9 rounded-lg border border-input bg-card px-2.5 text-xs font-medium"
        >
          <option value="all">{isEn ? 'All Couriers' : 'সব কুরিয়ার'}</option>
          <option value="steadfast">Steadfast</option>
          <option value="pathao">Pathao</option>
          <option value="none">{isEn ? 'Unassigned' : 'কুরিয়ার নেই'}</option>
        </select>
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => updateParams({ date_from: e.target.value || null, page: 1 })}
          aria-label={isEn ? 'From date' : 'শুরুর তারিখ'}
          className="h-9 rounded-lg border border-input bg-card px-2.5 text-xs"
        />
        <input
          type="date"
          value={dateTo}
          onChange={(e) => updateParams({ date_to: e.target.value || null, page: 1 })}
          aria-label={isEn ? 'To date' : 'শেষ তারিখ'}
          className="h-9 rounded-lg border border-input bg-card px-2.5 text-xs"
        />
        <select
          value={sort}
          onChange={(e) => updateParams({ sort: e.target.value, page: 1 })}
          aria-label={isEn ? 'Sort orders' : 'সাজান'}
          className="h-9 rounded-lg border border-input bg-card px-2.5 text-xs font-medium"
        >
          <option value="newest">{isEn ? 'Newest first' : 'নতুন আগে'}</option>
          <option value="oldest">{isEn ? 'Oldest first' : 'পুরাতন আগে'}</option>
          <option value="total_desc">{isEn ? 'Total: High → Low' : 'মোট: বেশি → কম'}</option>
          <option value="total_asc">{isEn ? 'Total: Low → High' : 'মোট: কম → বেশি'}</option>
        </select>
        {hasFilters && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setSearchInput('');
              setSelectedIds([]);
              setSearchParams({}, { replace: true });
            }}
          >
            <X className="h-3.5 w-3.5" /> {isEn ? 'Clear' : 'রিসেট'}
          </Button>
        )}
        <span className="ml-auto text-xs text-muted-foreground tabular-nums">
          {showSkeleton
            ? isEn
              ? 'Loading...'
              : 'লোড হচ্ছে...'
            : isEn
            ? `${total} matching`
            : `মোট ${total}টি`}
        </span>
      </div>

      {/* Phone Card View (zero horizontal table overflow on mobile) */}
      <div className="space-y-3 md:hidden">
        {showSkeleton ? (
          Array.from({ length: 4 }).map((_, i) => (
            <Card key={`mob-skel-${i}`} className="p-4 space-y-2.5">
              <div className="flex justify-between">
                <div className="adm-shimmer h-4 w-28 rounded" />
                <div className="adm-shimmer h-5 w-16 rounded-full" />
              </div>
              <div className="flex justify-between items-end">
                <div className="space-y-1.5">
                  <div className="adm-shimmer h-4 w-32 rounded" />
                  <div className="adm-shimmer h-3 w-24 rounded" />
                </div>
                <div className="adm-shimmer h-5 w-16 rounded" />
              </div>
            </Card>
          ))
        ) : orders.length === 0 ? (
          <Card className="p-8 text-center text-sm text-muted-foreground">
            {isEn ? 'No matching orders found.' : 'কোনো মিল থাকা অর্ডার পাওয়া যায়নি।'}
          </Card>
        ) : (
          orders.map((o) => (
            <div
              key={`mob-${o.id}`}
              role="link"
              tabIndex={0}
              onClick={() => navigate(`/orders/${o.id}`)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  navigate(`/orders/${o.id}`);
                }
              }}
              className="cursor-pointer rounded-2xl border border-border bg-card p-4 space-y-2.5 active:scale-[0.99] transition-all hover:border-[#D9A441]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <input
                    type="checkbox"
                    disabled={o.status !== 'pending'}
                    checked={selectedIds.includes(o.id)}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() => toggleSelectOne(o.id)}
                    aria-label={isEn ? `Select order ${o.order_number}` : `অর্ডার ${o.order_number} নির্বাচন`}
                  />
                  <Link
                    to={`/orders/${o.id}`}
                    onClick={(e) => e.stopPropagation()}
                    className="font-mono text-xs font-bold hover:underline truncate"
                  >
                    {o.order_number}
                  </Link>
                </div>
                <StatusBadge status={o.status} />
              </div>
              <div className="flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{o.customer_name}</p>
                  <p className="font-mono text-xs text-muted-foreground">{o.phone}</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    {areaLabel(o.area, isEn)} · {formatRelativeTime(o.created_at)}
                  </p>
                </div>
                <p className="text-base font-bold tabular-nums shrink-0">
                  {formatBdt(o.total)}
                </p>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Desktop Table */}
      <Card className="hidden md:block overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-3 w-10">
                  <input
                    type="checkbox"
                    disabled={pendingIds.length === 0}
                    title={
                      pendingIds.length === 0
                        ? isEn
                          ? 'No pending orders on this page'
                          : 'এই পৃষ্ঠায় কোনো অপেক্ষমাণ অর্ডার নেই'
                        : isEn
                        ? 'Select all pending orders'
                        : 'সব অপেক্ষমাণ অর্ডার নির্বাচন'
                    }
                    aria-label={isEn ? 'Select all pending orders' : 'সব অপেক্ষমাণ অর্ডার নির্বাচন'}
                    checked={
                      pendingIds.length > 0 && selectedIds.length === pendingIds.length
                    }
                    onChange={toggleSelectAll}
                  />
                </th>
                <th className="px-4 py-3 font-semibold">{isEn ? 'Order' : 'অর্ডার'}</th>
                <th className="px-4 py-3 font-semibold">{isEn ? 'Customer' : 'গ্রাহক'}</th>
                <th className="px-4 py-3 font-semibold">{isEn ? 'Area' : 'এলাকা'}</th>
                <th className="px-4 py-3 font-semibold">{isEn ? 'Status' : 'অবস্থা'}</th>
                <th className="px-4 py-3 font-semibold">{isEn ? 'Courier / Tracking' : 'কুরিয়ার / ট্র্যাকিং'}</th>
                <th className="px-4 py-3 font-semibold text-right">{isEn ? 'Total' : 'মোট'}</th>
                <th className="px-4 py-3 font-semibold">{isEn ? 'Date' : 'তারিখ'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {showSkeleton ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={`skel-${i}`}>
                    <td className="px-4 py-3"><div className="adm-shimmer h-4 w-4 rounded" /></td>
                    <td className="px-4 py-3"><div className="adm-shimmer h-4 w-24 rounded" /></td>
                    <td className="px-4 py-3 space-y-1.5">
                      <div className="adm-shimmer h-4 w-28 rounded" />
                      <div className="adm-shimmer h-3 w-24 rounded" />
                    </td>
                    <td className="px-4 py-3"><div className="adm-shimmer h-3.5 w-20 rounded" /></td>
                    <td className="px-4 py-3"><div className="adm-shimmer h-5 w-20 rounded-full" /></td>
                    <td className="px-4 py-3"><div className="adm-shimmer h-3.5 w-16 rounded" /></td>
                    <td className="px-4 py-3 text-right"><div className="adm-shimmer ml-auto h-4 w-14 rounded" /></td>
                    <td className="px-4 py-3"><div className="adm-shimmer h-3.5 w-20 rounded" /></td>
                  </tr>
                ))
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">
                    {isEn ? 'No matching orders found.' : 'কোনো মিল থাকা অর্ডার পাওয়া যায়নি।'}
                  </td>
                </tr>
              ) : (
                orders.map((o) => (
                  <tr
                    key={o.id}
                    role="link"
                    tabIndex={0}
                    onClick={() => navigate(`/orders/${o.id}`)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        navigate(`/orders/${o.id}`);
                      }
                    }}
                    className="cursor-pointer hover:bg-muted/40 focus-visible:bg-muted/50 focus-visible:outline-none transition-colors"
                  >
                    <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        disabled={o.status !== 'pending'}
                        title={
                          o.status !== 'pending'
                            ? 'Only pending orders can be selected for bulk confirm'
                            : `Select order ${o.order_number}`
                        }
                        checked={selectedIds.includes(o.id)}
                        onChange={() => toggleSelectOne(o.id)}
                        aria-label={`Select order ${o.order_number}`}
                        className="disabled:opacity-40 disabled:cursor-not-allowed"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        to={`/orders/${o.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="font-mono text-xs font-bold hover:underline"
                      >
                        {o.order_number}
                      </Link>
                      {o.is_mock && (
                        <span className="block text-[10px] text-muted-foreground">Mock</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium flex items-center gap-1.5">
                        {o.customer_name}
                        {o.is_blacklisted && (
                          <Badge variant="danger">Blacklisted</Badge>
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground font-mono">{o.phone}</p>
                    </td>
                    <td className="px-4 py-3 text-xs whitespace-nowrap">
                      {areaLabel(o.area)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1">
                        <StatusBadge status={o.status} />
                        {o.status === 'pending' && isPendingOverHours(o.created_at, 2) && (
                          <Badge variant="warning" className="gap-0.5 text-[10px]">
                            <Clock className="h-2.5 w-2.5" /> 2h+
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {o.courier ? (
                        <div>
                          <span className="font-semibold capitalize">{o.courier}</span>
                          {o.tracking_code && (
                            <p className="font-mono text-[11px] text-muted-foreground">
                              {o.tracking_code}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-bold tabular-nums">
                      {formatBdt(o.total)}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap" title={formatDateTime(o.created_at)}>
                      {formatRelativeTime(o.created_at)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Server Pagination */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-xs">
        <div className="flex items-center gap-2 text-muted-foreground">
          <span>{isEn ? 'Rows per page:' : 'প্রতি পৃষ্ঠায়:'}</span>
          <select
            value={perPage}
            onChange={(e) => {
              setSelectedIds([]);
              updateParams({ per_page: Number(e.target.value), page: 1 });
            }}
            aria-label={isEn ? 'Rows per page' : 'প্রতি পৃষ্ঠায় সারি'}
            className="h-8 rounded-md border border-input bg-background px-2 text-xs font-semibold text-foreground"
          >
            {PAGE_SIZES.map((sz) => (
              <option key={sz} value={sz}>
                {sz}
              </option>
            ))}
          </select>
          <span className="tabular-nums">
            {total === 0
              ? isEn
                ? '0 of 0'
                : '০ / ০'
              : isEn
              ? `${(page - 1) * perPage + 1}–${Math.min(page * perPage, total)} of ${total}`
              : `${(page - 1) * perPage + 1}–${Math.min(page * perPage, total)} / মোট ${total}`}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1 || showSkeleton}
            onClick={() => {
              setSelectedIds([]);
              updateParams({ page: page - 1 });
            }}
          >
            <ChevronLeft className="h-3.5 w-3.5" /> {isEn ? 'Prev' : 'আগে'}
          </Button>
          <span className="px-2 font-semibold tabular-nums">
            {isEn ? `Page ${page} / ${totalPages}` : `পৃষ্ঠা ${page} / ${totalPages}`}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= totalPages || showSkeleton}
            onClick={() => {
              setSelectedIds([]);
              updateParams({ page: page + 1 });
            }}
          >
            {isEn ? 'Next' : 'পরে'} <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Order Detail Drawer */}
      {activeOrder && (
        <OrderDetailDrawer
          order={activeOrder}
          onClose={() => setActiveOrderId(null)}
          onChanged={invalidateAll}
          onPrint={(mode) => setPrintMode(mode)}
        />
      )}

      {/* Print Preview Modal */}
      {activeOrder && printMode && (
        <Modal
          open
          wide
          onClose={() => setPrintMode(null)}
          title={printMode === 'invoice' ? 'Printable Invoice' : 'Shipping Label'}
        >
          <div className="space-y-4">
            <div className="rounded-xl border border-border bg-white p-6 text-black">
              {printMode === 'invoice' ? (
                <div className="space-y-4 text-sm">
                  <div className="flex justify-between border-b pb-3">
                    <div>
                      <h3 className="text-xl font-bold">Khandani Food</h3>
                      <p className="text-xs text-gray-600">Dhaka, Bangladesh · +880 18 9631 5082 · info@khandanifood.bd</p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono font-bold">{activeOrder.order_number}</p>
                      <p className="text-xs text-gray-600">{formatDateTime(activeOrder.created_at)}</p>
                    </div>
                  </div>
                  <div>
                    <p className="font-semibold">{activeOrder.customer_name}</p>
                    <p>{activeOrder.phone}</p>
                    <p className="text-gray-700">{activeOrder.address}</p>
                  </div>
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b text-left">
                        <th className="py-1.5">Item</th>
                        <th className="py-1.5">Size</th>
                        <th className="py-1.5 text-center">Qty</th>
                        <th className="py-1.5 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeOrder.items.map((i) => (
                        <tr key={i.id} className="border-b">
                          <td className="py-1.5">{i.product_name}</td>
                          <td className="py-1.5">{i.size}</td>
                          <td className="py-1.5 text-center">{i.qty}</td>
                          <td className="py-1.5 text-right">{formatBdt(i.line_total_bdt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="ml-auto max-w-xs space-y-1 text-right">
                    <p>Subtotal: {formatBdt(activeOrder.subtotal)}</p>
                    <p>Delivery: {formatBdt(activeOrder.delivery_charge)}</p>
                    <p className="text-base font-bold">COD Total: {formatBdt(activeOrder.total)}</p>
                  </div>
                </div>
              ) : (
                <div className="mx-auto max-w-sm border-2 border-dashed border-black p-5 text-sm space-y-2">
                  <div className="flex justify-between border-b border-black pb-2">
                    <strong>KHANDANI FOODS</strong>
                    <span className="font-mono">{activeOrder.order_number}</span>
                  </div>
                  <p className="text-xs uppercase font-bold">Ship To:</p>
                  <p className="text-base font-bold">{activeOrder.customer_name}</p>
                  <p className="font-mono font-semibold">{activeOrder.phone}</p>
                  <p>{activeOrder.address}</p>
                  <div className="border-t border-black pt-2 flex justify-between font-bold">
                    <span>COD: {formatBdt(activeOrder.total)}</span>
                    <span className="uppercase">{activeOrder.courier || 'TBD'}</span>
                  </div>
                  {activeOrder.tracking_code && (
                    <p className="font-mono text-center text-xs bg-gray-100 py-1">
                      {activeOrder.tracking_code}
                    </p>
                  )}
                </div>
              )}
            </div>
            <div className="no-print flex justify-end gap-2">
              <Button variant="outline" onClick={() => setPrintMode(null)}>
                Close
              </Button>
              <Button onClick={() => window.print()}>
                <Printer className="h-4 w-4" /> Print
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function OrderDetailDrawer({
  order,
  onClose,
  onChanged,
  onPrint,
}: {
  order: AdminOrder;
  onClose: () => void;
  onChanged: () => void;
  onPrint: (mode: 'invoice' | 'label') => void;
}) {
  const [courier, setCourier] = useState<CourierProvider>(order.courier || 'steadfast');
  const [address, setAddress] = useState(order.address);
  const [noteText, setNoteText] = useState('');
  const [overrideStatus, setOverrideStatus] = useState<OrderStatus>(order.status);

  useEffect(() => {
    setAddress(order.address);
    setOverrideStatus(order.status);
    setCourier(order.courier || 'steadfast');
  }, [order.id, order.address, order.status, order.courier]);

  const { data: productsList } = useQuery({
    queryKey: ['orders-products-thumbs'],
    queryFn: adminApi.getProducts,
    staleTime: 60_000,
  });

  const getItemImage = (sku?: string, productName?: string): string => {
    for (const p of productsList ?? []) {
      const matchedVar = p.variants.find((v) => sku && v.sku === sku);
      if (matchedVar?.image) return matchedVar.image;
      if (matchedVar && p.images[0]) return p.images[0];
    }
    for (const p of productsList ?? []) {
      if (productName && p.name.toLowerCase() === productName.toLowerCase()) {
        return p.variants[0]?.image || p.images[0] || '';
      }
    }
    return '';
  };

  const confirmMut = useMutation({
    mutationFn: () => adminApi.confirmOrder(order.id, courier),
    onSuccess: (res) => {
      toast.success(`Booked! Tracking: ${res.tracking_code}`);
      onChanged();
    },
  });

  const cancelMut = useMutation({
    mutationFn: () => adminApi.cancelOrder(order.id),
    onSuccess: () => {
      toast.success('Order cancelled');
      onChanged();
    },
  });

  const saveEditMut = useMutation({
    mutationFn: () => adminApi.updateOrder(order.id, { address }),
    onSuccess: () => {
      toast.success('Address updated');
      onChanged();
    },
  });

  const statusMut = useMutation({
    mutationFn: () => adminApi.setOrderStatus(order.id, overrideStatus),
    onSuccess: () => {
      toast.success(`Status set to ${overrideStatus}`);
      onChanged();
    },
  });

  const addNoteMut = useMutation({
    mutationFn: () => adminApi.addOrderNote(order.id, noteText.trim()),
    onSuccess: () => {
      setNoteText('');
      toast.success('Note added');
      onChanged();
    },
  });

  const blacklistMut = useMutation({
    mutationFn: () => adminApi.toggleBlacklist(order.id),
    onSuccess: (res) => {
      toast.success(res.blacklisted ? 'Phone blacklisted' : 'Removed from blacklist');
      onChanged();
    },
  });

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/45"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-xl flex-col overflow-y-auto border-l border-border bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-card px-5 py-4">
          <div>
            <p className="font-mono text-base font-bold">{order.order_number}</p>
            <div className="mt-1 flex items-center gap-2">
              <StatusBadge status={order.status} />
              <span className="text-xs text-muted-foreground capitalize">
                Payment: {order.payment_status} (COD)
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="rounded-lg p-2 hover:bg-muted"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-6 p-5 text-sm">
          {/* Quick Print & Blacklist */}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => onPrint('invoice')}>
              <Printer className="h-3.5 w-3.5" /> Invoice
            </Button>
            <Button variant="outline" size="sm" onClick={() => onPrint('label')}>
              <Tag className="h-3.5 w-3.5" /> Shipping Label
            </Button>
            <Button
              variant={order.is_blacklisted ? 'destructive' : 'outline'}
              size="sm"
              onClick={() => blacklistMut.mutate()}
            >
              <Ban className="h-3.5 w-3.5" />
              {order.is_blacklisted ? 'Unblacklist' : 'Blacklist Phone'}
            </Button>
          </div>

          {/* Courier Confirm Block */}
          {order.status === 'pending' && (
            <div className="rounded-xl border border-primary/30 bg-accent/50 p-4 space-y-3">
              <p className="text-xs font-bold uppercase tracking-wide flex items-center gap-1.5">
                <Truck className="h-4 w-4 text-primary" />
                Confirm & Book Courier
              </p>
              <div className="flex flex-wrap gap-2">
                <select
                  value={courier}
                  onChange={(e) => setCourier(e.target.value as CourierProvider)}
                  className="h-9 flex-1 rounded-lg border border-input bg-card px-3 text-sm"
                >
                  <option value="steadfast">Steadfast Courier</option>
                  <option value="pathao">Pathao Courier</option>
                </select>
                <Button
                  variant="success"
                  onClick={() => confirmMut.mutate()}
                  disabled={confirmMut.isPending}
                >
                  {confirmMut.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                  Confirm Order
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => cancelMut.mutate()}
                  disabled={cancelMut.isPending}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}

          {order.tracking_code && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs">
              <p className="font-semibold text-emerald-700 dark:text-emerald-300 uppercase">
                {order.courier} Consignment
              </p>
              <p className="mt-1 font-mono text-sm font-bold">
                {order.consignment_id} · {order.tracking_code}
              </p>
            </div>
          )}

          {/* Customer & Edit Address */}
          <div className="space-y-2.5 rounded-xl border border-border p-4">
            <h3 className="text-xs font-bold uppercase text-muted-foreground">Customer</h3>
            <p className="font-semibold">{order.customer_name}</p>
            <p className="font-mono text-xs">{order.phone}</p>
            <div className="space-y-1.5 pt-2">
              <Label htmlFor="edit-addr">Delivery Address</Label>
              <Textarea
                id="edit-addr"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
              {address !== order.address && (
                <Button size="sm" onClick={() => saveEditMut.mutate()}>
                  Save Address
                </Button>
              )}
            </div>
            {order.note && (
              <p className="rounded-lg bg-muted/60 p-2.5 text-xs">
                <strong>Customer note:</strong> {order.note}
              </p>
            )}
          </div>

          {/* Items */}
          <div>
            <h3 className="mb-2 text-xs font-bold uppercase text-muted-foreground">Items</h3>
            <div className="divide-y divide-border rounded-xl border border-border overflow-hidden">
              {order.items.map((item) => {
                const img = getItemImage(item.sku, item.product_name);
                return (
                  <div key={item.id} className="flex items-center justify-between gap-3 p-3 text-xs">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-border bg-muted">
                        {img ? (
                          <img
                            src={assetUrl(img)}
                            alt={item.product_name}
                            width={48}
                            height={48}
                            className="h-full w-full object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-[10px] font-semibold text-muted-foreground">
                            IMG
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-sm truncate">{item.product_name}</p>
                        <p className="text-muted-foreground">
                          {item.size} × {item.qty} · <span className="font-mono">{item.sku}</span>
                        </p>
                      </div>
                    </div>
                    <p className="font-bold tabular-nums text-sm shrink-0">
                      {formatBdt(item.line_total_bdt)}
                    </p>
                  </div>
                );
              })}
              <div className="p-3 space-y-1 text-right text-xs bg-muted/30">
                <p>Subtotal: {formatBdt(order.subtotal)}</p>
                <p>Delivery: {formatBdt(order.delivery_charge)}</p>
                <p className="text-sm font-extrabold">Total: {formatBdt(order.total)}</p>
              </div>
            </div>
          </div>

          {/* Manual Status Override */}
          <div className="flex items-end gap-2 rounded-xl border border-border p-4">
            <div className="flex-1 space-y-1.5">
              <Label>Manual Status Override</Label>
              <select
                value={overrideStatus}
                onChange={(e) => setOverrideStatus(e.target.value as OrderStatus)}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              >
                {(['pending', 'confirmed', 'shipped', 'delivered', 'returned', 'cancelled'] as OrderStatus[]).map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <Button
              variant="outline"
              onClick={() => statusMut.mutate()}
              disabled={statusMut.isPending || overrideStatus === order.status}
            >
              Update
            </Button>
          </div>

          {/* Internal Notes */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase text-muted-foreground">Internal Notes</h3>
            {order.notes.map((n) => (
              <div key={n.id} className="rounded-lg bg-muted/60 p-2.5 text-xs">
                <p>{n.text}</p>
                <p className="mt-1 text-[10px] text-muted-foreground">
                  {n.author} · {formatDateTime(n.created_at)}
                </p>
              </div>
            ))}
            <div className="flex gap-2">
              <Input
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="Add internal note..."
              />
              <Button
                variant="outline"
                size="icon"
                disabled={!noteText.trim() || addNoteMut.isPending}
                onClick={() => addNoteMut.mutate()}
                aria-label="Add note"
              >
                <Send className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* Timeline */}
          <div>
            <h3 className="mb-2 text-xs font-bold uppercase text-muted-foreground">Timeline</h3>
            <ol className="space-y-2.5 border-l-2 border-primary/40 pl-4 text-xs">
              {order.timeline.map((ev, idx) => (
                <li key={idx}>
                  <p className="font-semibold">{ev.label}</p>
                  {ev.note && <p className="text-muted-foreground">{ev.note}</p>}
                  <p className="text-muted-foreground">{formatDateTime(ev.timestamp)}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}
