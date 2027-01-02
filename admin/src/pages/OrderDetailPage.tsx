import { useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  Copy,
  Loader2,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  Printer,
  RotateCcw,
  Truck,
} from 'lucide-react';
import { toast } from 'sonner';
import { adminApi, ApiError } from '@/lib/api';
import { formatBdt, formatDateTime, formatRelativeTime } from '@/lib/utils';
import type { OrderStatus } from '@/types/api';
import { useIsEn } from '@/stores/langStore';
import { Button } from '@/components/ui/button';
import { WhatsAppContextPanel } from '@/components/WhatsAppContextPanel';
import { Badge, Card, Input, Label, Modal, Skeleton, StatusBadge, Textarea } from '@/components/ui/primitives';

function areaLabel(area: string | undefined, isEn: boolean): string {
  if (area === 'inside_dhaka') return isEn ? 'Inside Dhaka' : 'ঢাকার ভিতরে';
  if (area === 'dhaka_suburb') return isEn ? 'Dhaka Suburb' : 'ঢাকার পাশের এলাকা';
  if (area === 'outside_dhaka') return isEn ? 'Outside Dhaka' : 'ঢাকার বাইরে';
  return area || '—';
}

export default function OrderDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const isEn = useIsEn();
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editAddr, setEditAddr] = useState('');
  const [editArea, setEditArea] = useState<'inside_dhaka' | 'dhaka_suburb' | 'outside_dhaka'>('inside_dhaka');
  const [editDelivery, setEditDelivery] = useState('');
  const [editDiscount, setEditDiscount] = useState('');
  const [refundModalOpen, setRefundModalOpen] = useState(false);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [refundRestock, setRefundRestock] = useState(true);
  const [noteText, setNoteText] = useState('');

  const {
    data: order,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['order-detail', id],
    queryFn: () => adminApi.getOrder(id),
    enabled: Boolean(id),
    retry: 1,
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['order-detail', id] });
    qc.invalidateQueries({ queryKey: ['orders'] });
    qc.invalidateQueries({ queryKey: ['order-counts'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const statusMut = useMutation({
    mutationFn: async (nextStatus: OrderStatus): Promise<void> => {
      if (nextStatus === 'confirmed') {
        await adminApi.confirmOrder(id, 'steadfast');
      } else if (nextStatus === 'cancelled') {
        await adminApi.cancelOrder(id);
      } else {
        await adminApi.setOrderStatus(id, nextStatus);
      }
    },
    onSuccess: (_res, nextStatus) => {
      toast.success(
        isEn
          ? `Order updated to ${nextStatus}`
          : `অর্ডার স্ট্যাটাস আপডেট হয়েছে (${nextStatus})`
      );
      setCancelModalOpen(false);
      setCancelReason('');
      invalidate();
    },
  });

  const editMut = useMutation({
    mutationFn: () =>
      adminApi.updateOrder(id, {
        address: editAddr.trim() || undefined,
        area: editArea,
        delivery_charge: editDelivery.trim() !== '' ? Math.max(0, Number(editDelivery)) : undefined,
        discount_bdt: editDiscount.trim() !== '' ? Math.max(0, Number(editDiscount)) : undefined,
      } as Partial<import('@/types/api').AdminOrder>),
    onSuccess: () => {
      toast.success(isEn ? 'Order updated' : 'অর্ডার আপডেট হয়েছে');
      setEditModalOpen(false);
      invalidate();
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to update order');
    },
  });

  const refundMut = useMutation({
    mutationFn: () =>
      adminApi.refundOrder(id, {
        amount_bdt: Math.max(0, Number(refundAmount) || 0),
        reason: refundReason.trim(),
        restock: refundRestock,
      }),
    onSuccess: (res) => {
      toast.success(
        res.restocked
          ? isEn ? 'Refund recorded & stock restored' : 'রিফান্ড সংরক্ষিত ও স্টক ফেরত হয়েছে'
          : isEn ? 'Refund recorded' : 'রিফান্ড সংরক্ষিত হয়েছে'
      );
      setRefundModalOpen(false);
      setRefundReason('');
      invalidate();
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to record refund');
    },
  });

  const noteMut = useMutation({
    mutationFn: () => adminApi.addOrderNote(id, noteText.trim()),
    onSuccess: () => {
      toast.success(isEn ? 'Note added' : 'নোট যোগ হয়েছে');
      setNoteText('');
      invalidate();
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to add note');
    },
  });

  const copyText = (val: string, label: string) => {
    navigator.clipboard
      ?.writeText(val)
      .then(() => toast.success(`${label} copied`))
      .catch(() => {});
  };

  const goBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/orders');
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-5 max-w-5xl">
        <Skeleton className="h-9 w-48" />
        <div className="grid gap-5 lg:grid-cols-3">
          <Skeleton className="h-72 lg:col-span-2 rounded-2xl" />
          <Skeleton className="h-72 rounded-2xl" />
        </div>
      </div>
    );
  }

  const isNotFound = error instanceof ApiError && error.status === 404;

  if (isError || !order) {
    return (
      <Card className="mx-auto max-w-md p-10 text-center space-y-4">
        <Package className="mx-auto h-10 w-10 text-muted-foreground" />
        <h1 className="text-xl font-bold">
          {isNotFound
            ? isEn
              ? 'Order Not Found'
              : 'অর্ডার পাওয়া যায়নি'
            : isEn
            ? 'Could not load order'
            : 'অর্ডার লোড করা যায়নি'}
        </h1>
        <p className="text-sm text-muted-foreground font-mono">{id}</p>
        <div className="flex justify-center gap-2">
          <Button variant="outline" onClick={goBack}>
            <ArrowLeft className="h-4 w-4" />
            {isEn ? 'Back to Orders' : 'অর্ডারে ফিরুন'}
          </Button>
          {!isNotFound && (
            <Button onClick={() => refetch()}>
              {isEn ? 'Retry' : 'আবার চেষ্টা করুন'}
            </Button>
          )}
        </div>
      </Card>
    );
  }

  const cleanPhone = (order.phone || '').replace(/[^\d+]/g, '');
  const waPhone = cleanPhone.replace(/^\+/, '').startsWith('88')
    ? cleanPhone.replace(/^\+/, '')
    : `88${cleanPhone.replace(/^0/, '0')}`;
  const items = Array.isArray(order.items) ? order.items : [];
  const discount = Number((order as { discount?: number }).discount ?? 0);

  return (
    <div className="space-y-5 max-w-5xl print:max-w-none print:space-y-3">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-3 min-w-0">
          <Button variant="outline" size="sm" onClick={goBack}>
            <ArrowLeft className="h-4 w-4" />
            {isEn ? 'Back' : 'পেছনে'}
          </Button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-mono text-xl sm:text-2xl font-bold tracking-tight">
                {order.order_number}
              </h1>
              <button
                type="button"
                aria-label="Copy order number"
                onClick={() => copyText(order.order_number, 'Order number')}
                className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
              <StatusBadge status={order.status} />
            </div>
            <p className="text-xs text-muted-foreground">
              {formatDateTime(order.created_at)} · {formatRelativeTime(order.created_at)}
            </p>
          </div>
        </div>

        <Button variant="outline" size="sm" onClick={() => window.print()}>
          <Printer className="h-4 w-4" />
          {isEn ? 'Print Invoice' : 'ইনভয়েস প্রিন্ট'}
        </Button>
      </div>

      {/* Print-only Header */}
      <div className="hidden print:flex justify-between border-b pb-3 mb-4 text-black">
        <div>
          <h2 className="text-xl font-bold">Khandani Food</h2>
          <p className="text-xs">Dhaka, Bangladesh · +880 18 9631 5082 · info@khandanifood.bd</p>
        </div>
        <div className="text-right">
          <p className="font-mono font-bold">{order.order_number}</p>
          <p className="text-xs">{formatDateTime(order.created_at)}</p>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        {/* Left Main Column */}
        <div className="space-y-5 lg:col-span-2">
          {/* Order Items Card */}
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
              <h2 className="text-sm font-bold flex items-center gap-2">
                <Package className="h-4 w-4 text-muted-foreground" />
                {isEn ? `Items (${items.length})` : `পণ্যসমূহ (${items.length})`}
              </h2>
              <Badge variant="muted" className="uppercase text-[10px]">
                {order.payment_method || 'COD'}
              </Badge>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-5 py-2.5 font-semibold">{isEn ? 'Product' : 'পণ্য'}</th>
                    <th className="px-3 py-2.5 font-semibold">{isEn ? 'Variant' : 'সাইজ'}</th>
                    <th className="px-3 py-2.5 font-semibold text-center">{isEn ? 'Qty' : 'সংখ্যা'}</th>
                    <th className="px-3 py-2.5 font-semibold text-right">{isEn ? 'Unit' : 'দর'}</th>
                    <th className="px-5 py-2.5 font-semibold text-right">{isEn ? 'Total' : 'মোট'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {items.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-5 py-6 text-center text-muted-foreground text-xs">
                        {isEn ? 'No item rows recorded for this order.' : 'এই অর্ডারের পণ্যের বিবরণ পাওয়া যায়নি।'}
                      </td>
                    </tr>
                  ) : (
                    items.map((item, i) => (
                      <tr key={item.id || `${item.sku}-${i}`}>
                        <td className="px-5 py-3">
                          <p className="font-medium">{item.product_name}</p>
                          {item.sku && (
                            <p className="font-mono text-[11px] text-muted-foreground">{item.sku}</p>
                          )}
                        </td>
                        <td className="px-3 py-3 text-xs whitespace-nowrap">{item.size}</td>
                        <td className="px-3 py-3 text-center tabular-nums">{item.qty}</td>
                        <td className="px-3 py-3 text-right tabular-nums text-muted-foreground">
                          {formatBdt(item.unit_price_bdt)}
                        </td>
                        <td className="px-5 py-3 text-right font-semibold tabular-nums">
                          {formatBdt(item.line_total_bdt)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="border-t border-border bg-muted/20 px-5 py-4 space-y-1.5 text-sm">
              <div className="flex justify-between text-muted-foreground">
                <span>{isEn ? 'Subtotal' : 'সাবটোটাল'}</span>
                <span className="tabular-nums">{formatBdt(order.subtotal)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>{isEn ? 'Delivery Charge' : 'ডেলিভারি চার্জ'}</span>
                <span className="tabular-nums">{formatBdt(order.delivery_charge)}</span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <span>{isEn ? 'Discount' : 'ডিসকাউন্ট'}</span>
                  <span className="tabular-nums">-{formatBdt(discount)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-border pt-2 text-base font-bold">
                <span>{isEn ? 'Total (COD)' : 'সর্বমোট (COD)'}</span>
                <span className="tabular-nums">{formatBdt(order.total)}</span>
              </div>
            </div>
          </Card>

          {/* Status Actions Card */}
          <Card className="p-5 space-y-3 print:hidden">
            <h2 className="text-sm font-bold">
              {isEn ? 'Update Order Status' : 'অর্ডার স্ট্যাটাস পরিবর্তন'}
            </h2>
            <div className="flex flex-wrap gap-2">
              {order.status === 'pending' && (
                <Button
                  size="sm"
                  disabled={statusMut.isPending}
                  onClick={() => statusMut.mutate('confirmed')}
                >
                  {statusMut.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  {isEn ? 'Confirm Order' : 'অর্ডার কনফার্ম'}
                </Button>
              )}
              {(order.status === 'confirmed' || order.status === 'pending') && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={statusMut.isPending}
                  onClick={() => statusMut.mutate('shipped')}
                >
                  <Truck className="h-3.5 w-3.5" />
                  {isEn ? 'Mark Shipped' : 'শিপড'}
                </Button>
              )}
              {order.status !== 'delivered' && order.status !== 'cancelled' && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={statusMut.isPending}
                  onClick={() => statusMut.mutate('delivered')}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {isEn ? 'Mark Delivered' : 'ডেলিভার্ড'}
                </Button>
              )}
              {order.status === 'shipped' && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={statusMut.isPending}
                  onClick={() => statusMut.mutate('returned')}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {isEn ? 'Mark Returned' : 'রিটার্নড'}
                </Button>
              )}
              {order.status !== 'cancelled' && order.status !== 'delivered' && (
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={statusMut.isPending}
                  onClick={() => setCancelModalOpen(true)}
                >
                  <Ban className="h-3.5 w-3.5" />
                  {isEn ? 'Cancel Order' : 'বাতিল করুন'}
                </Button>
              )}
              {(order.status === 'cancelled' || order.status === 'returned') && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={statusMut.isPending}
                  onClick={() => statusMut.mutate('pending')}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {isEn ? 'Restore to Pending' : 'পেন্ডিং-এ ফিরিয়ে আনুন'}
                </Button>
              )}
              {order.status === 'delivered' && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={statusMut.isPending}
                  onClick={() => statusMut.mutate('returned')}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {isEn ? 'Mark Returned' : 'রিটার্নড'}
                </Button>
              )}
              {(order.status === 'pending' || order.status === 'confirmed') && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setEditAddr(order.address || '');
                    setEditArea(
                      order.area === 'dhaka_suburb' || order.area === 'outside_dhaka'
                        ? order.area
                        : 'inside_dhaka'
                    );
                    setEditDelivery(String(order.delivery_charge ?? 0));
                    setEditDiscount(String(discount));
                    setEditModalOpen(true);
                  }}
                >
                  {isEn ? 'Edit Order' : 'অর্ডার এডিট'}
                </Button>
              )}
              <Link
                to={`/orders/new?${new URLSearchParams({
                  name: order.customer_name || '',
                  phone: order.phone || '',
                  address: order.address || '',
                  area: order.area || 'inside_dhaka',
                }).toString()}`}
                className="inline-flex h-8 items-center rounded-md border border-border bg-background px-3 text-xs font-semibold hover:bg-muted"
              >
                {isEn ? 'Duplicate / Reorder' : 'ডুপ্লিকেট / রি-অর্ডার'}
              </Link>
              {order.status !== 'cancelled' && order.status !== 'returned' && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setRefundAmount(String(order.total ?? 0));
                    setRefundReason('');
                    setRefundRestock(true);
                    setRefundModalOpen(true);
                  }}
                >
                  {isEn ? 'Refund / Return' : 'রিফান্ড / রিটার্ন'}
                </Button>
              )}
            </div>
            {(order.status === 'cancelled' || order.status === 'returned') && (
              <p className="text-xs text-muted-foreground">
                {isEn
                  ? 'Variant stock was restored on cancellation. Restoring to Pending will hold it back in the active queue.'
                  : 'বাতিল করার পর স্টক ফেরত দেওয়া হয়েছে। পেন্ডিং-এ ফিরিয়ে আনলে এটি সক্রিয় অর্ডারে যুক্ত হবে।'}
              </p>
            )}
          </Card>

          {editModalOpen && (
            <Modal
              open
              onClose={() => setEditModalOpen(false)}
              title={isEn ? `Edit ${order.order_number}` : `${order.order_number} এডিট`}
            >
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label>{isEn ? 'Delivery Address' : 'ডেলিভারি ঠিকানা'}</Label>
                  <Textarea rows={2} value={editAddr} onChange={(e) => setEditAddr(e.target.value)} />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1.5">
                    <Label>{isEn ? 'Zone' : 'জোন'}</Label>
                    <select
                      value={editArea}
                      onChange={(e) =>
                        setEditArea(e.target.value as 'inside_dhaka' | 'dhaka_suburb' | 'outside_dhaka')
                      }
                      className="h-9 w-full rounded-lg border border-input bg-background px-2 text-xs"
                    >
                      <option value="inside_dhaka">Inside Dhaka</option>
                      <option value="dhaka_suburb">Dhaka Suburb</option>
                      <option value="outside_dhaka">Outside Dhaka</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>{isEn ? 'Delivery (৳)' : 'ডেলিভারি (৳)'}</Label>
                    <Input type="number" min={0} value={editDelivery} onChange={(e) => setEditDelivery(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>{isEn ? 'Discount (৳)' : 'ছাড় (৳)'}</Label>
                    <Input type="number" min={0} value={editDiscount} onChange={(e) => setEditDiscount(e.target.value)} />
                  </div>
                </div>
                <div className="flex justify-end gap-2 border-t border-border pt-3">
                  <Button type="button" variant="outline" onClick={() => setEditModalOpen(false)}>
                    {isEn ? 'Cancel' : 'বাতিল'}
                  </Button>
                  <Button type="button" disabled={editMut.isPending} onClick={() => editMut.mutate()}>
                    {editMut.isPending ? (isEn ? 'Saving...' : 'সেভ হচ্ছে...') : isEn ? 'Save Changes' : 'সেভ করুন'}
                  </Button>
                </div>
              </div>
            </Modal>
          )}

          {refundModalOpen && (
            <Modal
              open
              onClose={() => setRefundModalOpen(false)}
              title={isEn ? `Refund / Return ${order.order_number}` : `রিফান্ড / রিটার্ন ${order.order_number}`}
            >
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label>{isEn ? 'Refund Amount (৳)' : 'রিফান্ড পরিমাণ (৳)'}</Label>
                  <Input type="number" min={0} value={refundAmount} onChange={(e) => setRefundAmount(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>{isEn ? 'Reason *' : 'কারণ *'}</Label>
                  <Textarea
                    rows={2}
                    value={refundReason}
                    onChange={(e) => setRefundReason(e.target.value)}
                    placeholder={isEn ? 'Damaged bottle, customer refused...' : 'বোতল ক্ষতিগ্রস্ত, গ্রাহক গ্রহণ করেননি...'}
                  />
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={refundRestock}
                    onChange={(e) => setRefundRestock(e.target.checked)}
                  />
                  {isEn ? 'Restore variant stock back to inventory' : 'পণ্যের স্টক ইনভেন্টরিতে ফেরত দিন'}
                </label>
                <div className="flex justify-end gap-2 border-t border-border pt-3">
                  <Button type="button" variant="outline" onClick={() => setRefundModalOpen(false)}>
                    {isEn ? 'Cancel' : 'বাতিল'}
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={refundMut.isPending || !refundReason.trim()}
                    onClick={() => refundMut.mutate()}
                  >
                    {refundMut.isPending ? (isEn ? 'Saving...' : 'সেভ হচ্ছে...') : isEn ? 'Confirm Refund' : 'রিফান্ড নিশ্চিত করুন'}
                  </Button>
                </div>
              </div>
            </Modal>
          )}

          {cancelModalOpen && (
            <Modal
              open
              onClose={() => setCancelModalOpen(false)}
              title={isEn ? `Cancel ${order.order_number}?` : `${order.order_number} বাতিল করবেন?`}
            >
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  {isEn
                    ? 'This will cancel the order and automatically restore variant stock for its items.'
                    : 'অর্ডারটি বাতিল হলে এর প্রতিটি পণ্যের স্টক স্বয়ংক্রিয়ভাবে ফেরত দেওয়া হবে।'}
                </p>
                <div className="space-y-1.5">
                  <Label>{isEn ? 'Reason (optional)' : 'বাতিলের কারণ (ঐচ্ছিক)'}</Label>
                  <Textarea
                    rows={2}
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder={isEn ? 'Customer requested cancellation...' : 'গ্রাহক বাতিল করতে বলেছেন...'}
                  />
                </div>
                <div className="flex justify-end gap-2 border-t border-border pt-3">
                  <Button type="button" variant="outline" onClick={() => setCancelModalOpen(false)}>
                    {isEn ? 'Keep Order' : 'রাখুন'}
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={statusMut.isPending}
                    onClick={() => statusMut.mutate('cancelled')}
                  >
                    <Ban className="h-3.5 w-3.5" />
                    {statusMut.isPending
                      ? isEn ? 'Cancelling...' : 'বাতিল হচ্ছে...'
                      : isEn ? 'Confirm Cancel' : 'বাতিল নিশ্চিত করুন'}
                  </Button>
                </div>
              </div>
            </Modal>
          )}

          {/* WhatsApp Chat Panel */}
          <div className="print:hidden">
            <WhatsAppContextPanel mode="order" id={order.id} orderNumber={order.order_number} />
          </div>

          {/* Status Timeline + Add Note */}
          <Card className="p-5 space-y-4 print:hidden">
            <h2 className="text-sm font-bold">
              {isEn ? 'Timeline & Notes' : 'অর্ডার টাইমলাইন ও নোট'}
            </h2>
            <ol className="space-y-3 border-l border-border pl-4 text-sm">
              {Array.isArray(order.timeline) && order.timeline.length > 0 ? (
                order.timeline.map((ev, idx) => (
                  <li key={`${ev.status}-${ev.timestamp}-${idx}`} className="relative">
                    <span
                      className={`absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full ${
                        idx === order.timeline.length - 1 ? 'bg-[#D9A441]' : 'bg-primary'
                      }`}
                    />
                    <p className="font-medium">{ev.label || ev.status}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDateTime(ev.timestamp)}
                      {(ev as { actor?: string }).actor
                        ? ` · ${(ev as { actor?: string }).actor}`
                        : ''}
                    </p>
                    {ev.note && (
                      <p className="mt-0.5 text-xs text-muted-foreground">{ev.note}</p>
                    )}
                  </li>
                ))
              ) : (
                <li className="relative">
                  <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-primary" />
                  <p className="font-medium">
                    {isEn ? 'Order received' : 'অর্ডার গ্রহণ করা হয়েছে'}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatDateTime(order.created_at)}
                  </p>
                </li>
              )}
            </ol>
            <div className="flex gap-2 border-t border-border pt-3">
              <Input
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder={isEn ? 'Add internal note...' : 'ইন্টারনাল নোট লিখুন...'}
              />
              <Button
                type="button"
                size="sm"
                disabled={noteMut.isPending || !noteText.trim()}
                onClick={() => noteMut.mutate()}
              >
                {isEn ? 'Add' : 'যোগ করুন'}
              </Button>
            </div>
          </Card>
        </div>

        {/* Right Sidebar Column */}
        <div className="space-y-5">
          {/* Customer Card */}
          <Card className="p-5 space-y-4">
            <h2 className="text-sm font-bold">
              {isEn ? 'Customer Details' : 'গ্রাহকের তথ্য'}
            </h2>
            <div className="space-y-1.5">
              <p className="text-base font-bold">{order.customer_name}</p>
              <p className="font-mono text-sm text-muted-foreground">{order.phone}</p>
            </div>
            <div className="flex items-start gap-2 text-sm text-muted-foreground">
              <MapPin className="h-4 w-4 shrink-0 mt-0.5 text-foreground/70" />
              <div className="space-y-1">
                <p className="text-foreground leading-relaxed">{order.address}</p>
                <Badge variant="muted" className="text-[11px]">
                  {areaLabel(order.area, isEn)}
                </Badge>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pt-1 print:hidden">
              <a
                href={`tel:${cleanPhone}`}
                className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90"
              >
                <Phone className="h-3.5 w-3.5" />
                {isEn ? 'Call' : 'কল করুন'}
              </a>
              <a
                href={`https://wa.me/${waPhone}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-semibold hover:bg-muted"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                WhatsApp
              </a>
            </div>
          </Card>

          {/* Courier Card */}
          <Card className="p-5 space-y-2.5">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Truck className="h-4 w-4 text-muted-foreground" />
              {isEn ? 'Courier & Tracking' : 'কুরিয়ার ও ট্র্যাকিং'}
            </h2>
            {order.courier ? (
              <div className="space-y-1 text-sm">
                <p className="font-semibold capitalize">{order.courier}</p>
                {order.tracking_code && (
                  <p className="font-mono text-xs text-muted-foreground flex items-center gap-1.5">
                    {order.tracking_code}
                    <button
                      type="button"
                      onClick={() => copyText(order.tracking_code || '', 'Tracking code')}
                      className="hover:text-foreground"
                      aria-label="Copy tracking code"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                  </p>
                )}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                {isEn
                  ? 'Not booked with a courier yet.'
                  : 'এখনো কোনো কুরিয়ারে বুক করা হয়নি।'}
              </p>
            )}
            <Link
              to="/courier"
              className="inline-block text-xs font-semibold text-[#A36F0D] dark:text-[#E3B341] hover:underline print:hidden"
            >
              {isEn ? 'Manage Couriers →' : 'কুরিয়ার ম্যানেজ করুন →'}
            </Link>
          </Card>
        </div>
      </div>
    </div>
  );
}
