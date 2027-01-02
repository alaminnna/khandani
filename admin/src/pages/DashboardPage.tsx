import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Plus,
  ShoppingCart,
  Tag,
  TrendingUp,
  Truck,
} from 'lucide-react';
import { adminApi } from '@/lib/api';
import { assetUrl, cn, formatBdt, formatDate } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { useIsEn } from '@/stores/langStore';
import { useThemeStore } from '@/stores/themeStore';
import { Badge, Card, StatusBadge } from '@/components/ui/primitives';

export default function DashboardPage() {
  const isEn = useIsEn();
  const isDark = useThemeStore((s) => s.theme === 'dark');
  const isOwner = useAuthStore((s) => s.user?.role === 'owner');
  const queryClient = useQueryClient();
  const [range, setRange] = useState<'7d' | '30d'>('7d');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['dashboard'],
    queryFn: adminApi.getDashboard,
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });

  // Hydrate sidebar order-counts directly from the aggregate dashboard packet (0 extra request)
  useEffect(() => {
    const oc = (data as { order_counts?: Record<string, number> } | undefined)?.order_counts;
    if (oc) {
      queryClient.setQueryData(['order-counts'], oc);
    }
  }, [data, queryClient]);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="adm-shimmer h-28 rounded-2xl" />
          ))}
        </div>
        <div className="adm-shimmer h-80 rounded-2xl" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <Card className="mx-auto max-w-md p-10 text-center space-y-3">
        <p className="font-bold text-destructive">
          {isEn ? 'Could not load dashboard' : 'ড্যাশবোর্ড লোড করা যায়নি'}
        </p>
        <button
          type="button"
          onClick={() => refetch()}
          className="rounded-xl border border-border px-4 py-2 text-sm font-semibold hover:bg-muted"
        >
          {isEn ? 'Retry' : 'আবার চেষ্টা করুন'}
        </button>
      </Card>
    );
  }

  const series7 = Array.isArray(data.series_7d) ? data.series_7d : [];
  const series30 = Array.isArray(data.series_30d) ? data.series_30d : [];
  const series = range === '7d' ? series7 : series30;
  const activeCouponsCount =
    (data as { active_coupons_count?: number }).active_coupons_count ?? 0;

  const axisColor = isDark ? '#96A89E' : '#5B625A';
  const gridColor = isDark ? '#1B3A2C' : '#E3DAC8';
  const tooltipBg = isDark ? '#0D2218' : '#FFFFFF';
  const tooltipBorder = isDark ? '#1B3A2C' : '#E3DAC8';
  const chartStroke = isDark ? '#E3B341' : '#0B2E1F';

  const kpis = [
    {
      label: isEn ? "Today's Orders" : 'আজকের অর্ডার',
      value: String(data.today_orders),
      icon: ShoppingCart,
      to: '/orders',
      tone: 'text-sky-600 dark:text-sky-400',
    },
    {
      label: isEn ? "Today's Sales" : 'আজকের বিক্রি',
      value: formatBdt(data.today_sales),
      icon: TrendingUp,
      to: isOwner ? '/reports' : '/orders',
      tone: 'text-emerald-700 dark:text-emerald-400',
    },
    {
      label: isEn ? 'Pending Confirm' : 'পেন্ডিং অর্ডার',
      value: String(data.pending_count),
      icon: Clock,
      to: '/orders?status=pending',
      tone: 'text-[#A36F0D] dark:text-[#E3B341]',
    },
    {
      label: isEn ? 'Delivered' : 'ডেলিভার্ড',
      value: String(data.delivered_count),
      icon: CheckCircle2,
      to: '/orders?status=delivered',
      tone: 'text-primary dark:text-emerald-400',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header Row + Quick Actions */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {isEn ? 'Dashboard' : 'ড্যাশবোর্ড'}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isEn
              ? 'Live store overview, courier balances & pending actions'
              : 'আজকের বিক্রি, পেন্ডিং অর্ডার ও কুরিয়ার ব্যালেন্স'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/orders/new"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90 active:scale-[0.98] transition-all"
          >
            <Plus className="h-3.5 w-3.5 text-[#E3B341]" />
            {isEn ? 'New Order' : 'নতুন অর্ডার'}
          </Link>
          <Link
            to="/orders?status=pending"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-card px-4 text-xs font-semibold hover:bg-muted active:scale-[0.98] transition-all"
          >
            <Clock className="h-3.5 w-3.5" />
            {isEn ? 'Pending Orders' : 'পেন্ডিং অর্ডার'}
          </Link>
          <Link
            to="/products"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-card px-4 text-xs font-semibold hover:bg-muted active:scale-[0.98] transition-all"
          >
            {isEn ? 'Products' : 'পণ্য দেখুন'}
          </Link>
        </div>
      </div>

      {/* KPI Row (2×2 on phone, 4 cols on PC) */}
      <div className="grid gap-3 sm:gap-4 grid-cols-2 lg:grid-cols-4">
        {kpis.map(({ label, value, icon: Icon, to, tone }, idx) => (
          <Link
            key={label}
            to={to}
            className="block group"
            style={{ animationDelay: `${idx * 40}ms` }}
          >
            <Card className="h-full rounded-2xl p-4 sm:p-5 shadow-soft transition-all duration-150 group-hover:-translate-y-0.5 group-hover:border-[#D9A441]">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-muted-foreground">{label}</p>
                <Icon className={cn('h-4 w-4 shrink-0', tone)} />
              </div>
              <p className="mt-2.5 text-2xl sm:text-3xl font-bold tabular-nums leading-none">
                {value}
              </p>
            </Card>
          </Link>
        ))}
      </div>

      {/* Sales Trend Chart + Courier Balances */}
      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="rounded-2xl p-5 lg:col-span-2 shadow-soft">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold">
              {isEn ? 'Sales Trend' : 'বিক্রির ট্রেন্ড'}
            </h2>
            <div className="inline-flex rounded-xl border border-border bg-background p-0.5 text-xs">
              {(['7d', '30d'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRange(r)}
                  className={cn(
                    'rounded-lg px-3 py-1 font-semibold transition-colors',
                    range === r
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {r === '7d' ? (isEn ? '7 Days' : '৭ দিন') : isEn ? '30 Days' : '৩০ দিন'}
                </button>
              ))}
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series}>
                <defs>
                  <linearGradient id="kfSalesGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={chartStroke} stopOpacity={0.28} />
                    <stop offset="95%" stopColor={chartStroke} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: axisColor }} stroke={gridColor} />
                <YAxis tick={{ fontSize: 11, fill: axisColor }} stroke={gridColor} />
                <Tooltip
                  formatter={(v: number) => [formatBdt(v), isEn ? 'Sales' : 'বিক্রি']}
                  contentStyle={{
                    backgroundColor: tooltipBg,
                    borderColor: tooltipBorder,
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="sales"
                  stroke={chartStroke}
                  strokeWidth={2.2}
                  fill="url(#kfSalesGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <div className="space-y-4">
          <Card className="rounded-2xl p-5 space-y-3 shadow-soft">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">
                {isEn ? 'Courier Balances' : 'কুরিয়ার ব্যালেন্স'}
              </h2>
              <Truck className="h-4 w-4 text-[#A36F0D] dark:text-[#E3B341]" />
            </div>
            {data.courier_balances.map((c) => (
              <div
                key={c.provider}
                className="rounded-xl border border-border bg-muted/40 p-3.5"
              >
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold">{c.label}</p>
                  <Badge variant={c.connected ? 'success' : 'danger'}>
                    {c.connected
                      ? isEn ? 'Connected' : 'সংযুক্ত'
                      : isEn ? 'Offline' : 'বন্ধ'}
                  </Badge>
                </div>
                <p className="mt-1.5 text-xl font-bold tabular-nums">
                  {formatBdt(c.balance_bdt)}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {c.active_consignments} active · {c.success_rate}% success
                </p>
              </div>
            ))}
          </Card>

          {isOwner && (
            <Link to="/coupons" className="block group">
              <Card className="rounded-2xl p-4 shadow-soft flex items-center justify-between group-hover:border-[#D9A441] transition-colors">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-[#A36F0D] dark:text-[#E3B341]">
                    <Tag className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground">
                      {isEn ? 'Active Coupons' : 'সক্রিয় কুপন'}
                    </p>
                    <p className="text-lg font-bold tabular-nums leading-tight">
                      {activeCouponsCount}
                    </p>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-[#D9A441]" />
              </Card>
            </Link>
          )}
        </div>
      </div>

      {/* Top Products + Low Stock */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="rounded-2xl p-5 shadow-soft">
          <h2 className="mb-3.5 text-sm font-bold">
            {isEn ? 'Top Products' : 'সেরা বিক্রি হওয়া পণ্য'}
          </h2>
          <div className="space-y-2.5">
            {data.top_products.map((p) => (
              <div
                key={p.product_id}
                className="flex items-center gap-3 rounded-xl border border-border p-3 hover:bg-muted/30 transition-colors"
              >
                <img
                  src={assetUrl(p.image)}
                  alt={p.name}
                  width={44}
                  height={44}
                  className="h-11 w-11 shrink-0 rounded-xl object-cover bg-muted"
                />
                <div className="flex-1 min-w-0">
                  <p className="truncate text-sm font-semibold">{p.name}</p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {p.units_sold} {isEn ? 'units sold' : 'টি বিক্রি'}
                  </p>
                </div>
                <p className="text-sm font-bold tabular-nums shrink-0">
                  {formatBdt(p.revenue_bdt)}
                </p>
              </div>
            ))}
          </div>
        </Card>

        <Card className="rounded-2xl p-5 shadow-soft">
          <div className="mb-3.5 flex items-center justify-between">
            <h2 className="text-sm font-bold">
              {isEn ? 'Low Stock Alerts (≤ 50)' : 'কম স্টক সতর্কতা (≤ ৫০)'}
            </h2>
            <AlertTriangle className="h-4 w-4 text-amber-500" />
          </div>
          <div className="space-y-2.5">
            {data.low_stock.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {isEn ? 'All active variants well stocked.' : 'সব পণ্যের স্টক ঠিক আছে।'}
              </p>
            ) : (
              data.low_stock.map((v) => (
                <Link
                  key={v.variant_id}
                  to="/inventory"
                  className="flex items-center justify-between rounded-xl border border-border p-3 text-sm hover:border-[#D9A441] transition-colors"
                >
                  <div className="min-w-0">
                    <p className="font-semibold truncate">
                      {v.product_name} ({v.size})
                    </p>
                    <p className="font-mono text-[11px] text-muted-foreground">{v.sku}</p>
                  </div>
                  <Badge variant={v.stock <= 20 ? 'danger' : 'warning'} className="shrink-0">
                    {v.stock} {isEn ? 'left' : 'বাকি'}
                  </Badge>
                </Link>
              ))
            )}
          </div>
        </Card>
      </div>

      {/* WhatsApp Operations Status Widget */}
      <WhatsAppDashboardWidget isEn={isEn} />

      {/* Recent Orders — Desktop Table + Mobile Cards */}
      <Card className="rounded-2xl overflow-hidden shadow-soft">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-bold">
            {isEn ? 'Recent Orders' : 'সাম্প্রতিক অর্ডার'}
          </h2>
          <Link to="/orders" className="text-xs font-semibold text-[#A36F0D] dark:text-[#E3B341] hover:underline">
            {isEn ? 'View all' : 'সব দেখুন'}
          </Link>
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-5 py-2.5 font-semibold">{isEn ? 'Order' : 'অর্ডার'}</th>
                <th className="px-5 py-2.5 font-semibold">{isEn ? 'Customer' : 'গ্রাহক'}</th>
                <th className="px-5 py-2.5 font-semibold">{isEn ? 'Status' : 'অবস্থা'}</th>
                <th className="px-5 py-2.5 font-semibold">{isEn ? 'Courier' : 'কুরিয়ার'}</th>
                <th className="px-5 py-2.5 font-semibold text-right">{isEn ? 'Total' : 'মোট'}</th>
                <th className="px-5 py-2.5 font-semibold">{isEn ? 'Date' : 'তারিখ'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.recent_orders.map((o) => (
                <tr key={o.id} className="hover:bg-muted/30 transition-colors">
                  <td className="px-5 py-3 font-mono text-xs font-semibold">{o.order_number}</td>
                  <td className="px-5 py-3">
                    <p className="font-medium">{o.customer_name}</p>
                    <p className="font-mono text-[11px] text-muted-foreground">{o.phone}</p>
                  </td>
                  <td className="px-5 py-3"><StatusBadge status={o.status} /></td>
                  <td className="px-5 py-3 capitalize text-xs">{o.courier || '—'}</td>
                  <td className="px-5 py-3 text-right font-semibold tabular-nums">{formatBdt(o.total)}</td>
                  <td className="px-5 py-3 text-xs text-muted-foreground">{formatDate(o.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Phone Cards */}
        <div className="divide-y divide-border md:hidden">
          {data.recent_orders.map((o) => (
            <Link
              key={o.id}
              to={`/orders?search=${encodeURIComponent(o.order_number)}`}
              className="flex items-center justify-between gap-3 p-4 hover:bg-muted/30"
            >
              <div className="min-w-0">
                <p className="font-mono text-xs font-bold">{o.order_number}</p>
                <p className="text-sm font-semibold truncate">{o.customer_name}</p>
                <p className="font-mono text-[11px] text-muted-foreground">{o.phone}</p>
              </div>
              <div className="text-right shrink-0 space-y-1">
                <StatusBadge status={o.status} />
                <p className="text-sm font-bold tabular-nums">{formatBdt(o.total)}</p>
              </div>
            </Link>
          ))}
        </div>
      </Card>
    </div>
  );
}

function WhatsAppDashboardWidget({ isEn }: { isEn: boolean }) {
  const { data } = useQuery({
    queryKey: ['wa-summary'],
    queryFn: adminApi.getWaSummary,
    staleTime: 60_000,
  });

  if (!data) return null;

  return (
    <Card className="rounded-2xl p-5 shadow-soft flex flex-wrap items-center justify-between gap-4">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-bold">
            {isEn ? 'WhatsApp Operations' : 'হোয়াটসঅ্যাপ অপারেশনস'}
          </h2>
          <Badge variant={data.status === 'connected' ? 'success' : 'warning'}>
            {data.status === 'connected'
              ? isEn
                ? 'Connected'
                : 'সংযুক্ত'
              : isEn
              ? 'Disconnected'
              : 'বিচ্ছিন্ন'}
          </Badge>
          <Badge
            variant={
              data.risk_level === 'green'
                ? 'success'
                : data.risk_level === 'yellow'
                ? 'warning'
                : 'danger'
            }
          >
            {isEn ? `Risk: ${data.risk_level.toUpperCase()}` : `ঝুঁকি: ${data.risk_level}`}
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground font-mono">
          {data.phone_number || (data.engine_configured ? (isEn ? 'Not paired' : 'পেয়ার করা হয়নি') : (isEn ? 'Engine not configured (WA_ENGINE_URL)' : 'ইঞ্জিন সেট করা হয়নি'))}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-4 text-center text-xs tabular-nums">
        <div>
          <p className="font-bold text-base">{data.queued}</p>
          <p className="text-muted-foreground">{isEn ? 'Queued' : 'কিউ'}</p>
        </div>
        <div>
          <p className="font-bold text-base text-red-600">{data.failed_24h}</p>
          <p className="text-muted-foreground">{isEn ? 'Failed' : 'ব্যর্থ'}</p>
        </div>
        <div>
          <p className="font-bold text-base text-emerald-600">{data.unread}</p>
          <p className="text-muted-foreground">{isEn ? 'Unread' : 'অপঠিত'}</p>
        </div>
        <Link
          to="/whatsapp"
          className="inline-flex h-9 items-center rounded-lg border border-border bg-background px-3 font-semibold hover:bg-muted"
        >
          {isEn ? 'Manage →' : 'ম্যানেজ →'}
        </Link>
      </div>
    </Card>
  );
}
