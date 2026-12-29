import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  Download,
  Edit3,
  Plus,
  Search,
  Shuffle,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '@/lib/api';
import { cn, downloadCsv, formatBdt } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { useIsEn } from '@/stores/langStore';
import type { Coupon } from '@/types/api';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, Label, Modal } from '@/components/ui/primitives';

type FilterTab = 'all' | 'active' | 'expired' | 'disabled';

interface ExtendedCouponForm extends Partial<Coupon> {
  max_discount_bdt?: number;
  start_date?: string;
  per_phone_limit?: number;
}

function getCouponStatus(c: Coupon): 'active' | 'expired' | 'disabled' {
  if (!c.active) return 'disabled';
  if (c.expiry_date && new Date(`${c.expiry_date}T23:59:59`).getTime() < Date.now()) {
    return 'expired';
  }
  return 'active';
}

function randomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'KF';
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export default function CouponsPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const isEn = useIsEn();
  const isOwner = useAuthStore((s) => s.user?.role === 'owner');

  const [tab, setTab] = useState<FilterTab>('all');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<ExtendedCouponForm | null>(null);
  const [usageCoupon, setUsageCoupon] = useState<Coupon | null>(null);
  const [formError, setFormError] = useState('');

  const { data: coupons = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-coupons'],
    queryFn: adminApi.getCoupons,
  });

  const { data: ordersData } = useQuery({
    queryKey: ['coupons-usage-orders'],
    queryFn: () => adminApi.getOrders({ page: 1 }),
    staleTime: 60_000,
  });

  const saveMut = useMutation({
    mutationFn: (payload: Partial<Coupon>) =>
      payload.id
        ? adminApi.updateCoupon(payload.id, payload)
        : adminApi.createCoupon(payload),
    onSuccess: () => {
      toast.success(isEn ? 'Coupon saved' : 'কুপন সংরক্ষিত হয়েছে');
      setEditing(null);
      setFormError('');
      qc.invalidateQueries({ queryKey: ['admin-coupons'] });
      qc.invalidateQueries({ queryKey: ['admin-audit-log'] });
    },
  });

  const deleteMut = useMutation({
    mutationFn: adminApi.deleteCoupon,
    onSuccess: () => {
      toast.success(isEn ? 'Coupon deleted' : 'কুপন মুছে ফেলা হয়েছে');
      qc.invalidateQueries({ queryKey: ['admin-coupons'] });
      qc.invalidateQueries({ queryKey: ['admin-audit-log'] });
    },
  });

  const usageOrdersFor = (code: string) =>
    (ordersData?.items ?? []).filter(
      (o) => o.coupon_code && o.coupon_code.toUpperCase() === code.toUpperCase()
    );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return coupons.filter((c) => {
      const st = getCouponStatus(c);
      if (tab !== 'all' && st !== tab) return false;
      if (q && !c.code.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [coupons, tab, search]);

  const activeCount = coupons.filter((c) => getCouponStatus(c) === 'active').length;
  const totalUsed = coupons.reduce((s, c) => s + (c.used_count || 0), 0);
  const totalDiscountGiven = (ordersData?.items ?? []).reduce(
    (s, o) => s + (o.discount_bdt || 0),
    0
  );

  const openNew = () => {
    setFormError('');
    setEditing({
      code: '',
      type: 'flat',
      value: 100,
      min_order_bdt: 1000,
      max_discount_bdt: 500,
      start_date: new Date().toISOString().slice(0, 10),
      expiry_date: '2027-06-30',
      usage_limit: 100,
      per_phone_limit: 1,
      active: true,
    });
  };

  const handleSave = () => {
    if (!editing) return;
    const code = (editing.code || '').trim().toUpperCase();
    if (code.length < 3) {
      setFormError(isEn ? 'Code must be at least 3 characters' : 'কোড কমপক্ষে ৩ অক্ষরের হতে হবে');
      return;
    }
    const dup = coupons.find((c) => c.code.toUpperCase() === code && c.id !== editing.id);
    if (dup) {
      setFormError(isEn ? 'This coupon code already exists' : 'এই কুপন কোডটি আগেই আছে');
      return;
    }
    if (!editing.value || editing.value <= 0) {
      setFormError(isEn ? 'Enter a valid discount value' : 'সঠিক ছাড়ের মান দিন');
      return;
    }
    if (editing.type === 'percent' && editing.value > 90) {
      setFormError(isEn ? 'Percentage cannot exceed 90%' : 'শতাংশ ৯০% এর বেশি হতে পারবে না');
      return;
    }

    saveMut.mutate({
      id: editing.id,
      code,
      type: editing.type || 'flat',
      value: Number(editing.value),
      min_order_bdt: Number(editing.min_order_bdt || 0),
      expiry_date: editing.expiry_date || '2027-06-30',
      usage_limit: Number(editing.usage_limit || 100),
      active: editing.active ?? true,
    });
  };

  const previewDiscount = (form: ExtendedCouponForm): number => {
    const sample = 1000;
    const raw =
      form.type === 'percent'
        ? Math.round((sample * Number(form.value || 0)) / 100)
        : Number(form.value || 0);
    const cap = form.max_discount_bdt ? Math.min(raw, Number(form.max_discount_bdt)) : raw;
    return Math.min(sample, Math.max(0, cap));
  };

  const exportUsageCsv = (c: Coupon) => {
    const rows = usageOrdersFor(c.code).map((o) => ({
      order_number: o.order_number,
      customer: o.customer_name,
      phone: o.phone,
      discount_bdt: o.discount_bdt ?? 0,
      total_bdt: o.total,
      status: o.status,
      date: o.created_at,
    }));
    downloadCsv(`coupon-${c.code}-usage.csv`, rows);
    toast.success(isEn ? 'Usage CSV downloaded' : 'ব্যবহার রিপোর্ট CSV ডাউনলোড হয়েছে');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {isEn ? 'Coupons & Usage Report' : 'কুপন ও ব্যবহার রিপোর্ট'}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isEn
              ? 'Manage discount codes, enforce limits, and track order redemptions.'
              : 'ডিসকাউন্ট কোড পরিচালনা করুন এবং অর্ডারে ব্যবহারের হিসাব দেখুন।'}
          </p>
        </div>
        {isOwner && (
          <Button onClick={openNew} className="gap-1.5 rounded-xl">
            <Plus className="h-4 w-4" />
            {isEn ? 'New Coupon' : 'নতুন কুপন'}
          </Button>
        )}
      </div>

      {/* KPI Row */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-5 shadow-soft">
          <p className="text-xs font-semibold text-muted-foreground">
            {isEn ? 'Active Coupons' : 'সক্রিয় কুপন'}
          </p>
          <p className="mt-1.5 text-3xl font-bold tabular-nums">{activeCount}</p>
        </Card>
        <Card className="p-5 shadow-soft">
          <p className="text-xs font-semibold text-muted-foreground">
            {isEn ? 'Total Redemptions' : 'মোট ব্যবহার'}
          </p>
          <p className="mt-1.5 text-3xl font-bold tabular-nums">{totalUsed}</p>
        </Card>
        <Card className="p-5 shadow-soft">
          <p className="text-xs font-semibold text-muted-foreground">
            {isEn ? 'Discount Given' : 'মোট ছাড় দেওয়া হয়েছে'}
          </p>
          <p className="mt-1.5 text-3xl font-bold text-[#A36F0D] dark:text-[#E3B341] tabular-nums">
            {formatBdt(totalDiscountGiven)}
          </p>
        </Card>
      </div>

      {/* Search + Status Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap gap-1 rounded-xl border border-border bg-card p-1">
          {(['all', 'active', 'expired', 'disabled'] as FilterTab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={cn(
                'rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition-colors',
                tab === t
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {t === 'all'
                ? isEn ? 'All' : 'সব'
                : t === 'active'
                ? isEn ? 'Active' : 'সক্রিয়'
                : t === 'expired'
                ? isEn ? 'Expired' : 'মেয়াদ শেষ'
                : isEn ? 'Disabled' : 'বন্ধ'}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isEn ? 'Search code...' : 'কোড খুঁজুন...'}
            className="pl-9 rounded-xl"
          />
        </div>
      </div>

      {/* Loading / Error / Empty / Content */}
      {isLoading ? (
        <div className="space-y-3">
          <div className="adm-shimmer h-16 rounded-2xl" />
          <div className="adm-shimmer h-16 rounded-2xl" />
          <div className="adm-shimmer h-16 rounded-2xl" />
        </div>
      ) : isError ? (
        <Card className="p-10 text-center space-y-3">
          <p className="text-sm text-destructive font-semibold">
            {isEn ? 'Failed to load coupons.' : 'কুপন লোড করা যায়নি।'}
          </p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            {isEn ? 'Retry' : 'আবার চেষ্টা করুন'}
          </Button>
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center space-y-3">
          <Tag className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="font-bold">
            {isEn ? 'No coupons found' : 'কোনো কুপন পাওয়া যায়নি'}
          </p>
          {isOwner && (
            <Button onClick={openNew} className="gap-1.5 rounded-xl">
              <Plus className="h-4 w-4" />
              {isEn ? 'Create First Coupon' : 'প্রথম কুপন বানান'}
            </Button>
          )}
        </Card>
      ) : (
        <>
          {/* Desktop Table */}
          <Card className="hidden overflow-hidden md:block shadow-soft">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-semibold">{isEn ? 'Code' : 'কোড'}</th>
                    <th className="px-4 py-3 font-semibold">{isEn ? 'Discount' : 'ছাড়'}</th>
                    <th className="px-4 py-3 font-semibold">{isEn ? 'Min Order' : 'সর্বনিম্ন অর্ডার'}</th>
                    <th className="px-4 py-3 font-semibold">{isEn ? 'Usage' : 'ব্যবহার'}</th>
                    <th className="px-4 py-3 font-semibold">{isEn ? 'Expiry' : 'মেয়াদ'}</th>
                    <th className="px-4 py-3 font-semibold">{isEn ? 'Status' : 'অবস্থা'}</th>
                    <th className="px-4 py-3 text-right font-semibold">{isEn ? 'Actions' : 'অ্যাকশন'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtered.map((c) => {
                    const st = getCouponStatus(c);
                    const pct = c.usage_limit ? Math.min(100, Math.round((c.used_count / c.usage_limit) * 100)) : 0;
                    return (
                      <tr key={c.id} className="hover:bg-muted/30 transition-colors">
                        <td className="px-4 py-3.5 font-mono font-bold">{c.code}</td>
                        <td className="px-4 py-3.5 tabular-nums font-semibold">
                          {c.type === 'percent' ? `${c.value}%` : formatBdt(c.value)}
                        </td>
                        <td className="px-4 py-3.5 tabular-nums">{formatBdt(c.min_order_bdt)}</td>
                        <td className="px-4 py-3.5 w-40">
                          <div className="flex items-center justify-between text-xs tabular-nums mb-1">
                            <span>{c.used_count} / {c.usage_limit}</span>
                            <span className="text-muted-foreground">{pct}%</span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                            <div className="h-full bg-[#D9A441] rounded-full" style={{ width: `${pct}%` }} />
                          </div>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs">{c.expiry_date}</td>
                        <td className="px-4 py-3.5">
                          <button
                            type="button"
                            disabled={!isOwner}
                            onClick={() => saveMut.mutate({ id: c.id, active: !c.active })}
                          >
                            <Badge
                              variant={
                                st === 'active' ? 'success' : st === 'expired' ? 'warning' : 'muted'
                              }
                            >
                              {st === 'active'
                                ? isEn ? 'Active' : 'সক্রিয়'
                                : st === 'expired'
                                ? isEn ? 'Expired' : 'মেয়াদ শেষ'
                                : isEn ? 'Disabled' : 'বন্ধ'}
                            </Badge>
                          </button>
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              title={isEn ? 'Usage report' : 'ব্যবহার রিপোর্ট'}
                              onClick={() => setUsageCoupon(c)}
                            >
                              <BarChart3 className="h-4 w-4 text-[#A36F0D] dark:text-[#E3B341]" />
                            </Button>
                            {isOwner && (
                              <>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8"
                                  title={isEn ? 'Edit' : 'সম্পাদনা'}
                                  onClick={() => {
                                    setFormError('');
                                    setEditing({ ...c });
                                  }}
                                >
                                  <Edit3 className="h-4 w-4" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8"
                                  title={isEn ? 'Delete' : 'মুছুন'}
                                  onClick={() => {
                                    if (confirm(isEn ? `Delete coupon ${c.code}?` : `${c.code} কুপনটি মুছে ফেলবেন?`)) {
                                      deleteMut.mutate(c.id);
                                    }
                                  }}
                                >
                                  <Trash2 className="h-4 w-4 text-destructive" />
                                </Button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile Cards */}
          <div className="grid gap-3 md:hidden">
            {filtered.map((c) => {
              const st = getCouponStatus(c);
              return (
                <Card key={c.id} className="p-4 space-y-3 shadow-soft">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-base font-bold">{c.code}</p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {c.type === 'percent' ? `${c.value}%` : formatBdt(c.value)} · Min{' '}
                        {formatBdt(c.min_order_bdt)}
                      </p>
                    </div>
                    <Badge
                      variant={st === 'active' ? 'success' : st === 'expired' ? 'warning' : 'muted'}
                    >
                      {st === 'active'
                        ? isEn ? 'Active' : 'সক্রিয়'
                        : st === 'expired'
                        ? isEn ? 'Expired' : 'মেয়াদ শেষ'
                        : isEn ? 'Disabled' : 'বন্ধ'}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>{isEn ? 'Used' : 'ব্যবহার'}: {c.used_count}/{c.usage_limit}</span>
                    <span className="font-mono">{c.expiry_date}</span>
                  </div>
                  <div className="flex gap-2 pt-1">
                    <Button variant="outline" size="sm" className="flex-1 rounded-xl" onClick={() => setUsageCoupon(c)}>
                      <BarChart3 className="h-3.5 w-3.5 mr-1" />
                      {isEn ? 'Usage' : 'রিপোর্ট'}
                    </Button>
                    {isOwner && (
                      <>
                        <Button
                          variant="outline"
                          size="sm"
                          className="rounded-xl"
                          onClick={() => {
                            setFormError('');
                            setEditing({ ...c });
                          }}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="rounded-xl text-destructive"
                          onClick={() => {
                            if (confirm(isEn ? `Delete ${c.code}?` : `${c.code} মুছবেন?`)) {
                              deleteMut.mutate(c.id);
                            }
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}

      {/* Create / Edit Modal */}
      {editing && (
        <Modal
          open
          onClose={() => setEditing(null)}
          title={
            editing.id
              ? isEn ? 'Edit Coupon' : 'কুপন সম্পাদনা'
              : isEn ? 'Create Coupon' : 'নতুন কুপন বানান'
          }
        >
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <Label>{isEn ? 'Coupon Code *' : 'কুপন কোড *'}</Label>
                <div className="flex gap-2">
                  <Input
                    value={editing.code || ''}
                    onChange={(e) => setEditing({ ...editing, code: e.target.value.toUpperCase() })}
                    placeholder="KHANDANI100"
                    className="font-mono uppercase rounded-xl"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    className="rounded-xl shrink-0"
                    onClick={() => setEditing({ ...editing, code: randomCode() })}
                  >
                    <Shuffle className="h-4 w-4 mr-1" />
                    {isEn ? 'Random' : 'র‍্যান্ডম'}
                  </Button>
                </div>
              </div>

              <div className="space-y-1">
                <Label>{isEn ? 'Discount Type' : 'ছাড়ের ধরন'}</Label>
                <select
                  value={editing.type || 'flat'}
                  onChange={(e) => setEditing({ ...editing, type: e.target.value as 'percent' | 'flat' })}
                  className="h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
                >
                  <option value="flat">{isEn ? 'Flat (৳)' : 'নির্দিষ্ট টাকা (৳)'}</option>
                  <option value="percent">{isEn ? 'Percent (%)' : 'শতাংশ (%)'}</option>
                </select>
              </div>

              <div className="space-y-1">
                <Label>{isEn ? 'Discount Value *' : 'ছাড়ের মান *'}</Label>
                <Input
                  type="number"
                  value={editing.value ?? ''}
                  onChange={(e) => setEditing({ ...editing, value: Number(e.target.value) })}
                  className="rounded-xl"
                />
              </div>

              <div className="space-y-1">
                <Label>{isEn ? 'Min Order (৳)' : 'সর্বনিম্ন অর্ডার (৳)'}</Label>
                <Input
                  type="number"
                  value={editing.min_order_bdt ?? 0}
                  onChange={(e) => setEditing({ ...editing, min_order_bdt: Number(e.target.value) })}
                  className="rounded-xl"
                />
              </div>

              <div className="space-y-1">
                <Label>{isEn ? 'Max Cap (৳)' : 'সর্বোচ্চ ছাড় সীমা (৳)'}</Label>
                <Input
                  type="number"
                  value={editing.max_discount_bdt ?? 0}
                  onChange={(e) => setEditing({ ...editing, max_discount_bdt: Number(e.target.value) })}
                  className="rounded-xl"
                />
              </div>

              <div className="space-y-1">
                <Label>{isEn ? 'Expiry Date' : 'মেয়াদ শেষ তারিখ'}</Label>
                <Input
                  type="date"
                  value={editing.expiry_date || ''}
                  onChange={(e) => setEditing({ ...editing, expiry_date: e.target.value })}
                  className="rounded-xl"
                />
              </div>

              <div className="space-y-1">
                <Label>{isEn ? 'Total Usage Limit' : 'মোট ব্যবহার সীমা'}</Label>
                <Input
                  type="number"
                  value={editing.usage_limit ?? 100}
                  onChange={(e) => setEditing({ ...editing, usage_limit: Number(e.target.value) })}
                  className="rounded-xl"
                />
              </div>
            </div>

            {/* Live Preview */}
            <div className="rounded-xl border border-[#D9A441]/50 bg-accent px-4 py-2.5 text-sm font-semibold text-accent-foreground">
              {isEn
                ? `Preview: On a ৳1,000 order, customer saves ${formatBdt(previewDiscount(editing))}`
                : `প্রিভিউ: ৳1,000 অর্ডারে ছাড় ${formatBdt(previewDiscount(editing))}`}
            </div>

            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={editing.active ?? true}
                onChange={(e) => setEditing({ ...editing, active: e.target.checked })}
                className="h-4 w-4 accent-[#0B2E1F]"
              />
              {isEn ? 'Active immediately' : 'এখনই সক্রিয় রাখুন'}
            </label>

            {formError && <p className="text-xs font-semibold text-destructive">{formError}</p>}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" className="rounded-xl" onClick={() => setEditing(null)}>
                {isEn ? 'Cancel' : 'বাতিল'}
              </Button>
              <Button type="button" className="rounded-xl" disabled={saveMut.isPending} onClick={handleSave}>
                {isEn ? 'Save Coupon' : 'সংরক্ষণ করুন'}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Per-Coupon Usage Report Drawer */}
      {usageCoupon && (
        <div
          className="fixed inset-0 z-[75] flex justify-end bg-black/50"
          onClick={() => setUsageCoupon(null)}
        >
          <div
            className="animate-adm-in flex h-full w-full max-w-md flex-col border-l border-border bg-card shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex h-16 items-center justify-between border-b border-border px-5">
              <div>
                <h2 className="font-mono text-base font-bold">{usageCoupon.code}</h2>
                <p className="text-xs text-muted-foreground">
                  {isEn ? 'Usage Report' : 'ব্যবহার রিপোর্ট'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUsageCoupon(null)}
                className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {(() => {
                const usedOrders = usageOrdersFor(usageCoupon.code);
                const rev = usedOrders.reduce((s, o) => s + o.total, 0);
                const disc = usedOrders.reduce((s, o) => s + (o.discount_bdt ?? 0), 0);
                return (
                  <>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="rounded-xl border border-border bg-background p-3 text-center">
                        <p className="text-[10px] text-muted-foreground">{isEn ? 'Used' : 'ব্যবহার'}</p>
                        <p className="text-lg font-bold tabular-nums">{usageCoupon.used_count}</p>
                      </div>
                      <div className="rounded-xl border border-border bg-background p-3 text-center">
                        <p className="text-[10px] text-muted-foreground">{isEn ? 'Discount' : 'ছাড়'}</p>
                        <p className="text-lg font-bold tabular-nums text-[#A36F0D] dark:text-[#E3B341]">
                          {formatBdt(disc)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-border bg-background p-3 text-center">
                        <p className="text-[10px] text-muted-foreground">{isEn ? 'Revenue' : 'বিক্রি'}</p>
                        <p className="text-lg font-bold tabular-nums">{formatBdt(rev)}</p>
                      </div>
                    </div>

                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full rounded-xl gap-1.5"
                      onClick={() => exportUsageCsv(usageCoupon)}
                    >
                      <Download className="h-4 w-4" />
                      {isEn ? 'Export CSV' : 'CSV ডাউনলোড করুন'}
                    </Button>

                    {usedOrders.length === 0 ? (
                      <p className="py-12 text-center text-sm text-muted-foreground">
                        {isEn
                          ? 'No orders have redeemed this coupon yet.'
                          : 'এই কুপনে এখনো কোনো অর্ডার হয়নি।'}
                      </p>
                    ) : (
                      <div className="divide-y divide-border rounded-xl border border-border">
                        {usedOrders.map((o) => (
                          <button
                            key={o.id}
                            type="button"
                            onClick={() => {
                              setUsageCoupon(null);
                              navigate(`/orders?search=${encodeURIComponent(o.order_number)}`);
                            }}
                            className="flex w-full items-center justify-between p-3 text-left text-xs hover:bg-muted/50"
                          >
                            <div>
                              <p className="font-mono font-bold">{o.order_number}</p>
                              <p className="text-muted-foreground">{o.customer_name} · {o.phone}</p>
                            </div>
                            <div className="text-right tabular-nums">
                              <p className="font-bold">{formatBdt(o.total)}</p>
                              <p className="text-emerald-700 dark:text-emerald-400">
                                -{formatBdt(o.discount_bdt ?? 0)}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
