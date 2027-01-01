import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download } from 'lucide-react';
import { adminApi } from '@/lib/api';
import { cn, downloadCsv, formatBdt } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/primitives';

export default function ReportsPage() {
  const [days, setDays] = useState(30);
  const { data } = useQuery({
    queryKey: ['reports', days],
    queryFn: () => adminApi.getReports(days),
  });

  const handleExport = () => {
    if (!data) return;
    downloadCsv(`khandani-sales-${days}d.csv`, data.sales_by_day.map((p) => ({
      date: p.date,
      orders: p.orders,
      sales_bdt: p.sales,
    })));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Reports & Analytics</h1>
          <p className="text-sm text-muted-foreground">
            Sales trends, product breakdown, area split, return rate, and CSV export.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-border p-0.5 text-xs">
            {[7, 30, 90].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={cn(
                  'rounded-md px-3 py-1 font-semibold',
                  days === d ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
                )}
              >
                {d}d
              </button>
            ))}
          </div>
          <Button variant="outline" size="sm" onClick={handleExport} disabled={!data}>
            <Download className="h-3.5 w-3.5" /> Export CSV
          </Button>
        </div>
      </div>

      {data && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Card className="p-5">
              <p className="text-xs text-muted-foreground">Total Revenue (Active)</p>
              <p className="mt-1 text-2xl font-extrabold tabular-nums">{formatBdt(data.total_revenue_bdt)}</p>
            </Card>
            <Card className="p-5">
              <p className="text-xs text-muted-foreground">Total Orders</p>
              <p className="mt-1 text-2xl font-extrabold tabular-nums">{data.total_orders}</p>
            </Card>
            <Card className="p-5">
              <p className="text-xs text-muted-foreground">Return Rate</p>
              <p className="mt-1 text-2xl font-extrabold tabular-nums">{data.return_rate_pct}%</p>
            </Card>
          </div>

          <Card className="p-5">
            <h2 className="mb-4 text-sm font-bold">Sales by Day ({days} days)</h2>
            {data.sales_by_day.length === 0 ? (
              <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-border text-xs text-muted-foreground">
                No completed/active sales recorded in the last {days} days (cancelled &amp; returned excluded).
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.sales_by_day}>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                    <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v: number) => [formatBdt(v), 'Sales']} />
                    <Bar dataKey="sales" fill="#c48f14" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="p-5">
              <h2 className="mb-3 text-sm font-bold">By Product</h2>
              {data.by_product.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                  No product sales breakdown available yet.
                </div>
              ) : (
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="py-2">Product</th>
                      <th className="py-2 text-right">Units</th>
                      <th className="py-2 text-right">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {data.by_product.map((p) => (
                      <tr key={p.name}>
                        <td className="py-2 font-medium">{p.name}</td>
                        <td className="py-2 text-right tabular-nums">{p.units}</td>
                        <td className="py-2 text-right font-bold tabular-nums">{formatBdt(p.revenue_bdt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>

            <Card className="p-5 space-y-5">
              <div>
                <h2 className="mb-3 text-sm font-bold">By Delivery Area</h2>
                {data.by_area.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                    No active orders by area yet.
                  </p>
                ) : (
                  <div className="space-y-2 text-sm">
                    {data.by_area.map((a) => (
                      <div key={a.area} className="flex justify-between rounded-lg bg-muted/50 px-3 py-2">
                        <span>{a.area} ({a.orders} orders)</span>
                        <strong className="tabular-nums">{formatBdt(a.revenue_bdt)}</strong>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <h2 className="mb-3 text-sm font-bold">Courier Success Rate</h2>
                {data.courier_success_rate.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                    No courier consignments tracked yet.
                  </p>
                ) : (
                  <div className="space-y-2 text-sm">
                    {data.courier_success_rate.map((cs) => (
                      <div key={cs.courier} className="flex justify-between rounded-lg bg-muted/50 px-3 py-2">
                        <span>{cs.courier} ({cs.delivered} delivered / {cs.returned} returned)</span>
                        <strong className="tabular-nums">{cs.rate_pct}%</strong>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
