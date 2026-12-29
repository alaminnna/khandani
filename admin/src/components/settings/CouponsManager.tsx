import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '@/lib/api';
import { formatBdt } from '@/lib/utils';
import type { Coupon } from '@/types/api';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, Label, Modal } from '@/components/ui/primitives';

export function CouponsManager() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Partial<Coupon> | null>(null);
  const { data: coupons = [] } = useQuery({ queryKey: ['admin-coupons'], queryFn: adminApi.getCoupons });

  const saveMut = useMutation({
    mutationFn: (c: Partial<Coupon>) =>
      c.id ? adminApi.updateCoupon(c.id, c) : adminApi.createCoupon(c),
    onSuccess: () => {
      toast.success('Coupon saved');
      setEditing(null);
      qc.invalidateQueries({ queryKey: ['admin-coupons'] });
    },
  });

  const delMut = useMutation({
    mutationFn: adminApi.deleteCoupon,
    onSuccess: () => {
      toast.success('Coupon deleted');
      qc.invalidateQueries({ queryKey: ['admin-coupons'] });
    },
  });

  return (
    <Card className="p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-bold">Coupon Codes</h3>
          <p className="text-xs text-muted-foreground">Validated server-side via POST /coupons/validate at checkout.</p>
        </div>
        <Button
          type="button"
          size="sm"
          onClick={() =>
            setEditing({ code: '', type: 'flat', value: 100, min_order_bdt: 1000, expiry_date: '2027-06-30', usage_limit: 200, active: true })
          }
        >
          <Plus className="h-3.5 w-3.5" /> Add Coupon
        </Button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="text-left text-muted-foreground border-b border-border">
            <tr>
              <th className="py-2 pr-3 font-semibold">Code</th>
              <th className="py-2 pr-3 font-semibold">Discount</th>
              <th className="py-2 pr-3 font-semibold">Min Order</th>
              <th className="py-2 pr-3 font-semibold">Usage</th>
              <th className="py-2 pr-3 font-semibold">Expiry</th>
              <th className="py-2 pr-3 font-semibold">Status</th>
              <th className="py-2 text-right font-semibold">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {coupons.map((c) => (
              <tr key={c.id}>
                <td className="py-2.5 pr-3 font-mono font-bold">{c.code}</td>
                <td className="py-2.5 pr-3">{c.type === 'percent' ? `${c.value}%` : formatBdt(c.value)}</td>
                <td className="py-2.5 pr-3 tabular-nums">{formatBdt(c.min_order_bdt)}</td>
                <td className="py-2.5 pr-3 tabular-nums">{c.used_count}/{c.usage_limit}</td>
                <td className="py-2.5 pr-3">{c.expiry_date}</td>
                <td className="py-2.5 pr-3">
                  <button type="button" onClick={() => saveMut.mutate({ id: c.id, active: !c.active })}>
                    <Badge variant={c.active ? 'success' : 'muted'}>{c.active ? 'Active' : 'Off'}</Badge>
                  </button>
                </td>
                <td className="py-2.5 text-right">
                  <Button type="button" variant="ghost" size="icon" className="h-7 w-7" onClick={() => delMut.mutate(c.id)}>
                    <Trash2 className="h-3.5 w-3.5 text-red-500" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <Modal open onClose={() => setEditing(null)} title={editing.id ? 'Edit Coupon' : 'New Coupon'}>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Code *</Label>
                <Input value={editing.code || ''} onChange={(e) => setEditing({ ...editing, code: e.target.value.toUpperCase() })} placeholder="EID200" />
              </div>
              <div className="space-y-1">
                <Label>Type</Label>
                <select
                  value={editing.type || 'flat'}
                  onChange={(e) => setEditing({ ...editing, type: e.target.value as 'percent' | 'flat' })}
                  className="h-9 w-full rounded-lg border border-input bg-background px-2 text-sm"
                >
                  <option value="flat">Flat (৳)</option>
                  <option value="percent">Percent (%)</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label>Value</Label>
                <Input type="number" value={editing.value ?? 0} onChange={(e) => setEditing({ ...editing, value: Number(e.target.value) })} />
              </div>
              <div className="space-y-1">
                <Label>Min Order (৳)</Label>
                <Input type="number" value={editing.min_order_bdt ?? 0} onChange={(e) => setEditing({ ...editing, min_order_bdt: Number(e.target.value) })} />
              </div>
              <div className="space-y-1">
                <Label>Expiry Date</Label>
                <Input type="date" value={editing.expiry_date || ''} onChange={(e) => setEditing({ ...editing, expiry_date: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label>Usage Limit</Label>
                <Input type="number" value={editing.usage_limit ?? 100} onChange={(e) => setEditing({ ...editing, usage_limit: Number(e.target.value) })} />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
              <Button type="button" onClick={() => saveMut.mutate(editing)}>Save Coupon</Button>
            </div>
          </div>
        </Modal>
      )}
    </Card>
  );
}
