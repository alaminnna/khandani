import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Truck } from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '@/lib/api';
import { formatBdt, formatDateTime } from '@/lib/utils';
import type { CourierProvider } from '@/types/api';
import { Button } from '@/components/ui/button';
import { Badge, Card, StatusBadge } from '@/components/ui/primitives';

export default function CourierPage() {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ['courier-status'],
    queryFn: adminApi.getCourierStatus,
  });

  const defaultMut = useMutation({
    mutationFn: (provider: CourierProvider) => adminApi.setDefaultCourier(provider),
    onSuccess: (res) => {
      toast.success(`Default courier set to ${res.default_courier}`);
      qc.invalidateQueries({ queryKey: ['courier-status'] });
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Courier Integrations</h1>
        <p className="text-sm text-muted-foreground">
          Connection status (keys masked), COD balances, default courier, and recent consignments.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {(data?.couriers || []).map((c) => (
          <Card key={c.provider} className="p-5 space-y-4">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-accent p-2.5 text-primary">
                  <Truck className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-bold">{c.label}</h2>
                  <p className="font-mono text-xs text-muted-foreground">{c.api_key_masked}</p>
                </div>
              </div>
              <Badge variant={c.connected ? 'success' : 'danger'}>
                {c.connected ? 'Connected' : 'Disconnected'}
              </Badge>
            </div>

            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="rounded-lg bg-muted/50 p-3">
                <p className="text-muted-foreground">Balance</p>
                <p className="mt-1 text-base font-bold tabular-nums">{formatBdt(c.balance_bdt)}</p>
              </div>
              <div className="rounded-lg bg-muted/50 p-3">
                <p className="text-muted-foreground">Active</p>
                <p className="mt-1 text-base font-bold tabular-nums">{c.active_consignments}</p>
              </div>
              <div className="rounded-lg bg-muted/50 p-3">
                <p className="text-muted-foreground">Success</p>
                <p className="mt-1 text-base font-bold tabular-nums">{c.success_rate}%</p>
              </div>
            </div>

            <div className="flex justify-end">
              {c.is_default ? (
                <Badge variant="default">Default Courier</Badge>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => defaultMut.mutate(c.provider)}
                >
                  Set as Default
                </Button>
              )}
            </div>
          </Card>
        ))}
      </div>

      <Card className="overflow-hidden">
        <div className="border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-bold">Recent Consignments</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-semibold">Consignment</th>
                <th className="px-4 py-3 font-semibold">Order #</th>
                <th className="px-4 py-3 font-semibold">Courier</th>
                <th className="px-4 py-3 font-semibold">Customer</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">COD</th>
                <th className="px-4 py-3 font-semibold">Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(data?.consignments || []).map((cn) => (
                <tr key={cn.consignment_id} className="hover:bg-muted/30">
                  <td className="px-4 py-3 font-mono text-xs">
                    <p className="font-bold">{cn.consignment_id}</p>
                    <p className="text-muted-foreground">{cn.tracking_code}</p>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{cn.order_number}</td>
                  <td className="px-4 py-3 capitalize text-xs font-semibold">{cn.courier}</td>
                  <td className="px-4 py-3 text-xs">
                    {cn.customer_name}
                    <p className="text-muted-foreground font-mono">{cn.phone}</p>
                  </td>
                  <td className="px-4 py-3"><StatusBadge status={cn.status} /></td>
                  <td className="px-4 py-3 text-right font-bold tabular-nums">{formatBdt(cn.cod_amount)}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{formatDateTime(cn.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
