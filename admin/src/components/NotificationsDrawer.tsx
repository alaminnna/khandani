import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Bell, ShoppingCart, Volume2, VolumeX, X } from 'lucide-react';
import { adminApi } from '@/lib/api';
import { formatBdt } from '@/lib/utils';
import { useIsEn } from '@/stores/langStore';

function playOrderChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1174, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.26);
  } catch {
    // ignore autoplay restriction
  }
}

export function NotificationsDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const isEn = useIsEn();
  const [muted, setMuted] = useState(false);
  const prevCountRef = useRef<number | null>(null);

  const { data: pendingList } = useQuery({
    queryKey: ['notif-pending-orders'],
    queryFn: () => adminApi.getOrders({ status: 'pending', page: 1 }),
    enabled: open,
    refetchInterval: open ? 30_000 : false,
  });

  const { data: inventory } = useQuery({
    queryKey: ['notif-inventory'],
    queryFn: adminApi.getInventory,
    enabled: open,
  });

  const pendingOrders = pendingList?.items ?? [];
  const lowStockRows = (inventory?.rows ?? []).filter(
    (r) => r.status === 'Active' && r.stock <= 20
  );

  useEffect(() => {
    if (prevCountRef.current !== null && pendingOrders.length > prevCountRef.current && !muted) {
      playOrderChime();
    }
    prevCountRef.current = pendingOrders.length;
  }, [pendingOrders.length, muted]);

  if (!open) return null;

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
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                const next = !muted;
                setMuted(next);
                if (!next) playOrderChime();
              }}
              aria-label={muted ? 'Unmute alert sound' : 'Mute alert sound'}
              title={muted ? 'Sound off' : 'Sound on'}
              className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-muted text-muted-foreground"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-muted"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {pendingOrders.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground px-1">
                {isEn
                  ? `Pending Orders (${pendingOrders.length})`
                  : `পেন্ডিং অর্ডার (${pendingOrders.length})`}
              </p>
              {pendingOrders.slice(0, 10).map((ord) => (
                <button
                  key={ord.id}
                  type="button"
                  onClick={() => {
                    navigate(`/orders/${encodeURIComponent(ord.order_number)}`);
                    onClose();
                  }}
                  className="flex w-full items-start gap-3 rounded-2xl border border-border bg-background p-3 text-left hover:border-[#D9A441] transition-colors"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600">
                    <ShoppingCart className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate font-mono text-xs font-bold">{ord.order_number}</p>
                      <span className="text-xs font-bold tabular-nums">{formatBdt(ord.total)}</span>
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      {ord.customer_name} · {ord.phone}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}

          {lowStockRows.length > 0 && (
            <div className="space-y-2 pt-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground px-1">
                {isEn ? 'Low Stock Alerts' : 'কম স্টক সতর্কতা'}
              </p>
              {lowStockRows.slice(0, 8).map((row) => (
                <button
                  key={row.variant_id}
                  type="button"
                  onClick={() => {
                    navigate('/inventory');
                    onClose();
                  }}
                  className="flex w-full items-start gap-3 rounded-2xl border border-border bg-background p-3 text-left hover:border-[#D9A441] transition-colors"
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
            </div>
          )}

          {pendingOrders.length === 0 && lowStockRows.length === 0 && (
            <div className="py-16 text-center text-sm text-muted-foreground">
              {isEn ? 'All caught up — no alerts right now.' : 'কোনো নতুন সতর্কতা নেই।'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
