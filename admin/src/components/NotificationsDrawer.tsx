import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Bell, ShoppingCart, X } from 'lucide-react';
import { adminApi } from '@/lib/api';
import { useIsEn } from '@/stores/langStore';

export function NotificationsDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const isEn = useIsEn();

  const { data: counts } = useQuery({
    queryKey: ['order-counts'],
    queryFn: adminApi.getOrderCounts,
    enabled: open,
  });

  const { data: inventory } = useQuery({
    queryKey: ['notif-inventory'],
    queryFn: adminApi.getInventory,
    enabled: open,
  });

  if (!open) return null;

  const pendingOrders = counts?.pending ?? 0;
  const lowStockRows = (inventory?.rows ?? []).filter((r) => r.stock <= 20);

  return (
    <div
      className="fixed inset-0 z-[75] flex justify-end bg-black/45"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Notifications' : 'নোটিফিকেশন'}
      onClick={onClose}
    >
      <div
        className="animate-adm-in flex h-full w-full max-w-sm flex-col border-l border-border bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex h-16 items-center justify-between border-b border-border px-5">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#D9A441]" />
            <h2 className="text-base font-bold">
              {isEn ? 'Notifications' : 'নোটিফিকেশন'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close notifications"
            className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {pendingOrders > 0 && (
            <button
              type="button"
              onClick={() => {
                navigate('/orders?status=pending');
                onClose();
              }}
              className="flex w-full items-start gap-3 rounded-2xl border border-border bg-background p-3.5 text-left hover:border-[#D9A441] transition-colors"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600">
                <ShoppingCart className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold">
                  {isEn
                    ? `${pendingOrders} pending orders waiting`
                    : `${pendingOrders}টি পেন্ডিং অর্ডার অপেক্ষায়`}
                </p>
                <p className="text-xs text-muted-foreground">
                  {isEn ? 'Tap to review and confirm' : 'দেখতে ও কনফার্ম করতে ট্যাপ করুন'}
                </p>
              </div>
            </button>
          )}

          {lowStockRows.slice(0, 8).map((row) => (
            <button
              key={row.variant_id}
              type="button"
              onClick={() => {
                navigate('/inventory');
                onClose();
              }}
              className="flex w-full items-start gap-3 rounded-2xl border border-border bg-background p-3.5 text-left hover:border-[#D9A441] transition-colors"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-500/15 text-red-600">
                <AlertTriangle className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">
                  {row.product_name} ({row.size})
                </p>
                <p className="text-xs text-muted-foreground">
                  {isEn
                    ? `Low stock: ${row.stock} left`
                    : `কম স্টক: মাত্র ${row.stock}টি বাকি`}
                </p>
              </div>
            </button>
          ))}

          {pendingOrders === 0 && lowStockRows.length === 0 && (
            <div className="py-16 text-center text-sm text-muted-foreground">
              {isEn ? 'All caught up — no alerts right now.' : 'কোনো নতুন সতর্কতা নেই।'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
