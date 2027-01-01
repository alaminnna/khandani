export type DeliveryZoneId = 'inside_dhaka' | 'dhaka_suburb' | 'outside_dhaka';

export interface WeightSlab {
  max_kg: number;
  customer_charge: number;
  courier_cost: number;
}

export interface ZoneRateConfig {
  id: DeliveryZoneId;
  label_en: string;
  label_bn: string;
  eta_bn: string;
  eta_en: string;
  slabs: WeightSlab[];
  extra_per_kg_customer: number;
  extra_per_kg_courier: number;
}

export interface DeliveryEngineConfig {
  packaging_weight_kg: number;
  cod_fee_pct: number;
  free_delivery_threshold_bdt: number;
  free_delivery_max_weight_kg: number;
  max_weight_per_parcel_kg: number;
  zones: Record<DeliveryZoneId, ZoneRateConfig>;
}

// Margin-safe defaults: every customer slab covers Steadfast cost + ~1% COD fee buffer
export const DEFAULT_DELIVERY_CONFIG: DeliveryEngineConfig = {
  packaging_weight_kg: 0.1,
  cod_fee_pct: 1,
  free_delivery_threshold_bdt: 3000,
  free_delivery_max_weight_kg: 5,
  max_weight_per_parcel_kg: 10,
  zones: {
    inside_dhaka: {
      id: 'inside_dhaka',
      label_en: 'Inside Dhaka City',
      label_bn: 'ঢাকার ভিতরে',
      eta_bn: '২৪ ঘণ্টা',
      eta_en: '24 hours',
      slabs: [
        { max_kg: 0.5, customer_charge: 70, courier_cost: 65 },
        { max_kg: 1, customer_charge: 85, courier_cost: 75 },
        { max_kg: 2, customer_charge: 105, courier_cost: 95 },
        { max_kg: 3, customer_charge: 125, courier_cost: 115 },
        { max_kg: 5, customer_charge: 170, courier_cost: 155 },
      ],
      extra_per_kg_customer: 25,
      extra_per_kg_courier: 20,
    },
    dhaka_suburb: {
      id: 'dhaka_suburb',
      label_en: 'Dhaka Suburb',
      label_bn: 'ঢাকার পাশের এলাকা',
      eta_bn: '২৪–৪৮ ঘণ্টা',
      eta_en: '24–48 hours',
      slabs: [
        { max_kg: 0.5, customer_charge: 115, courier_cost: 105 },
        { max_kg: 1, customer_charge: 115, courier_cost: 105 },
        { max_kg: 2, customer_charge: 135, courier_cost: 125 },
        { max_kg: 3, customer_charge: 155, courier_cost: 145 },
        { max_kg: 5, customer_charge: 200, courier_cost: 185 },
      ],
      extra_per_kg_customer: 25,
      extra_per_kg_courier: 20,
    },
    outside_dhaka: {
      id: 'outside_dhaka',
      label_en: 'Outside Dhaka',
      label_bn: 'ঢাকার বাইরে',
      eta_bn: '৪৮–৭২ ঘণ্টা',
      eta_en: '48–72 hours',
      slabs: [
        { max_kg: 0.5, customer_charge: 125, courier_cost: 115 },
        { max_kg: 1, customer_charge: 145, courier_cost: 135 },
        { max_kg: 2, customer_charge: 165, courier_cost: 155 },
        { max_kg: 3, customer_charge: 185, courier_cost: 175 },
        { max_kg: 5, customer_charge: 230, courier_cost: 215 },
      ],
      extra_per_kg_customer: 25,
      extra_per_kg_courier: 20,
    },
  },
};

export interface GeoPlace {
  name_en: string;
  name_bn: string;
  zone: DeliveryZoneId;
}

export const BD_GEO_PLACES: GeoPlace[] = [
  { name_en: 'Dhanmondi', name_bn: 'ধানমন্ডি', zone: 'inside_dhaka' },
  { name_en: 'Mirpur', name_bn: 'মিরপুর', zone: 'inside_dhaka' },
  { name_en: 'Uttara', name_bn: 'উত্তরা', zone: 'inside_dhaka' },
  { name_en: 'Banani', name_bn: 'বনানী', zone: 'inside_dhaka' },
  { name_en: 'Gulshan', name_bn: 'গুলশান', zone: 'inside_dhaka' },
  { name_en: 'Mohammadpur', name_bn: 'মোহাম্মদপুর', zone: 'inside_dhaka' },
  { name_en: 'Motijheel', name_bn: 'মতিঝিল', zone: 'inside_dhaka' },
  { name_en: 'Badda', name_bn: 'বাড্ডা', zone: 'inside_dhaka' },
  { name_en: 'Savar', name_bn: 'সাভার', zone: 'dhaka_suburb' },
  { name_en: 'Ashulia', name_bn: 'আশুলিয়া', zone: 'dhaka_suburb' },
  { name_en: 'Keraniganj', name_bn: 'কেরানীগঞ্জ', zone: 'dhaka_suburb' },
  { name_en: 'Gazipur', name_bn: 'গাজীপুর', zone: 'dhaka_suburb' },
  { name_en: 'Tongi', name_bn: 'টঙ্গী', zone: 'dhaka_suburb' },
  { name_en: 'Narayanganj', name_bn: 'নারায়ণগঞ্জ', zone: 'dhaka_suburb' },
  { name_en: 'Chattogram', name_bn: 'চট্টগ্রাম', zone: 'outside_dhaka' },
  { name_en: 'Sylhet', name_bn: 'সিলেট', zone: 'outside_dhaka' },
  { name_en: 'Rajshahi', name_bn: 'রাজশাহী', zone: 'outside_dhaka' },
  { name_en: 'Khulna', name_bn: 'খুলনা', zone: 'outside_dhaka' },
  { name_en: 'Bogura', name_bn: 'বগুড়া', zone: 'outside_dhaka' },
  { name_en: 'Rangpur', name_bn: 'রংপুর', zone: 'outside_dhaka' },
  { name_en: 'Barishal', name_bn: 'বরিশাল', zone: 'outside_dhaka' },
  { name_en: 'Mymensingh', name_bn: 'ময়মনসিংহ', zone: 'outside_dhaka' },
  { name_en: 'Cumilla', name_bn: 'কুমিল্লা', zone: 'outside_dhaka' },
  { name_en: 'Noakhali', name_bn: 'নোয়াখালী', zone: 'outside_dhaka' },
  { name_en: 'Coxs Bazar', name_bn: 'কক্সবাজার', zone: 'outside_dhaka' },
  { name_en: 'Jessore', name_bn: 'যশোর', zone: 'outside_dhaka' },
];

export function resolveZoneByQuery(query: string): GeoPlace | null {
  const raw = query.trim();
  const q = raw.toLowerCase();
  if (!q) return null;
  return (
    BD_GEO_PLACES.find(
      (p) =>
        p.name_en.toLowerCase() === q ||
        p.name_bn === raw
    ) ||
    BD_GEO_PLACES.find(
      (p) =>
        p.name_en.toLowerCase().includes(q) ||
        q.includes(p.name_en.toLowerCase()) ||
        p.name_bn.includes(raw) ||
        raw.includes(p.name_bn)
    ) ||
    null
  );
}

export function estimateVariantWeightKg(size: string): number {
  const s = size.trim().toLowerCase();
  const num = parseFloat(s);
  if (Number.isNaN(num)) return 0.5;
  if (s.includes('l') && !s.includes('ml')) return Number((num * 0.92).toFixed(2));
  if (s.includes('ml')) return Number(((num / 1000) * 0.92).toFixed(2));
  if (s.includes('kg')) return num;
  if (s.includes('g')) return Number((num / 1000).toFixed(2));
  return 0.5;
}

export interface DeliveryQuote {
  zone: DeliveryZoneId;
  zone_label_bn: string;
  zone_label_en: string;
  eta_bn: string;
  eta_en: string;
  billable_weight_kg: number;
  slab_label: string;
  customer_charge: number;
  courier_cost: number;
  cod_fee: number;
  net_margin: number;
  is_free: boolean;
  is_partial_free: boolean;
  is_loss: boolean;
  split_parcel_warning: boolean;
}

export function calculateDeliveryQuote(
  zoneId: DeliveryZoneId,
  rawWeightKg: number,
  orderSubtotal: number,
  cfg: DeliveryEngineConfig = DEFAULT_DELIVERY_CONFIG
): DeliveryQuote {
  const zone = cfg.zones[zoneId];
  const totalWeight = Math.max(0.1, Number((rawWeightKg + cfg.packaging_weight_kg).toFixed(2)));
  const sorted = [...zone.slabs].sort((a, b) => a.max_kg - b.max_kg);
  const matched = sorted.find((s) => totalWeight <= s.max_kg);

  let cust = 0;
  let cost = 0;
  let slabLabel = '';

  if (matched) {
    cust = matched.customer_charge;
    cost = matched.courier_cost;
    slabLabel = `${matched.max_kg} kg`;
  } else {
    const last = sorted[sorted.length - 1];
    const extraKg = Math.ceil(totalWeight - last.max_kg);
    cust = last.customer_charge + extraKg * zone.extra_per_kg_customer;
    cost = last.courier_cost + extraKg * zone.extra_per_kg_courier;
    slabLabel = `${Math.ceil(totalWeight)} kg`;
  }

  const meetsFreeThreshold =
    cfg.free_delivery_threshold_bdt > 0 && orderSubtotal >= cfg.free_delivery_threshold_bdt;
  const maxFreeKg = cfg.free_delivery_max_weight_kg ?? 5;

  let finalCustomerCharge = cust;
  let isFree = false;
  let isPartialFree = false;

  if (meetsFreeThreshold) {
    if (totalWeight <= maxFreeKg) {
      finalCustomerCharge = 0;
      isFree = true;
    } else {
      // Free up to 5kg cap; above cap, charge extra-kg customer rate
      const excessKg = Math.ceil(totalWeight - maxFreeKg);
      finalCustomerCharge = excessKg * zone.extra_per_kg_customer;
      isPartialFree = true;
    }
  }

  const codFee = Math.round((orderSubtotal * cfg.cod_fee_pct) / 100);
  const netMargin = finalCustomerCharge - cost - codFee;

  return {
    zone: zoneId,
    zone_label_bn: zone.label_bn,
    zone_label_en: zone.label_en,
    eta_bn: zone.eta_bn,
    eta_en: zone.eta_en,
    billable_weight_kg: totalWeight,
    slab_label: slabLabel,
    customer_charge: finalCustomerCharge,
    courier_cost: cost,
    cod_fee: codFee,
    net_margin: netMargin,
    is_free: isFree,
    is_partial_free: isPartialFree,
    is_loss: netMargin < 0,
    split_parcel_warning: totalWeight > cfg.max_weight_per_parcel_kg,
  };
}
