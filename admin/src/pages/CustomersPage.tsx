import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Loader2,
  MessageCircle,
  Phone,
  Plus,
  Search,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '@/lib/api';
import { formatBdt, formatDate } from '@/lib/utils';
import { useIsEn } from '@/stores/langStore';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, Skeleton } from '@/components/ui/primitives';

const PAGE_SIZES = [10, 20, 50, 100];

function areaLabel(area: string | undefined, isEn: boolean): string {
  if (area === 'inside_dhaka') return isEn ? 'Inside Dhaka' : 'ঢাকার ভিতরে';
  if (area === 'dhaka_suburb') return isEn ? 'Dhaka Suburb' : 'ঢাকা উপশহর';
  return isEn ? 'Outside Dhaka' : 'ঢাকার বাইরে';
}

export default function CustomersPage() {
  const isEn = useIsEn();
  const [searchParams, setSearchParams] = useSearchParams();

  const filter = searchParams.get('filter') || 'all';
  const area = searchParams.get('area') || 'all';
  const dateFrom = searchParams.get('date_from') || '';
  const dateTo = searchParams.get('date_to') || '';
  const sort = searchParams.get('sort') || 'last_order_desc';
  const page = Math.max(1, Number(searchParams.get('page')) || 1);
  const perPageRaw = Number(searchParams.get('per_page')) || 20;
  const perPage = PAGE_SIZES.includes(perPageRaw) ? perPageRaw : 20;
  const urlSearch = searchParams.get('search') || '';

  const [searchInput, setSearchInput] = useState(urlSearch);
  const [exporting, setExporting] = useState<'filtered' | 'all' | null>(null);

  const updateParams = (patch: Record<string, string | number | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(patch)) {
      if (
        v === null ||
        v === '' ||
        (k === 'filter' && v === 'all') ||
        (k === 'area' && v === 'all') ||
        (k === 'sort' && v === 'last_order_desc') ||
        (k === 'page' && Number(v) <= 1) ||
        (k === 'per_page' && Number(v) === 20)
      ) {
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

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ['admin-customers', { filter, area, urlSearch, dateFrom, dateTo, sort, page, perPage }],
    queryFn: () =>
      adminApi.getCustomers({
        filter,
        area,
        search: urlSearch || undefined,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        sort,
        page,
        per_page: perPage,
      }),
  });

  const customers = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = data?.total_pages ?? 1;
  const showSkeleton = isLoading || isFetching;

  const hasFilters =
    filter !== 'all' ||
    area !== 'all' ||
    urlSearch !== '' ||
    dateFrom !== '' ||
    dateTo !== '' ||
    sort !== 'last_order_desc';

  const handleExport = async (scope: 'filtered' | 'all') => {
    setExporting(scope);
    try {
      await adminApi.exportCustomersCsv({
        scope,
        filter: scope === 'filtered' ? filter : undefined,
        area: scope === 'filtered' ? area : undefined,
        search: scope === 'filtered' ? urlSearch || undefined : undefined,
        date_from: scope === 'filtered' ? dateFrom || undefined : undefined,
        date_to: scope === 'filtered' ? dateTo || undefined : undefined,
        sort,
      });
      toast.success(
        isEn
          ? `Exported ${scope === 'all' ? 'all' : 'filtered'} customers CSV`
          : `${scope === 'all' ? 'সব' : 'ফিল্টার করা'} গ্রাহক CSV ডাউনলোড হয়েছে`
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : isEn ? 'Export failed' : 'এক্সপোর্ট ব্যর্থ হয়েছে');
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{isEn ? 'Customers' : 'গ্রাহক তালিকা'}</h1>
          <p className="text-sm text-muted-foreground">
            {isEn
              ? 'Delivered Spent counts completed deliveries only. Active Orders exclude cancelled/returned.'
              : 'ডেলিভার্ড খরচ শুধুমাত্র সফল ডেলিভারি হিসাব করে। সক্রিয় অর্ডার বাতিল/রিটার্ন বাদে।'}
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
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" /> {isEn ? 'New Order' : 'নতুন অর্ডার'}
          </Link>
        </div>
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
              isEn ? 'Search name, phone, email, tag...' : 'নাম, ফোন, ইমেইল, ট্যাগ খুঁজুন...'
            }
            className="pl-9"
          />
        </div>
        <select
          value={filter}
          onChange={(e) => updateParams({ filter: e.target.value, page: 1 })}
          aria-label={isEn ? 'Filter customers' : 'গ্রাহক ফিল্টার'}
          className="h-9 rounded-lg border border-input bg-card px-2.5 text-xs font-medium"
        >
          <option value="all">{isEn ? 'All Active' : 'সব সক্রিয়'}</option>
          <option value="returning">{isEn ? 'Repeat (2+ orders)' : 'রিপিট (২+ অর্ডার)'}</option>
          <option value="has_returns">{isEn ? 'Has Returns' : 'রিটার্ন আছে'}</option>
          <option value="has_cancelled">{isEn ? 'Has Cancelled' : 'বাতিল আছে'}</option>
          <option value="blacklisted">{isEn ? 'Blacklisted' : 'ব্ল্যাকলিস্টেড'}</option>
          <option value="deleted">{isEn ? 'Deleted (Restore)' : 'মুছে ফেলা (পুনরুদ্ধার)'}</option>
        </select>
        <select
          value={area}
          onChange={(e) => updateParams({ area: e.target.value, page: 1 })}
          aria-label={isEn ? 'Filter by area' : 'এলাকা ফিল্টার'}
          className="h-9 rounded-lg border border-input bg-card px-2.5 text-xs font-medium"
        >
          <option value="all">{isEn ? 'All Areas' : 'সব এলাকা'}</option>
          <option value="inside_dhaka">{isEn ? 'Inside Dhaka' : 'ঢাকার ভিতরে'}</option>
          <option value="dhaka_suburb">{isEn ? 'Dhaka Suburb' : 'ঢাকা উপশহর'}</option>
          <option value="outside_dhaka">{isEn ? 'Outside Dhaka' : 'ঢাকার বাইরে'}</option>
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
          aria-label={isEn ? 'Sort customers' : 'সাজান'}
          className="h-9 rounded-lg border border-input bg-card px-2.5 text-xs font-medium"
        >
          <option value="last_order_desc">{isEn ? 'Last Order: Newest' : 'শেষ অর্ডার: নতুন'}</option>
          <option value="last_order_asc">{isEn ? 'Last Order: Oldest' : 'শেষ অর্ডার: পুরাতন'}</option>
          <option value="spent_desc">{isEn ? 'Delivered Spent: High' : 'ডেলিভার্ড খরচ: বেশি'}</option>
          <option value="spent_asc">{isEn ? 'Delivered Spent: Low' : 'ডেলিভার্ড খরচ: কম'}</option>
          <option value="orders_desc">{isEn ? 'Most Orders' : 'বেশি অর্ডার'}</option>
          <option value="returns_desc">{isEn ? 'Most Returns' : 'বেশি রিটার্ন'}</option>
          <option value="name_asc">{isEn ? 'Name: A–Z' : 'নাম: A–Z'}</option>
        </select>
        {hasFilters && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setSearchInput('');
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
            : `মোট ${total} জন`}
        </span>
      </div>

      {showSkeleton ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-20 rounded-xl" />
          ))}
        </div>
      ) : customers.length === 0 ? (
        <Card className="p-10 text-center space-y-2 text-sm text-muted-foreground">
          <Users className="mx-auto h-7 w-7 opacity-40" />
          <p className="font-medium text-foreground">
            {urlSearch
              ? isEn
                ? `No customers matching "${urlSearch}"`
                : `"${urlSearch}" অনুযায়ী কোনো গ্রাহক পাওয়া যায়নি`
              : isEn
              ? 'No customers found'
              : 'কোনো গ্রাহক পাওয়া যায়নি'}
          </p>
          <p className="text-xs">
            {isEn
              ? 'Customers appear automatically once orders are placed.'
              : 'অর্ডার প্লেস হলে গ্রাহক তালিকা স্বয়ংক্রিয়ভাবে আপডেট হবে।'}
          </p>
        </Card>
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="space-y-3 md:hidden">
            {customers.map((c) => {
              const cleanPhone = (c.phone || '').replace(/[^\d]/g, '');
              const waPhone = cleanPhone.startsWith('88') ? cleanPhone : `88${cleanPhone}`;
              const activeOrders = c.active_order_count ?? c.order_count ?? 0;
              const returned = c.returned_count ?? c.return_count ?? 0;
              const cancelled = c.cancelled_count ?? 0;
              const deliveredSpent = c.delivered_spent_bdt ?? c.total_spent_bdt ?? 0;

              return (
                <Card key={c.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        to={`/customers/${encodeURIComponent(c.id)}`}
                        className="font-semibold hover:underline flex flex-wrap items-center gap-1.5"
                      >
                        <span className="truncate">{c.name}</span>
                        {c.blacklisted && (
                          <Badge variant="danger">{isEn ? 'Blacklisted' : 'ব্ল্যাকলিস্ট'}</Badge>
                        )}
                        {c.deleted_at && (
                          <Badge variant="muted">{isEn ? 'Deleted' : 'মুছে ফেলা'}</Badge>
                        )}
                      </Link>
                      <p className="font-mono text-xs text-muted-foreground">{c.phone}</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        {areaLabel(c.area, isEn)} ·{' '}
                        {c.last_order_at ? formatDate(c.last_order_at) : isEn ? 'No orders' : 'অর্ডার নেই'}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-bold tabular-nums">{formatBdt(deliveredSpent)}</p>
                      <p className="text-[10px] text-muted-foreground">
                        {isEn ? 'Delivered Spent' : 'ডেলিভার্ড খরচ'}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    <Badge variant="default">
                      {isEn ? `Active: ${activeOrders}` : `সক্রিয়: ${activeOrders}`}
                    </Badge>
                    {returned > 0 && (
                      <Badge variant="warning">
                        {isEn ? `Returned: ${returned}` : `রিটার্ন: ${returned}`}
                      </Badge>
                    )}
                    {cancelled > 0 && (
                      <Badge variant="muted">
                        {isEn ? `Cancelled: ${cancelled}` : `বাতিল: ${cancelled}`}
                      </Badge>
                    )}
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    <Link
                      to={`/customers/${encodeURIComponent(c.id)}`}
                      className="inline-flex h-10 items-center justify-center gap-1 rounded-lg border border-border bg-background text-xs font-semibold hover:bg-muted"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> {isEn ? 'View' : 'দেখুন'}
                    </Link>
                    <a
                      href={`tel:${cleanPhone}`}
                      className="inline-flex h-10 items-center justify-center gap-1 rounded-lg border border-border bg-background text-xs font-semibold hover:bg-muted"
                    >
                      <Phone className="h-3.5 w-3.5" /> {isEn ? 'Call' : 'কল'}
                    </a>
                    <a
                      href={`https://wa.me/${waPhone}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-10 items-center justify-center gap-1 rounded-lg border border-border bg-background text-xs font-semibold hover:bg-muted"
                    >
                      <MessageCircle className="h-3.5 w-3.5" /> WA
                    </a>
                    <Link
                      to={`/orders/new?customer_id=${encodeURIComponent(c.id)}`}
                      className="inline-flex h-10 items-center justify-center gap-1 rounded-lg bg-primary text-xs font-semibold text-primary-foreground hover:opacity-90"
                    >
                      <Plus className="h-3.5 w-3.5" /> {isEn ? 'Order' : 'অর্ডার'}
                    </Link>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Desktop Table */}
          <Card className="hidden md:block overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-semibold">{isEn ? 'Customer' : 'গ্রাহক'}</th>
                    <th className="px-4 py-3 font-semibold">{isEn ? 'Phone' : 'ফোন'}</th>
                    <th className="px-4 py-3 font-semibold">{isEn ? 'Area' : 'এলাকা'}</th>
                    <th className="px-4 py-3 font-semibold text-right">
                      {isEn ? 'Active Orders' : 'সক্রিয় অর্ডার'}
                    </th>
                    <th className="px-4 py-3 font-semibold text-right">
                      {isEn ? 'Returns' : 'রিটার্ন'}
                    </th>
                    <th className="px-4 py-3 font-semibold text-right">
                      {isEn ? 'Cancelled' : 'বাতিল'}
                    </th>
                    <th className="px-4 py-3 font-semibold text-right">
                      {isEn ? 'Delivered Spent' : 'ডেলিভার্ড খরচ'}
                    </th>
                    <th className="px-4 py-3 font-semibold">
                      {isEn ? 'Last Order' : 'শেষ অর্ডার'}
                    </th>
                    <th className="px-4 py-3 font-semibold text-right">
                      {isEn ? 'Actions' : 'অ্যাকশন'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {customers.map((c) => {
                    const cleanPhone = (c.phone || '').replace(/[^\d]/g, '');
                    const waPhone = cleanPhone.startsWith('88') ? cleanPhone : `88${cleanPhone}`;
                    const activeOrders = c.active_order_count ?? c.order_count ?? 0;
                    const returned = c.returned_count ?? c.return_count ?? 0;
                    const cancelled = c.cancelled_count ?? 0;
                    const deliveredSpent = c.delivered_spent_bdt ?? c.total_spent_bdt ?? 0;

                    return (
                      <tr key={c.id} className="hover:bg-muted/30">
                        <td className="px-4 py-3 font-medium">
                          <Link
                            to={`/customers/${encodeURIComponent(c.id)}`}
                            className="hover:underline flex flex-wrap items-center gap-1.5"
                          >
                            <span>{c.name}</span>
                            {c.blacklisted && (
                              <Badge variant="danger">{isEn ? 'Blacklisted' : 'ব্ল্যাকলিস্ট'}</Badge>
                            )}
                            {c.deleted_at && (
                              <Badge variant="muted">{isEn ? 'Deleted' : 'মুছে ফেলা'}</Badge>
                            )}
                          </Link>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs">{c.phone}</td>
                        <td className="px-4 py-3 text-xs whitespace-nowrap">
                          {areaLabel(c.area, isEn)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">{activeOrders}</td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {returned > 0 ? <Badge variant="warning">{returned}</Badge> : '0'}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                          {cancelled}
                        </td>
                        <td className="px-4 py-3 text-right font-bold tabular-nums">
                          {formatBdt(deliveredSpent)}
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                          {c.last_order_at ? formatDate(c.last_order_at) : '—'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <a
                              href={`tel:${cleanPhone}`}
                              aria-label={`Call ${c.name}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-background hover:bg-muted"
                            >
                              <Phone className="h-3.5 w-3.5" />
                            </a>
                            <a
                              href={`https://wa.me/${waPhone}`}
                              target="_blank"
                              rel="noreferrer"
                              aria-label={`WhatsApp ${c.name}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-background hover:bg-muted"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                            </a>
                            <Link
                              to={`/orders/new?customer_id=${encodeURIComponent(c.id)}`}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold hover:bg-muted whitespace-nowrap"
                            >
                              <Plus className="h-3 w-3" /> {isEn ? 'Order' : 'অর্ডার'}
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      {/* Server Pagination */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-xs">
        <div className="flex items-center gap-2 text-muted-foreground">
          <span>{isEn ? 'Rows per page:' : 'প্রতি পৃষ্ঠায়:'}</span>
          <select
            value={perPage}
            onChange={(e) => updateParams({ per_page: Number(e.target.value), page: 1 })}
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
            onClick={() => updateParams({ page: page - 1 })}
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
            onClick={() => updateParams({ page: page + 1 })}
          >
            {isEn ? 'Next' : 'পরে'} <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
