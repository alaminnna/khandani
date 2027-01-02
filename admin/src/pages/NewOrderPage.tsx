import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Minus,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '@/lib/api';
import {
  calculateDeliveryQuote,
  estimateVariantWeightKg,
  type DeliveryZoneId,
} from '@/lib/delivery';
import { formatBdt } from '@/lib/utils';
import { useIsEn } from '@/stores/langStore';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, Label, Textarea } from '@/components/ui/primitives';

interface DraftLine {
  variant_id: string;
  product_name: string;
  size: string;
  sku: string;
  stock: number;
  base_price_bdt: number;
  qty: number;
  unit_price_override?: string;
  override_reason?: string;
}

const SOURCES: Array<{ id: 'phone' | 'facebook' | 'whatsapp' | 'website' | 'other'; en: string; bn: string }> = [
  { id: 'phone', en: 'Phone', bn: 'ফোন' },
  { id: 'facebook', en: 'Facebook', bn: 'ফেসবুক' },
  { id: 'whatsapp', en: 'WhatsApp', bn: 'হোয়াটসঅ্যাপ' },
  { id: 'website', en: 'Website', bn: 'ওয়েবসাইট' },
  { id: 'other', en: 'Other', bn: 'অন্যান্য' },
];

export default function NewOrderPage() {
  const isEn = useIsEn();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [sp] = useSearchParams();

  const [customerName, setCustomerName] = useState(sp.get('name') || '');
  const [phone, setPhone] = useState(sp.get('phone') || '');
  const [address, setAddress] = useState(sp.get('address') || '');
  const [area, setArea] = useState<DeliveryZoneId>(
    (sp.get('area') as DeliveryZoneId) || 'inside_dhaka'
  );
  const [source, setSource] = useState<'phone' | 'facebook' | 'whatsapp' | 'website' | 'other'>('phone');
  const [status, setStatus] = useState<'pending' | 'confirmed'>('pending');
  const [paymentMethod, setPaymentMethod] = useState<'cod' | 'paid_advance'>('cod');
  const [advancePaid, setAdvancePaid] = useState('');
  const [discountBdt, setDiscountBdt] = useState('');
  const [couponCode, setCouponCode] = useState('');
  const [deliveryOverride, setDeliveryOverride] = useState('');
  const [note, setNote] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([]);

  const prefillId = sp.get('customer_id') || '';
  const { data: prefillDetail } = useQuery({
    queryKey: ['admin-customer-prefill', prefillId],
    queryFn: () => adminApi.getCustomer(prefillId),
    enabled: Boolean(prefillId),
    staleTime: 60_000,
  });

  const { data: products = [] } = useQuery({
    queryKey: ['admin-products'],
    queryFn: adminApi.getProducts,
  });

  const { data: customersResp } = useQuery({
    queryKey: ['admin-customers', 'lookup'],
    queryFn: () => adminApi.getCustomers({ page: 1, per_page: 100 }),
  });
  const customers = customersResp?.items ?? [];

  useEffect(() => {
    if (prefillDetail?.customer) {
      setCustomerName((v) => v || prefillDetail.customer.name || '');
      setPhone((v) => v || prefillDetail.customer.phone || '');
      setAddress((v) => v || prefillDetail.customer.address || '');
      if (prefillDetail.customer.area) setArea(prefillDetail.customer.area);
    }
  }, [prefillDetail]);

  const activeVariants = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    const out: Array<{
      variant_id: string;
      product_name: string;
      product_name_bn: string;
      size: string;
      sku: string;
      price_bdt: number;
      stock: number;
    }> = [];
    for (const p of products) {
      if (p.status !== 'Active') continue;
      for (const v of p.variants || []) {
        const hay = `${p.name} ${p.name_bn || ''} ${v.size} ${v.sku}`.toLowerCase();
        if (!q || hay.includes(q)) {
          out.push({
            variant_id: v.id,
            product_name: p.name,
            product_name_bn: p.name_bn || p.name,
            size: v.size,
            sku: v.sku,
            price_bdt: v.price_bdt,
            stock: v.stock,
          });
        }
      }
    }
    return out;
  }, [products, productSearch]);

  const matchedCustomer = useMemo(() => {
    const digits = phone.replace(/[^\d]/g, '');
    if (digits.length < 11) return null;
    return customers.find((c) => c.phone.replace(/[^\d]/g, '').endsWith(digits.slice(-11))) || null;
  }, [phone, customers]);

  const addLine = (v: (typeof activeVariants)[number]) => {
    setLines((prev) => {
      const existing = prev.find((l) => l.variant_id === v.variant_id);
      if (existing) {
        return prev.map((l) =>
          l.variant_id === v.variant_id
            ? { ...l, qty: Math.min(Math.max(v.stock, 1), l.qty + 1) }
            : l
        );
      }
      return [
        ...prev,
        {
          variant_id: v.variant_id,
          product_name: isEn ? v.product_name : v.product_name_bn,
          size: v.size,
          sku: v.sku,
          stock: v.stock,
          base_price_bdt: v.price_bdt,
          qty: 1,
        },
      ];
    });
  };

  const subtotal = lines.reduce((sum, l) => {
    const override = l.unit_price_override !== undefined && l.unit_price_override.trim() !== ''
      ? Number(l.unit_price_override)
      : NaN;
    const unit = Number.isFinite(override) && override >= 0 ? override : l.base_price_bdt;
    return sum + unit * l.qty;
  }, 0);

  const rawWeightKg = lines.reduce((sum, l) => sum + estimateVariantWeightKg(l.size) * l.qty, 0);
  const quote = calculateDeliveryQuote(area, rawWeightKg || 0.5, subtotal);
  const discount = Math.max(0, Number(discountBdt) || 0);
  const deliveryCharge =
    deliveryOverride.trim() !== '' && Number.isFinite(Number(deliveryOverride))
      ? Math.max(0, Number(deliveryOverride))
      : quote.customer_charge;
  const total = Math.max(0, subtotal - discount) + deliveryCharge;

  const createMut = useMutation({
    mutationFn: () =>
      adminApi.createOrder({
        customer_name: customerName.trim(),
        phone: phone.trim(),
        address: address.trim(),
        area,
        source,
        status,
        payment_method: paymentMethod,
        advance_paid_bdt:
          paymentMethod === 'paid_advance' && Number(advancePaid) > 0
            ? Number(advancePaid)
            : undefined,
        discount_bdt: discount > 0 ? discount : undefined,
        coupon_code: couponCode.trim() || undefined,
        delivery_charge_override:
          deliveryOverride.trim() !== '' && Number.isFinite(Number(deliveryOverride))
            ? Math.max(0, Number(deliveryOverride))
            : undefined,
        note: note.trim() || undefined,
        items: lines.map((l) => {
          const override =
            l.unit_price_override !== undefined && l.unit_price_override.trim() !== ''
              ? Number(l.unit_price_override)
              : undefined;
          return {
            variant_id: l.variant_id,
            qty: l.qty,
            unit_price_override:
              override !== undefined && Number.isFinite(override) && override >= 0
                ? override
                : undefined,
            override_reason: l.override_reason?.trim() || undefined,
          };
        }),
      }),
    onSuccess: async (res) => {
      toast.success(
        isEn
          ? `Order ${res.order_number} created`
          : `অর্ডার ${res.order_number} তৈরি হয়েছে`
      );
      await qc.invalidateQueries({ queryKey: ['orders'] });
      await qc.invalidateQueries({ queryKey: ['order-counts'] });
      await qc.invalidateQueries({ queryKey: ['dashboard'] });
      await qc.invalidateQueries({ queryKey: ['admin-products'] });
      navigate(`/orders/${encodeURIComponent(res.order_number)}`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to create order');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const digits = phone.replace(/[^\d]/g, '');
    if (!customerName.trim()) {
      toast.error(isEn ? 'Enter customer name' : 'গ্রাহকের নাম দিন');
      return;
    }
    if (digits.length < 11) {
      toast.error(isEn ? 'Enter a valid 11-digit phone number' : 'সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন');
      return;
    }
    if (!address.trim()) {
      toast.error(isEn ? 'Enter delivery address' : 'ডেলিভারি ঠিকানা দিন');
      return;
    }
    if (lines.length === 0) {
      toast.error(isEn ? 'Add at least one product' : 'কমপক্ষে একটি পণ্য যোগ করুন');
      return;
    }
    createMut.mutate();
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5 pb-28 max-w-5xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to="/orders"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border hover:bg-muted"
            aria-label="Back to orders"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold">
              {isEn ? 'New Manual Order' : 'নতুন ম্যানুয়াল অর্ডার'}
            </h1>
            <p className="text-xs text-muted-foreground">
              {isEn
                ? 'Phone / Facebook / WhatsApp order entry with live stock deduction.'
                : 'ফোন / ফেসবুক / হোয়াটসঅ্যাপ অর্ডার তৈরি করুন — স্টক স্বয়ংক্রিয়ভাবে কমবে।'}
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          {/* Customer Details */}
          <Card className="p-4 sm:p-5 space-y-4">
            <h2 className="text-sm font-bold">
              {isEn ? '1. Customer & Delivery' : '১. গ্রাহক ও ঠিকানা'}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>{isEn ? 'Phone (BD) *' : 'মোবাইল নম্বর *'}</Label>
                <Input
                  type="tel"
                  inputMode="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  className="h-11"
                />
                {matchedCustomer && (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomerName(matchedCustomer.name || customerName);
                      setAddress(matchedCustomer.address || address);
                      if (
                        matchedCustomer.area === 'inside_dhaka' ||
                        matchedCustomer.area === 'dhaka_suburb' ||
                        matchedCustomer.area === 'outside_dhaka'
                      ) {
                        setArea(matchedCustomer.area);
                      }
                      toast.success(isEn ? 'Customer info autofilled' : 'গ্রাহকের তথ্য পূরণ হয়েছে');
                    }}
                    className="text-[11px] font-semibold text-[#A36F0D] dark:text-[#E3B341] hover:underline"
                  >
                    {isEn
                      ? `Use saved customer: ${matchedCustomer.name} (${matchedCustomer.order_count} orders)`
                      : `সংরক্ষিত গ্রাহক ব্যবহার করুন: ${matchedCustomer.name} (${matchedCustomer.order_count}টি অর্ডার)`}
                  </button>
                )}
              </div>
              <div className="space-y-1.5">
                <Label>{isEn ? 'Customer Name *' : 'গ্রাহকের নাম *'}</Label>
                <Input
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder={isEn ? 'Full name' : 'পূর্ণ নাম'}
                  className="h-11"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>{isEn ? 'Full Address *' : 'সম্পূর্ণ ঠিকানা *'}</Label>
              <Textarea
                required
                rows={2}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder={isEn ? 'House, road, area, district...' : 'বাসা, রোড, এলাকা, জেলা...'}
              />
            </div>
            <div className="space-y-1.5">
              <Label>{isEn ? 'Delivery Zone' : 'ডেলিভারি জোন'}</Label>
              <div className="grid grid-cols-3 gap-2">
                {(['inside_dhaka', 'dhaka_suburb', 'outside_dhaka'] as const).map((z) => (
                  <button
                    key={z}
                    type="button"
                    onClick={() => setArea(z)}
                    className={`min-h-[44px] rounded-xl border px-2 py-2 text-xs font-semibold transition-colors ${
                      area === z
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-background hover:bg-muted'
                    }`}
                  >
                    {z === 'inside_dhaka'
                      ? isEn ? 'Inside Dhaka' : 'ঢাকার ভিতরে'
                      : z === 'dhaka_suburb'
                      ? isEn ? 'Dhaka Suburb' : 'ঢাকা সাব-আর্ব'
                      : isEn ? 'Outside Dhaka' : 'ঢাকার বাইরে'}
                  </button>
                ))}
              </div>
            </div>
          </Card>

          {/* Product Picker */}
          <Card className="p-4 sm:p-5 space-y-4">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <ShoppingCart className="h-4 w-4 text-muted-foreground" />
              {isEn ? '2. Products & Variants' : '২. পণ্য ও ভ্যারিয়েন্ট'}
            </h2>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder={isEn ? 'Search product, size, SKU...' : 'পণ্য, সাইজ বা SKU খুঁজুন...'}
                className="pl-9 h-11"
              />
            </div>

            <div className="grid gap-2 sm:grid-cols-2 max-h-56 overflow-y-auto pr-1">
              {activeVariants.map((v) => (
                <button
                  key={v.variant_id}
                  type="button"
                  disabled={v.stock <= 0}
                  onClick={() => addLine(v)}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background p-2.5 text-left hover:border-[#D9A441] disabled:opacity-40"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold">
                      {isEn ? v.product_name : v.product_name_bn} — {v.size}
                    </p>
                    <p className="text-[11px] text-muted-foreground font-mono">
                      {formatBdt(v.price_bdt)} · Stock: {v.stock}
                    </p>
                  </div>
                  <Plus className="h-4 w-4 shrink-0 text-[#A36F0D] dark:text-[#E3B341]" />
                </button>
              ))}
              {activeVariants.length === 0 && (
                <p className="col-span-2 py-4 text-center text-xs text-muted-foreground">
                  {isEn ? 'No matching active variants.' : 'কোনো সক্রিয় পণ্য পাওয়া যায়নি।'}
                </p>
              )}
            </div>

            {lines.length > 0 && (
              <div className="space-y-2.5 border-t border-border pt-3">
                {lines.map((l, idx) => (
                  <div key={l.variant_id} className="rounded-xl border border-border bg-muted/25 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">
                          {l.product_name} · {l.size}
                        </p>
                        <p className="text-[11px] text-muted-foreground font-mono">
                          {l.sku} · Base {formatBdt(l.base_price_bdt)} · Stock {l.stock}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                        aria-label="Remove item"
                      >
                        <Trash2 className="h-4 w-4 text-red-500" />
                      </Button>
                    </div>
                    <div className="grid grid-cols-3 gap-2 items-center">
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="h-10 w-10"
                          onClick={() =>
                            setLines((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, qty: Math.max(1, x.qty - 1) } : x
                              )
                            )
                          }
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </Button>
                        <span className="w-8 text-center text-sm font-bold tabular-nums">{l.qty}</span>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="h-10 w-10"
                          onClick={() =>
                            setLines((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, qty: Math.min(Math.max(x.stock, 1), x.qty + 1) } : x
                              )
                            )
                          }
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                      <Input
                        type="number"
                        min={0}
                        placeholder={`৳${l.base_price_bdt}`}
                        value={l.unit_price_override ?? ''}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, unit_price_override: e.target.value } : x
                            )
                          )
                        }
                        className="h-10 text-xs"
                      />
                      <Input
                        placeholder={isEn ? 'Override reason' : 'কারণ'}
                        value={l.override_reason ?? ''}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, override_reason: e.target.value } : x
                            )
                          )
                        }
                        className="h-10 text-xs"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* Right Summary / Source Column */}
        <div className="space-y-5">
          <Card className="p-4 sm:p-5 space-y-4">
            <h2 className="text-sm font-bold">
              {isEn ? '3. Source, Payment & Status' : '৩. সোর্স, পেমেন্ট ও স্ট্যাটাস'}
            </h2>
            <div className="space-y-1.5">
              <Label>{isEn ? 'Source Channel' : 'অর্ডার সোর্স'}</Label>
              <div className="flex flex-wrap gap-1.5">
                {SOURCES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSource(s.id)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                      source === s.id
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border hover:bg-muted'
                    }`}
                  >
                    {isEn ? s.en : s.bn}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label>{isEn ? 'Initial Status' : 'শুরুর স্ট্যাটাস'}</Label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as 'pending' | 'confirmed')}
                  className="h-10 w-full rounded-lg border border-input bg-background px-2.5 text-xs font-medium"
                >
                  <option value="pending">{isEn ? 'Pending' : 'পেন্ডিং'}</option>
                  <option value="confirmed">{isEn ? 'Confirmed' : 'কনফার্মড'}</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>{isEn ? 'Payment' : 'পেমেন্ট'}</Label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as 'cod' | 'paid_advance')}
                  className="h-10 w-full rounded-lg border border-input bg-background px-2.5 text-xs font-medium"
                >
                  <option value="cod">COD</option>
                  <option value="paid_advance">{isEn ? 'Paid / Advance' : 'অগ্রিম / পেইড'}</option>
                </select>
              </div>
            </div>

            {paymentMethod === 'paid_advance' && (
              <div className="space-y-1.5">
                <Label>{isEn ? 'Advance Amount (৳)' : 'অগ্রিম পরিমাণ (৳)'}</Label>
                <Input
                  type="number"
                  min={0}
                  value={advancePaid}
                  onChange={(e) => setAdvancePaid(e.target.value)}
                  className="h-10"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label>{isEn ? 'Discount (৳)' : 'ছাড় (৳)'}</Label>
                <Input
                  type="number"
                  min={0}
                  value={discountBdt}
                  onChange={(e) => setDiscountBdt(e.target.value)}
                  className="h-10"
                />
              </div>
              <div className="space-y-1.5">
                <Label>{isEn ? 'Coupon' : 'কুপন'}</Label>
                <Input
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                  placeholder="Optional"
                  className="h-10 font-mono text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>
                {isEn
                  ? `Delivery Charge Override (auto: ${formatBdt(quote.customer_charge)})`
                  : `ডেলিভারি চার্জ (অটো: ${formatBdt(quote.customer_charge)})`}
              </Label>
              <Input
                type="number"
                min={0}
                value={deliveryOverride}
                onChange={(e) => setDeliveryOverride(e.target.value)}
                placeholder={`${quote.customer_charge}`}
                className="h-10"
              />
            </div>

            <div className="space-y-1.5">
              <Label>{isEn ? 'Order Note' : 'অর্ডার নোট'}</Label>
              <Textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={isEn ? 'Internal note or delivery instruction...' : 'নোট বা নির্দেশনা...'}
              />
            </div>

            <div className="space-y-1.5 border-t border-border pt-3 text-sm">
              <div className="flex justify-between text-muted-foreground">
                <span>{isEn ? 'Subtotal' : 'সাবটোটাল'}</span>
                <span className="tabular-nums">{formatBdt(subtotal)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>
                  {isEn ? 'Delivery' : 'ডেলিভারি'}{' '}
                  <Badge variant="muted" className="ml-1 text-[10px]">
                    {quote.billable_weight_kg} kg
                  </Badge>
                </span>
                <span className="tabular-nums">{formatBdt(deliveryCharge)}</span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <span>{isEn ? 'Discount' : 'ছাড়'}</span>
                  <span className="tabular-nums">-{formatBdt(discount)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-border pt-2 text-base font-bold">
                <span>{isEn ? 'Total' : 'সর্বমোট'}</span>
                <span className="tabular-nums">{formatBdt(total)}</span>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Sticky Bottom Save Bar (phone-first one-hand submit) */}
      <div className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-between gap-3 border-t border-border bg-card/95 px-4 py-3 backdrop-blur sm:px-6">
        <div>
          <p className="text-[11px] text-muted-foreground">{isEn ? 'Total payable' : 'সর্বমোট'}</p>
          <p className="text-lg font-extrabold tabular-nums leading-none">{formatBdt(total)}</p>
        </div>
        <Button
          type="submit"
          size="lg"
          disabled={createMut.isPending}
          className="h-11 gap-1.5 px-6"
        >
          {createMut.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <CheckCircle2 className="h-4 w-4" />
          )}
          {createMut.isPending
            ? isEn ? 'Creating...' : 'তৈরি হচ্ছে...'
            : isEn ? 'Create Order' : 'অর্ডার তৈরি করুন'}
        </Button>
      </div>
    </form>
  );
}
