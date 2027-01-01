'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  CheckCircle2,
  ChevronDown,
  Loader2,
  LocateFixed,
  MapPin,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  Tag,
  Truck,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import type { DeliveryArea, Product, PublicSettings } from '@/lib/types';
import { createOrder, validateCoupon } from '@/lib/api-client';
import { assetUrl, cn, formatBdt, isValidBdPhone } from '@/lib/utils';
import {
  calculateDeliveryQuote,
  estimateVariantWeightKg,
  type DeliveryZoneId,
} from '@/lib/delivery';
import {
  loadBdCityAreas,
  loadBdCityCorporations,
  loadBdDistricts,
  loadBdDivisions,
  loadBdUpazilas,
  resolveZoneFromGeo,
  type BdCityArea,
  type BdCityCorporation,
  type BdDistrict,
  type BdDivision,
  type BdUpazila,
} from '@/lib/geo-loader';
import { useCartStore } from '@/stores/cartStore';
import { useLangStore } from '@/stores/langStore';
import { trackEvent } from '@/lib/tracking';
import {
  AnimatedReceiptPrinter,
  type ReceiptSnapshot,
} from '@/components/AnimatedReceiptPrinter';

interface SelectedLocation {
  label_bn: string;
  label_en: string;
  zone: DeliveryZoneId;
  division_id?: string;
  district_id?: string;
  upazila_id?: string;
  district_name?: string;
  upazila_name?: string;
}

const SAVED_AREA_KEY = 'kf_selected_area_v2';

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
function toBnDigits(value: string | number): string {
  return String(value).replace(/\d/g, (d) => BN_DIGITS[Number(d)]);
}

function fmtPrice(amount: number, isEn: boolean): string {
  const s = formatBdt(amount);
  return isEn ? s : toBnDigits(s);
}

function fmtWeight(kg: number, isEn: boolean): string {
  return isEn ? `${kg} kg` : `${toBnDigits(kg)} কেজি`;
}

function highlightMatch(text: string, query: string) {
  const q = query.trim();
  if (!q) return text;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="rounded bg-[#0B2E1F]/15 px-0.5 text-[#0B2E1F] font-bold">
        {text.slice(idx, idx + q.length)}
      </mark>
      {text.slice(idx + q.length)}
    </>
  );
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function requestLocation(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('NOT_SUPPORTED'));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 8000,
      maximumAge: 60000,
    });
  });
}

export function SimpleOrderClient({
  products,
  settings,
}: {
  products: Product[];
  settings: PublicSettings;
}) {
  const lang = useLangStore((s) => s.lang);
  const isEn = lang === 'en';
  const sp = useSearchParams();
  const directSlug = sp.get('product');
  const directVariantParam = sp.get('variant');
  const { items: cartItems, clearCart } = useCartStore();

  const directProduct = directSlug ? products.find((p) => p.slug === directSlug) || null : null;
  const [selectedVariantId, setSelectedVariantId] = useState(directVariantParam || '');
  const [qty, setQty] = useState(1);

  useEffect(() => {
    if (directProduct) {
      const found = directProduct.variants.find((v) => v.id === directVariantParam);
      setSelectedVariantId(found?.id || directProduct.variants[0]?.id || '');
    }
  }, [directProduct, directVariantParam]);

  const directVariant = directProduct
    ? directProduct.variants.find((v) => v.id === selectedVariantId) ?? directProduct.variants[0]
    : null;
  const isDirect = Boolean(directProduct && directVariant);

  const lines = isDirect
    ? [
        {
          variant_id: directVariant!.id,
          product_id: directProduct!.id,
          name: directProduct!.name,
          name_bn: directProduct!.name_bn,
          size: directVariant!.size,
          price_bdt: directVariant!.price_bdt,
          image: directVariant!.image || directProduct!.images[0] || '',
          qty,
        },
      ]
    : cartItems;

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');

  // Inline bangladesh-geocode state (NO modal)
  const [divisions, setDivisions] = useState<BdDivision[]>([]);
  const [districts, setDistricts] = useState<BdDistrict[]>([]);
  const [upazilas, setUpazilas] = useState<BdUpazila[]>([]);
  const [cityCorps, setCityCorps] = useState<BdCityCorporation[]>([]);
  const [cityAreas, setCityAreas] = useState<BdCityArea[]>([]);
  const [geoLoaded, setGeoLoaded] = useState(false);

  const [selectedDivisionId, setSelectedDivisionId] = useState('');
  const [selectedDistrictId, setSelectedDistrictId] = useState('');
  const [selectedUpazilaId, setSelectedUpazilaId] = useState('');
  const [selectedLocation, setSelectedLocation] = useState<SelectedLocation | null>(null);
  const [pendingIpSuggestion, setPendingIpSuggestion] = useState<SelectedLocation | null>(null);
  const [area, setArea] = useState<DeliveryArea | null>(null);
  const [areaSource, setAreaSource] = useState<'saved' | 'ip' | 'gps' | 'manual' | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchHighlight, setSearchHighlight] = useState(-1);
  const [divisionSelected, setDivisionSelected] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geoHint, setGeoHint] = useState('');
  const [geoError, setGeoError] = useState('');
  const searchWrapRef = useRef<HTMLDivElement>(null);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [printedReceipt, setPrintedReceipt] = useState<ReceiptSnapshot | null>(null);
  const [couponOpen, setCouponOpen] = useState(false);
  const [couponCode, setCouponCode] = useState('');
  const [couponErr, setCouponErr] = useState('');
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discount: number } | null>(null);

  // Close search dropdown when clicking outside
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // Load bangladesh-geocode JSONs (cached in memory)
  useEffect(() => {
    let active = true;
    Promise.all([
      loadBdDivisions(),
      loadBdDistricts(),
      loadBdUpazilas(),
      loadBdCityCorporations(),
      loadBdCityAreas(),
    ])
      .then(([div, dist, upa, ccs, areas]) => {
        if (!active) return;
        setDivisions(div);
        setDistricts(dist);
        setUpazilas(upa);
        setCityCorps(ccs);
        setCityAreas(areas);
        setGeoLoaded(true);

        // Priority 1: saved area from localStorage
        let restored = false;
        try {
          const raw = localStorage.getItem(SAVED_AREA_KEY);
          if (raw) {
            const saved = JSON.parse(raw) as SelectedLocation;
            if (saved && saved.zone && saved.district_id) {
              setSelectedDivisionId(saved.division_id || '');
              setSelectedDistrictId(saved.district_id || '');
              setSelectedUpazilaId(saved.upazila_id || '');
              setSelectedLocation(saved);
              setArea(saved.zone);
              setAreaSource('saved');
              restored = true;
            }
          }
        } catch {
          // ignore storage error
        }

        // If no saved area, keep initial state EMPTY (no silent auto-select!).
        // Only fetch an optional IP suggestion chip ("আপনার এলাকা কি ...?" হ্যাঁ/না).
        if (!restored) {
          fetch('/api/geo/ip')
            .then((r) => r.json())
            .then((data: { ok?: boolean; city?: string }) => {
              if (!active || !data?.ok || !data.city) return;
              const q = data.city.trim().toLowerCase();
              const matchedDist = dist.find(
                (d) => d.name.toLowerCase() === q || d.name.toLowerCase().includes(q)
              );
              if (!matchedDist) return;
              const zone = resolveZoneFromGeo(matchedDist.name);
              setPendingIpSuggestion({
                label_bn: matchedDist.bn_name,
                label_en: matchedDist.name,
                zone,
                division_id: matchedDist.division_id,
                district_id: matchedDist.id,
                district_name: matchedDist.name,
              });
            })
            .catch(() => {
              // Silent skip on timeout/local IP
            });
        }
      })
      .catch(() => {
        if (active) setGeoLoaded(true);
      });

    return () => {
      active = false;
    };
  }, []);

  const persistArea = (loc: SelectedLocation) => {
    try {
      localStorage.setItem(SAVED_AREA_KEY, JSON.stringify(loc));
    } catch {
      // ignore
    }
  };

  const applyLocation = (loc: SelectedLocation, source: 'gps' | 'manual') => {
    if (loc.division_id) setSelectedDivisionId(loc.division_id);
    if (loc.district_id !== undefined) setSelectedDistrictId(loc.district_id);
    setSelectedUpazilaId(loc.upazila_id || '');
    setSelectedLocation(loc);
    setArea(loc.zone);
    setAreaSource(source);
    setErrors((p) => ({ ...p, area: '' }));
    persistArea(loc);
  };

  const divisionMap = useMemo(() => new Map(divisions.map((d) => [d.id, d])), [divisions]);
  const districtMap = useMemo(() => new Map(districts.map((d) => [d.id, d])), [districts]);

  const orderedDivisions = useMemo(() => {
    return [...divisions].sort((a, b) => {
      const aDh = a.name.toLowerCase() === 'dhaka' ? -1 : 0;
      const bDh = b.name.toLowerCase() === 'dhaka' ? -1 : 0;
      if (aDh !== bDh) return aDh - bDh;
      return isEn ? a.name.localeCompare(b.name) : a.bn_name.localeCompare(b.bn_name, 'bn');
    });
  }, [divisions, isEn]);

  const filteredDistricts = useMemo(() => {
    const base = selectedDivisionId ? districts.filter((d) => d.division_id === selectedDivisionId) : districts;
    return [...base].sort((a, b) => {
      const aDh = a.name.toLowerCase() === 'dhaka' ? -1 : 0;
      const bDh = b.name.toLowerCase() === 'dhaka' ? -1 : 0;
      if (aDh !== bDh) return aDh - bDh;
      return isEn ? a.name.localeCompare(b.name) : a.bn_name.localeCompare(b.bn_name, 'bn');
    });
  }, [districts, selectedDivisionId, isEn]);

  const filteredCityCorps = useMemo(
    () => (selectedDistrictId ? cityCorps.filter((c) => c.district_id === selectedDistrictId) : []),
    [cityCorps, selectedDistrictId]
  );

  const filteredUpazilas = useMemo(
    () => (selectedDistrictId ? upazilas.filter((u) => u.district_id === selectedDistrictId) : []),
    [upazilas, selectedDistrictId]
  );

  const searchResults = useMemo(() => {
    const raw = searchQuery.trim();
    const q = raw.toLowerCase();
    if (q.length < 2) return [];
    const out: SelectedLocation[] = [];

    // 1. City Corporation areas / thanas (Mirpur, Uttara, Dhanmondi, Agrabad, etc.)
    for (const a of cityAreas) {
      if (out.length >= 10) break;
      if (a.name.toLowerCase().includes(q) || a.bn_name.includes(raw)) {
        const d = districtMap.get(a.district_id);
        const div = divisionMap.get(a.division_id);
        if (!d || !div) continue;
        out.push({
          label_bn: `${a.bn_name}, ${d.bn_name}, ${div.bn_name} বিভাগ`,
          label_en: `${a.name}, ${d.name}, ${div.name}`,
          zone: a.zone,
          division_id: d.division_id,
          district_id: d.id,
          upazila_id: a.id,
          district_name: d.name,
          upazila_name: a.name,
        });
      }
    }

    // 2. City Corporations (all 12 official corporations)
    for (const cc of cityCorps) {
      if (out.length >= 14) break;
      if (
        cc.name.toLowerCase().includes(q) ||
        cc.bn_name.includes(raw) ||
        (cc.short_name && cc.short_name.toLowerCase().includes(q))
      ) {
        const d = districtMap.get(cc.district_id);
        const div = divisionMap.get(cc.division_id);
        if (!d || !div) continue;
        out.push({
          label_bn: `${cc.bn_name}, ${d.bn_name}, ${div.bn_name} বিভাগ`,
          label_en: `${cc.name}, ${d.name}, ${div.name}`,
          zone: cc.zone,
          division_id: d.division_id,
          district_id: d.id,
          upazila_id: cc.id,
          district_name: d.name,
          upazila_name: cc.name,
        });
      }
    }

    // 3. Districts (64)
    for (const d of districts) {
      if (out.length >= 18) break;
      if (d.name.toLowerCase().includes(q) || d.bn_name.includes(raw)) {
        const div = divisionMap.get(d.division_id);
        out.push({
          label_bn: div ? `${d.bn_name}, ${div.bn_name} বিভাগ` : d.bn_name,
          label_en: div ? `${d.name}, ${div.name}` : d.name,
          zone: resolveZoneFromGeo(d.name),
          division_id: d.division_id,
          district_id: d.id,
          district_name: d.name,
        });
      }
    }

    // 4. Upazilas (497)
    for (const u of upazilas) {
      if (out.length >= 24) break;
      if (u.name.toLowerCase().includes(q) || u.bn_name.includes(raw)) {
        const d = districtMap.get(u.district_id);
        if (!d) continue;
        const div = divisionMap.get(d.division_id);
        out.push({
          label_bn: div ? `${u.bn_name}, ${d.bn_name}, ${div.bn_name} বিভাগ` : `${u.bn_name}, ${d.bn_name}`,
          label_en: div ? `${u.name}, ${d.name}, ${div.name}` : `${u.name}, ${d.name}`,
          zone: resolveZoneFromGeo(d.name, u.name, u.zone),
          division_id: d.division_id,
          district_id: d.id,
          upazila_id: u.id,
          district_name: d.name,
          upazila_name: u.name,
        });
      }
    }
    return out;
  }, [searchQuery, districts, upazilas, cityCorps, cityAreas, districtMap, divisionMap]);

  const handleUseGps = async () => {
    setLocating(true);
    setGeoHint('');
    setGeoError('');
    try {
      const pos = await requestLocation();
      const { latitude, longitude } = pos.coords;
      const [dList, uList, aList] = await Promise.all([
        districts.length ? Promise.resolve(districts) : loadBdDistricts(),
        upazilas.length ? Promise.resolve(upazilas) : loadBdUpazilas(),
        cityAreas.length ? Promise.resolve(cityAreas) : loadBdCityAreas(),
      ]);

      // Check nearest city corporation area first (high accuracy inside Dhaka & divisional cities)
      let bestArea: BdCityArea | null = null;
      let minAreaKm = Infinity;
      for (const a of aList) {
        if (!a.lat || !a.lon) continue;
        const km = haversineKm(latitude, longitude, parseFloat(a.lat), parseFloat(a.lon));
        if (km < minAreaKm) {
          minAreaKm = km;
          bestArea = a;
        }
      }

      if (bestArea && minAreaKm <= 10) {
        const dist = dList.find((d) => d.id === bestArea!.district_id);
        const div = divisionMap.get(bestArea.division_id);
        if (dist) {
          const loc: SelectedLocation = {
            label_bn: div ? `${bestArea.bn_name}, ${dist.bn_name}, ${div.bn_name} বিভাগ` : `${bestArea.bn_name}, ${dist.bn_name}`,
            label_en: div ? `${bestArea.name}, ${dist.name}, ${div.name}` : `${bestArea.name}, ${dist.name}`,
            zone: bestArea.zone,
            division_id: dist.division_id,
            district_id: dist.id,
            upazila_id: bestArea.id,
            district_name: dist.name,
            upazila_name: bestArea.name,
          };
          applyLocation(loc, 'gps');
          setGeoHint(
            isEn ? `Location detected: ${loc.label_en}` : `লোকেশন শনাক্ত হয়েছে: ${loc.label_bn}`
          );
          return;
        }
      }

      let bestDist: BdDistrict | null = null;
      let minDist = Infinity;
      for (const d of dList) {
        const dLat = parseFloat(d.lat);
        const dLon = parseFloat(d.lon);
        if (Number.isNaN(dLat) || Number.isNaN(dLon)) continue;
        const km = haversineKm(latitude, longitude, dLat, dLon);
        if (km < minDist) {
          minDist = km;
          bestDist = d;
        }
      }

      if (!bestDist) {
        setGeoError(
          isEn
            ? 'Could not match your coordinates. Please select your district manually.'
            : 'আপনার লোকেশন থেকে জেলা শনাক্ত করা যায়নি। নিচে থেকে ম্যানুয়ালি বাছাই করুন।'
        );
        return;
      }

      // Try matching nearest upazila inside detected district if coordinates exist
      let bestUpa: BdUpazila | null = null;
      let minUpaKm = Infinity;
      for (const u of uList) {
        if (u.district_id !== bestDist.id || !u.lat || !u.lon) continue;
        const uLat = parseFloat(u.lat);
        const uLon = parseFloat(u.lon);
        if (Number.isNaN(uLat) || Number.isNaN(uLon)) continue;
        const km = haversineKm(latitude, longitude, uLat, uLon);
        if (km < minUpaKm) {
          minUpaKm = km;
          bestUpa = u;
        }
      }

      const zone = resolveZoneFromGeo(bestDist.name, bestUpa?.name, bestUpa?.zone);
      const div = divisionMap.get(bestDist.division_id);
      const loc: SelectedLocation = bestUpa
        ? {
            label_bn: div ? `${bestUpa.bn_name}, ${bestDist.bn_name}, ${div.bn_name} বিভাগ` : `${bestUpa.bn_name}, ${bestDist.bn_name}`,
            label_en: div ? `${bestUpa.name}, ${bestDist.name}, ${div.name}` : `${bestUpa.name}, ${bestDist.name}`,
            zone,
            division_id: bestDist.division_id,
            district_id: bestDist.id,
            upazila_id: bestUpa.id,
            district_name: bestDist.name,
            upazila_name: bestUpa.name,
          }
        : {
            label_bn: div ? `${bestDist.bn_name}, ${div.bn_name} বিভাগ` : bestDist.bn_name,
            label_en: div ? `${bestDist.name}, ${div.name}` : bestDist.name,
            zone,
            division_id: bestDist.division_id,
            district_id: bestDist.id,
            district_name: bestDist.name,
          };

      applyLocation(loc, 'gps');
      setGeoHint(
        isEn
          ? `Location detected: ${loc.label_en}`
          : `লোকেশন শনাক্ত হয়েছে: ${loc.label_bn}`
      );
    } catch (err) {
      const code = (err as GeolocationPositionError)?.code;
      const msg = (err as Error)?.message;
      if (msg === 'NOT_SUPPORTED') {
        setGeoError(
          isEn
            ? 'Your browser does not support GPS location. Please choose your area below.'
            : 'আপনার ব্রাউজারে লোকেশন সুবিধা নেই। নিচে থেকে এলাকা বাছাই করুন।'
        );
      } else if (code === 1) {
        setGeoError(
          isEn
            ? 'Location permission denied — please search or pick your division/district below.'
            : 'লোকেশন অনুমতি পাওয়া যায়নি — নিচে এলাকা সার্চ বা বিভাগ/জেলা বাছাই করুন।'
        );
      } else {
        setGeoError(
          isEn
            ? 'Could not detect location right now. Please select your area manually.'
            : 'এই মুহূর্তে লোকেশন পাওয়া যায়নি। নিচে থেকে এলাকা বাছাই করুন।'
        );
      }
    } finally {
      setLocating(false);
    }
  };

  const subtotal = lines.reduce((s, i) => s + i.price_bdt * i.qty, 0);
  const rawWeightKg = lines.reduce((s, i) => {
    const prod = products.find((p) => p.id === i.product_id);
    const vr = prod?.variants.find((v) => v.id === i.variant_id);
    const unitWeight =
      typeof vr?.weight_kg === 'number' && vr.weight_kg > 0
        ? vr.weight_kg
        : estimateVariantWeightKg(i.size);
    return s + unitWeight * i.qty;
  }, 0);
  const activeZoneId: DeliveryZoneId | null = selectedLocation ? selectedLocation.zone : null;
  const quote = activeZoneId ? calculateDeliveryQuote(activeZoneId, rawWeightKg, subtotal) : null;
  const isFree = quote
    ? quote.is_free
    : settings.free_delivery_threshold_bdt > 0 && subtotal >= settings.free_delivery_threshold_bdt;
  const delivery = quote ? quote.customer_charge : 0;
  const discount = appliedCoupon?.discount ?? 0;
  const total = Math.max(0, subtotal - discount) + delivery;

  const handleApplyCoupon = async () => {
    const code = couponCode.trim().toUpperCase();
    if (!code) {
      setCouponErr(isEn ? 'Enter a coupon code' : 'কুপন কোড লিখুন');
      return;
    }
    setApplyingCoupon(true);
    setCouponErr('');
    try {
      const res = await validateCoupon(code, subtotal);
      if (res.valid) {
        setAppliedCoupon({ code: res.code, discount: res.discount_bdt });
        toast.success(isEn ? `Applied ${res.code}` : `${res.code} কুপন প্রয়োগ হয়েছে`);
      } else {
        setAppliedCoupon(null);
        setCouponErr(res.message || (isEn ? 'Invalid coupon code' : 'ভুল কুপন কোড বা মেয়াদ শেষ'));
      }
    } catch {
      setCouponErr(isEn ? 'Could not validate coupon' : 'কুপন যাচাই করা যায়নি');
    } finally {
      setApplyingCoupon(false);
    }
  };
  const remainingForFree =
    settings.free_delivery_threshold_bdt > 0 && subtotal < settings.free_delivery_threshold_bdt
      ? settings.free_delivery_threshold_bdt - subtotal
      : 0;

  useEffect(() => {
    if (lines.length > 0) {
      trackEvent({ event_name: 'InitiateCheckout', value: subtotal });
    }
  }, [lines.length]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = isEn ? 'Please enter your name' : 'আপনার নাম লিখুন';
    if (!isValidBdPhone(phone))
      next.phone = isEn
        ? 'Enter a valid 11-digit BD mobile number (01XXXXXXXXX)'
        : 'সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন (01XXXXXXXXX)';
    if (!selectedLocation || !area)
      next.area = isEn
        ? 'Please select your delivery area (Division & District)'
        : 'ডেলিভারি এলাকা বেছে নিন (বিভাগ ও জেলা)';
    if (address.trim().length < 6)
      next.address = isEn
        ? 'Enter full address (House, Road, Area)'
        : 'সম্পূর্ণ ঠিকানা লিখুন (বাসা, রোড, এলাকা)';
    setErrors(next);
    if (Object.keys(next).length > 0) {
      const firstId = next.name
        ? 'ord-name'
        : next.phone
        ? 'ord-phone'
        : next.area
        ? 'ord-division'
        : 'ord-address';
      document.getElementById(firstId)?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const fullAddress = `${address.trim()} (${selectedLocation!.label_bn})`;
      const res = await createOrder({
        customer_name: name.trim(),
        phone,
        address: fullAddress,
        area: area!,
        payment_method: 'cod',
        coupon_code: appliedCoupon?.code,
        idempotency_key: `idem_${Date.now()}`,
        items: lines.map((i) => ({ variant_id: i.variant_id, qty: i.qty })),
      });
      if (!isDirect) clearCart();
      const snapshot: ReceiptSnapshot = {
        order_number: res.order_number,
        created_at: new Date().toISOString(),
        customer_name: name.trim(),
        phone,
        address: fullAddress,
        area_label_bn: selectedLocation!.label_bn,
        area_label_en: selectedLocation!.label_en,
        zone_label_bn: quote?.zone_label_bn || '',
        zone_label_en: quote?.zone_label_en || '',
        billable_weight_kg: quote?.billable_weight_kg ?? 0,
        subtotal: res.subtotal ?? subtotal,
        delivery_charge: res.delivery_charge ?? delivery,
        total: res.total,
        payment_method: 'COD',
        items: lines.map((l) => ({
          name: l.name,
          name_bn: l.name_bn,
          size: l.size,
          qty: l.qty,
          price_bdt: l.price_bdt,
        })),
      };
      try {
        sessionStorage.setItem('kf_last_order_receipt', JSON.stringify(snapshot));
        const key = `kf_purchase_fired_${res.order_number}`;
        if (!sessionStorage.getItem(key)) {
          sessionStorage.setItem(key, '1');
          trackEvent({ event_name: 'Purchase', order_id: res.order_number, value: res.total });
        }
      } catch {
        // ignore storage error
      }
      setSubmitting(false);
      // Morph the order confirm button directly into the bottom-up receipt printer!
      setPrintedReceipt(snapshot);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : isEn ? 'Order failed.' : 'অর্ডার ব্যর্থ হয়েছে।');
      setSubmitting(false);
    }
  };

  if (lines.length === 0 && !printedReceipt) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center font-bn space-y-4">
        <h1 className="text-2xl font-bold text-[#0B2E1F]">
          {isEn ? 'No product selected' : 'কোনো পণ্য নির্বাচন করা হয়নি'}
        </h1>
        <Link prefetch={false}
          href="/products"
          className="inline-block rounded-xl bg-[#0B2E1F] px-6 py-3 font-bold text-[#FBF6EC] hover:bg-[#143d2c]"
        >
          {isEn ? 'Browse Products' : 'পণ্য দেখুন'}
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:py-10 pb-28 md:pb-12">
      <div className="mb-6">
        <h1 className="font-bn text-2xl sm:text-3xl font-bold text-[#0B2E1F]">
          {isEn ? 'Simple Order Form' : 'সহজ অর্ডার ফর্ম'}
        </h1>
        <p className="font-bn text-sm text-[#5B6056]">
          {isEn
            ? 'Order in under a minute — pay Cash on Delivery'
            : 'মাত্র ১ মিনিটে অর্ডার করুন — পণ্য হাতে পেয়ে টাকা দিন'}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="grid gap-6 lg:grid-cols-5 items-start">
        <div className="space-y-5 lg:col-span-3">
          {/* ১. Product card with variant images */}
          <section className="rounded-3xl border border-[#E6DAC6] bg-[#FFFDFA] p-5 space-y-4 shadow-sm">
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0B2E1F] text-xs font-bold font-bn text-[#E3B341]">
                {isEn ? '1' : '১'}
              </span>
              <h2 className="font-bn text-base font-bold text-[#0B2E1F]">
                {isEn ? 'Your Product & Quantity' : 'আপনার পণ্য ও পরিমাণ'}
              </h2>
            </div>

            {isDirect ? (
              <div className="space-y-4">
                <div className="flex items-center gap-4">
                  <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-2xl border border-[#E6DAC6] bg-[#F3ECDD]">
                    <Image
                      src={assetUrl(directVariant!.image || directProduct!.images[0])}
                      alt={`${isEn ? directProduct!.name : directProduct!.name_bn} ${directVariant!.size}`}
                      fill
                      sizes="96px"
                      className="object-contain bg-[#F7F0DD]"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="font-bn text-lg font-bold text-[#0B2E1F]">
                      {isEn ? directProduct!.name : directProduct!.name_bn}
                    </p>
                    <p className="font-bn text-xs text-[#5B6056]">
                      {isEn ? directProduct!.name_bn : directProduct!.name}
                    </p>
                    <p className="mt-1 text-xl font-extrabold text-[#A36F0D] tabular-nums">
                      {formatBdt(directVariant!.price_bdt)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {directProduct!.variants.map((v) => {
                    const active = v.id === directVariant!.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          setSelectedVariantId(v.id);
                          setQty(1);
                        }}
                        className={cn(
                          'min-h-[48px] rounded-xl border-2 px-4 py-2 text-center transition-all',
                          active
                            ? 'border-[#0B2E1F] bg-[#F3ECDD] font-bold text-[#0B2E1F]'
                            : 'border-[#E6DAC6] bg-[#FBF6EC] text-[#0B2E1F] hover:border-[#D9A441]'
                        )}
                      >
                        <span className="block text-sm">{v.size}</span>
                        <span className="block text-[11px] text-[#5B6056] tabular-nums">
                          {formatBdt(v.price_bdt)}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between rounded-2xl bg-[#FBF6EC] border border-[#E6DAC6] p-3">
                  <span className="font-bn text-sm font-semibold text-[#0B2E1F]">
                    {isEn ? 'Quantity' : 'পরিমাণ'}
                  </span>
                  <div className="inline-flex items-center gap-1 rounded-xl border border-[#E6DAC6] bg-[#FFFDFA] p-1">
                    <button
                      type="button"
                      onClick={() => setQty((q) => Math.max(1, q - 1))}
                      className="flex h-10 w-10 items-center justify-center rounded-lg text-[#0B2E1F] hover:bg-[#F3ECDD]"
                      aria-label={isEn ? 'Decrease quantity' : 'পরিমাণ কমান'}
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="w-10 text-center font-extrabold text-[#0B2E1F] tabular-nums">{qty}</span>
                    <button
                      type="button"
                      onClick={() => setQty((q) => Math.min(directVariant!.stock || 20, q + 1))}
                      className="flex h-10 w-10 items-center justify-center rounded-lg text-[#0B2E1F] hover:bg-[#F3ECDD]"
                      aria-label={isEn ? 'Increase quantity' : 'পরিমাণ বাড়ান'}
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <ul className="divide-y divide-[#E6DAC6]">
                {lines.map((i) => (
                  <li key={i.variant_id} className="flex items-center gap-3 py-2.5 text-sm">
                    <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-[#E6DAC6] bg-[#F3ECDD]">
                      <Image
                        src={assetUrl(i.image)}
                        alt={isEn ? i.name : i.name_bn}
                        fill
                        sizes="48px"
                        className="object-contain bg-[#F7F0DD]"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-bn font-semibold text-[#0B2E1F] truncate">
                        {isEn ? i.name : i.name_bn}
                      </p>
                      <p className="text-xs text-[#5B6056]">
                        {i.size} × {i.qty}
                      </p>
                    </div>
                    <span className="font-bold text-[#0B2E1F] tabular-nums">
                      {formatBdt(i.price_bdt * i.qty)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* ২. Name + Phone ONLY */}
          <section className="rounded-3xl border border-[#E6DAC6] bg-[#FFFDFA] p-5 space-y-4 shadow-sm">
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0B2E1F] text-xs font-bold font-bn text-[#E3B341]">
                {isEn ? '2' : '২'}
              </span>
              <h2 className="font-bn text-base font-bold text-[#0B2E1F]">
                {isEn ? 'Your Details' : 'আপনার তথ্য দিন'}
              </h2>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="ord-name" className="block font-bn text-[15px] font-semibold text-[#0B2E1F]">
                  {isEn ? 'Your Name *' : 'আপনার নাম *'}
                </label>
                <input
                  id="ord-name"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (errors.name) setErrors((p) => ({ ...p, name: '' }));
                  }}
                  placeholder={isEn ? 'e.g. Tanvir Ahmed' : 'যেমন: তানভীর আহমেদ'}
                  className={cn(
                    'h-12 w-full rounded-xl border bg-[#FBF6EC] px-3.5 text-[15px] font-bn text-[#0B2E1F] placeholder:text-[#6B6F65] focus:outline-none focus:ring-2 focus:ring-[#D9A441]',
                    errors.name ? 'border-red-500' : 'border-[#E6DAC6]'
                  )}
                />
                {errors.name && <p className="font-bn text-xs text-red-600">{errors.name}</p>}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="ord-phone" className="block font-bn text-[15px] font-semibold text-[#0B2E1F]">
                  {isEn ? 'Mobile Number *' : 'মোবাইল নম্বর *'}
                </label>
                <input
                  id="ord-phone"
                  type="tel"
                  inputMode="tel"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value.replace(/[^\d]/g, '').slice(0, 11));
                    if (errors.phone) setErrors((p) => ({ ...p, phone: '' }));
                  }}
                  placeholder="017XXXXXXXX"
                  className={cn(
                    'h-12 w-full rounded-xl border bg-[#FBF6EC] px-3.5 text-[15px] font-mono text-[#0B2E1F] placeholder:text-[#6B6F65] focus:outline-none focus:ring-2 focus:ring-[#D9A441]',
                    errors.phone ? 'border-red-500' : 'border-[#E6DAC6]'
                  )}
                />
                {errors.phone && <p className="font-bn text-xs text-red-600">{errors.phone}</p>}
              </div>
            </div>
          </section>

          {/* ৩. Simple, Phone-First Delivery Area Selector (Search First + Browse + Single Confirmation Card) */}
          <section className="w-full max-w-full min-w-0 overflow-hidden box-border rounded-3xl border border-[#E6DAC6] bg-[#FFFDFA] p-4 sm:p-5 space-y-4 shadow-sm">
            {/* Heading switches cleanly after selection (no stale instruction) */}
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0B2E1F] text-sm font-bold font-bn text-[#F8F5EE]">
                {isEn ? '3' : '৩'}
              </span>
              <div className="min-w-0">
                <h2 className="font-bn text-lg font-bold text-[#0B2E1F] leading-tight">
                  {selectedLocation
                    ? isEn ? 'Your Area' : 'আপনার এলাকা'
                    : isEn ? 'Which area are you in?' : 'আপনার এলাকা কোনটা?'}
                </h2>
                {!selectedLocation && (
                  <p className="font-bn text-xs text-[#5B6056]">
                    {isEn
                      ? 'Search your area or choose your division below'
                      : 'এলাকার নাম লিখুন অথবা নিচের বিভাগ থেকে বাছুন'}
                  </p>
                )}
              </div>
            </div>

            {/* ONE merged confirmation card (no duplicate card!) */}
            {selectedLocation && quote && (
              <div className="animate-fade-up w-full min-w-0 box-border rounded-2xl border-2 border-[#0B2E1F]/25 bg-emerald-50/90 p-4 font-bn text-[#0B2E1F] space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5 text-[#0B2E1F]" />
                    <div className="min-w-0 space-y-1">
                      <p className="text-base font-bold leading-snug break-words">
                        {isEn ? selectedLocation.label_en : selectedLocation.label_bn}
                      </p>
                      <p className="text-xs sm:text-sm text-[#1E3A2F] leading-relaxed">
                        {isEn
                          ? `${quote.zone_label_en} · ${quote.eta_en} · ${fmtWeight(quote.billable_weight_kg, true)}`
                          : `${quote.zone_label_bn} · ${quote.eta_bn} · ${fmtWeight(quote.billable_weight_kg, false)}`}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-[#0B2E1F] px-3 py-1 text-xs sm:text-sm font-bold text-[#F8F5EE] tabular-nums">
                    {quote.is_free ? (isEn ? 'FREE' : 'ফ্রি') : fmtPrice(quote.customer_charge, isEn)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#0B2E1F]/10">
                  <p className="text-[11px] text-[#354B40]">
                    {quote.is_free
                      ? isEn ? 'Free delivery applied (up to 5 kg)' : 'ফ্রি ডেলিভারি প্রযোজ্য (৫ কেজি পর্যন্ত)'
                      : isEn
                        ? `Slab: up to ${quote.slab_label} (${fmtPrice(quote.customer_charge, true)})`
                        : `ওজন অনুযায়ী চার্জ (${fmtWeight(quote.billable_weight_kg, false)}) · ${fmtPrice(quote.customer_charge, false)}`}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedLocation(null);
                      setArea(null);
                      setAreaSource(null);
                      setSelectedUpazilaId('');
                      if (selectedDivisionId && selectedDistrictId) {
                        setDivisionSelected(true);
                      } else {
                        setDivisionSelected(false);
                      }
                    }}
                    className="shrink-0 min-h-[38px] rounded-xl border border-[#0B2E1F]/30 bg-white px-3.5 text-xs font-bold text-[#0B2E1F] hover:bg-[#F3ECDD] active:scale-[0.98] transition-colors"
                  >
                    {isEn ? 'Change' : 'বদলান'}
                  </button>
                </div>
              </div>
            )}

            {/* Primary Path: Search First + GPS link right underneath */}
            {!selectedLocation && !divisionSelected && (
              <div ref={searchWrapRef} className="w-full max-w-full min-w-0 space-y-2.5 animate-fade-up">
                <div className="relative w-full min-w-0">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5B6056]" />
                  <input
                    type="text"
                    role="combobox"
                    aria-expanded={searchOpen && searchResults.length > 0}
                    aria-autocomplete="list"
                    value={searchQuery}
                    onFocus={() => {
                      setSearchOpen(true);
                      setTimeout(() => {
                        searchWrapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }, 120);
                    }}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setSearchOpen(true);
                      setSearchHighlight(-1);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (searchOpen && searchHighlight >= 0) {
                          const picked = searchResults[searchHighlight];
                          if (picked) {
                            applyLocation(picked, 'manual');
                            setDivisionSelected(false);
                            setSearchQuery('');
                            setSearchOpen(false);
                            setSearchHighlight(-1);
                          }
                        }
                        return;
                      }
                      if (!searchOpen || searchResults.length === 0) return;
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setSearchHighlight((i) => (i + 1) % searchResults.length);
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setSearchHighlight((i) => (i <= 0 ? searchResults.length - 1 : i - 1));
                      } else if (e.key === 'Escape') {
                        setSearchOpen(false);
                        setSearchHighlight(-1);
                      }
                    }}
                    placeholder={
                      isEn
                        ? 'Type area name (e.g. Mirpur)'
                        : 'এলাকার নাম লিখুন (যেমন: মিরপুর)'
                    }
                    className="h-[52px] w-full max-w-full min-w-0 box-border rounded-2xl border-2 border-[#D9CFBE] bg-[#FBF6EC] pl-11 pr-11 text-base font-bn text-[#0B2E1F] placeholder:text-[#6B6F65] focus:border-[#0B2E1F] focus:outline-none focus:ring-2 focus:ring-[#0B2E1F]/20"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setSearchOpen(false);
                        setSearchHighlight(-1);
                      }}
                      aria-label={isEn ? 'Clear search' : 'সার্চ মুছুন'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-full text-[#5B6056] hover:bg-[#EAE0CA]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {/* In-flow Results List — strictly contained inside card, zero horizontal overflow */}
                {searchOpen && searchQuery.trim().length >= 2 && searchResults.length > 0 && (
                  <div
                    role="listbox"
                    className="w-full max-w-full min-w-0 box-border overflow-x-hidden overflow-y-auto max-h-72 rounded-2xl border border-[#D9CFBE] bg-[#FFFDFA] shadow-md divide-y divide-[#ECE3D4]"
                  >
                    <p className="px-3.5 py-2 text-[11px] font-bn font-semibold text-[#5B6056] bg-[#FBF6EC]">
                      {isEn
                        ? `${searchResults.length} match${searchResults.length === 1 ? '' : 'es'} found`
                        : `${toBnDigits(searchResults.length)}টি এলাকা পাওয়া গেছে`}
                    </p>
                    {searchResults.map((item, idx) => {
                      const q = calculateDeliveryQuote(item.zone, rawWeightKg, subtotal);
                      const highlighted = idx === searchHighlight;
                      const displayLabel = isEn ? item.label_en : item.label_bn;
                      return (
                        <button
                          key={`${item.district_id}-${item.upazila_id || 'd'}-${idx}`}
                          type="button"
                          role="option"
                          aria-selected={highlighted}
                          onMouseEnter={() => setSearchHighlight(idx)}
                          onClick={() => {
                            applyLocation(item, 'manual');
                            setDivisionSelected(false);
                            setSearchQuery('');
                            setSearchOpen(false);
                            setSearchHighlight(-1);
                          }}
                          className={cn(
                            'flex w-full min-w-0 max-w-full box-border items-center justify-between gap-2.5 px-3.5 py-3 text-left transition-colors',
                            highlighted ? 'bg-[#F3ECDD]' : 'hover:bg-[#F3ECDD]'
                          )}
                        >
                          <div className="flex items-start gap-2 min-w-0 flex-1">
                            <MapPin className="h-4 w-4 shrink-0 mt-0.5 text-[#0B2E1F]" />
                            <span className="font-bn text-sm font-semibold text-[#0B2E1F] leading-snug break-words min-w-0">
                              {highlightMatch(displayLabel, searchQuery)}
                            </span>
                          </div>
                          <span className="shrink-0 rounded-full bg-[#0B2E1F] px-2.5 py-0.5 text-[11px] font-bold text-[#F8F5EE] tabular-nums">
                            {q.is_free ? (isEn ? 'FREE' : 'ফ্রি') : fmtPrice(q.customer_charge, isEn)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {searchOpen && searchQuery.trim().length >= 2 && searchResults.length === 0 && (
                  <div className="w-full box-border rounded-2xl border border-[#E6DAC6] bg-[#FBF6EC] p-4 text-center space-y-2">
                    <p className="font-bn text-sm font-semibold text-[#0B2E1F]">
                      {isEn ? "Can't find your area? Call us." : 'এলাকা খুঁজে পাচ্ছেন না? কল করুন'}
                    </p>
                    <a
                      href={`tel:${settings.support_phone.replace(/\s/g, '')}`}
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#0B2E1F] px-4 text-sm font-mono font-bold text-[#F8F5EE]"
                    >
                      {settings.support_phone}
                    </a>
                  </div>
                )}

                {/* Small GPS link right under search with privacy helper text */}
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={handleUseGps}
                    disabled={locating}
                    className="inline-flex items-center gap-1.5 text-xs font-bn font-semibold text-[#0B2E1F] underline underline-offset-4 decoration-[#0B2E1F]/40 hover:decoration-[#0B2E1F] disabled:opacity-60"
                  >
                    {locating ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0B2E1F]" />
                    ) : (
                      <LocateFixed className="h-3.5 w-3.5 text-[#0B2E1F]" />
                    )}
                    {locating
                      ? isEn ? 'Finding location…' : 'খুঁজছি…'
                      : isEn ? 'Use my current location' : 'আমার অবস্থান থেকে নিন'}
                  </button>
                  <p className="font-bn text-[11px] text-[#5B6056]">
                    {isEn
                      ? 'If asked, tap Allow — used only to pick your delivery area.'
                      : 'অনুমতি চাইলে হ্যাঁ দিন, শুধু এলাকা বাছতে ব্যবহার হবে।'}
                  </p>
                </div>
              </div>
            )}

            {/* GPS status / friendly error with retry */}
            {geoHint && !selectedLocation && (
              <p className="flex items-center gap-1.5 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-bn text-emerald-900">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0B2E1F]" />
                {geoHint}
              </p>
            )}
            {geoError && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs font-bn text-red-900">
                <span>{geoError}</span>
                <button
                  type="button"
                  onClick={handleUseGps}
                  className="shrink-0 font-bold underline underline-offset-2 text-red-900"
                >
                  {isEn ? 'Try again' : 'আবার চেষ্টা করুন'}
                </button>
              </div>
            )}

            {/* Secondary Path: Divider + Division -> District -> City Corp / Upazila Pills */}
            {!searchQuery.trim() && !selectedLocation && (
              <div className="space-y-3 animate-fade-up w-full min-w-0">
                {!divisionSelected ? (
                  <div className="flex items-center gap-3 pt-1">
                    <div className="h-px flex-1 bg-[#E6DAC6]" />
                    <span className="font-bn text-xs font-semibold text-[#5B6056] shrink-0">
                      {isEn ? 'Or choose by division' : 'অথবা বিভাগ থেকে বাছুন'}
                    </span>
                    <div className="h-px flex-1 bg-[#E6DAC6]" />
                  </div>
                ) : (
                  /* Tappable Breadcrumb Path Chips */
                  <div className="flex flex-wrap items-center gap-1.5 text-xs font-bn">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDivisionId('');
                        setSelectedDistrictId('');
                        setSelectedUpazilaId('');
                        setDivisionSelected(false);
                      }}
                      className="rounded-full bg-[#F3ECDD] px-2.5 py-1 font-semibold text-[#0B2E1F] hover:bg-[#EAE0CA]"
                    >
                      {(() => {
                        const dv = divisionMap.get(selectedDivisionId);
                        if (!dv) return isEn ? 'Division' : 'বিভাগ';
                        return isEn ? dv.name : `${dv.bn_name} বিভাগ`;
                      })()}
                    </button>
                    <span className="text-[#8B9186]">›</span>
                    {selectedDistrictId ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedDistrictId('');
                            setSelectedUpazilaId('');
                          }}
                          className="rounded-full bg-[#F3ECDD] px-2.5 py-1 font-semibold text-[#0B2E1F] hover:bg-[#EAE0CA]"
                        >
                          {(() => {
                            const d = districtMap.get(selectedDistrictId);
                            if (!d) return isEn ? 'District' : 'জেলা';
                            return isEn ? d.name : `${d.bn_name} জেলা`;
                          })()}
                        </button>
                        <span className="text-[#8B9186]">›</span>
                        <span className="font-bold text-[#0B2E1F]">
                          {isEn ? 'Choose area' : 'উপজেলা বাছুন'}
                        </span>
                      </>
                    ) : (
                      <span className="font-bold text-[#0B2E1F]">
                        {isEn ? 'Choose district' : 'জেলা বাছুন'}
                      </span>
                    )}
                  </div>
                )}

                {/* Step 1: 8 Division Pills (Dhaka first) */}
                {!divisionSelected && (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {orderedDivisions.map((div) => (
                      <button
                        key={div.id}
                        type="button"
                        onClick={() => {
                          setSelectedDivisionId(div.id);
                          setDivisionSelected(true);
                          setSelectedDistrictId('');
                          setSelectedUpazilaId('');
                          setSelectedLocation(null);
                          setArea(null);
                          setAreaSource('manual');
                        }}
                        className="min-h-[50px] rounded-2xl border border-[#D9CFBE] bg-[#FBF6EC] px-3 text-[15px] font-bn font-bold text-[#0B2E1F] hover:border-[#0B2E1F] hover:bg-[#F3ECDD] active:scale-[0.98] transition-all"
                      >
                        {isEn ? div.name : div.bn_name}
                      </button>
                    ))}
                  </div>
                )}

                {/* Step 2: District Pills (Dhaka first) */}
                {divisionSelected && !selectedDistrictId && (
                  <div className="animate-fade-up grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {filteredDistricts.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => {
                          setSelectedDistrictId(d.id);
                          setSelectedUpazilaId('');
                        }}
                        className="min-h-[48px] rounded-2xl border border-[#D9CFBE] bg-[#FBF6EC] px-3 text-[15px] font-bn font-semibold text-[#0B2E1F] hover:border-[#0B2E1F] hover:bg-[#F3ECDD] active:scale-[0.98] transition-all"
                      >
                        {isEn ? d.name : d.bn_name}
                      </button>
                    ))}
                  </div>
                )}

                {/* Step 3: City Corporations FIRST (e.g. Dhaka North/South) + Upazila Pills */}
                {divisionSelected && selectedDistrictId && (
                  <div className="animate-fade-up space-y-3">
                    {filteredCityCorps.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="font-bn text-xs font-bold text-[#0B2E1F]">
                          {selectedDistrictId === '47'
                            ? isEn ? 'Dhaka City (North / South)' : 'ঢাকা শহর (উত্তর / দক্ষিণ)'
                            : isEn ? 'City Corporation' : 'সিটি কর্পোরেশন'}
                        </p>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {filteredCityCorps.map((cc) => {
                            const ccQuote = calculateDeliveryQuote(cc.zone, rawWeightKg, subtotal);
                            return (
                              <button
                                key={cc.id}
                                type="button"
                                onClick={() => {
                                  const d = districtMap.get(selectedDistrictId);
                                  const div = d ? divisionMap.get(d.division_id) : undefined;
                                  if (!d) return;
                                  setSelectedUpazilaId(cc.id);
                                  applyLocation(
                                    {
                                      label_bn: div ? `${cc.bn_name}, ${d.bn_name}, ${div.bn_name} বিভাগ` : `${cc.bn_name}, ${d.bn_name}`,
                                      label_en: div ? `${cc.name}, ${d.name}, ${div.name}` : `${cc.name}, ${d.name}`,
                                      zone: cc.zone,
                                      division_id: d.division_id,
                                      district_id: d.id,
                                      upazila_id: cc.id,
                                      district_name: d.name,
                                      upazila_name: cc.name,
                                    },
                                    'manual'
                                  );
                                }}
                                className="flex min-h-[50px] w-full min-w-0 items-center justify-between gap-2 rounded-2xl border-2 border-[#0B2E1F]/30 bg-[#F3ECDD] px-3.5 text-left text-[15px] font-bn font-bold text-[#0B2E1F] hover:border-[#0B2E1F] active:scale-[0.98] transition-all"
                              >
                                <span className="break-words min-w-0">{isEn ? cc.name : cc.bn_name}</span>
                                <span className="shrink-0 rounded-full bg-[#0B2E1F] px-2.5 py-0.5 text-[11px] font-bold text-[#F8F5EE] tabular-nums">
                                  {ccQuote.is_free ? (isEn ? 'FREE' : 'ফ্রি') : fmtPrice(ccQuote.customer_charge, isEn)}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    <div className="space-y-1.5">
                      {filteredCityCorps.length > 0 && (
                        <p className="font-bn text-xs font-bold text-[#5B6056]">
                          {isEn ? 'Upazilas' : 'উপজেলা সমূহ'}
                        </p>
                      )}
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {filteredUpazilas.map((u) => (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => {
                              const d = districtMap.get(selectedDistrictId);
                              const div = d ? divisionMap.get(d.division_id) : undefined;
                              if (!d) return;
                              setSelectedUpazilaId(u.id);
                              applyLocation(
                                {
                                  label_bn: div ? `${u.bn_name}, ${d.bn_name}, ${div.bn_name} বিভাগ` : `${u.bn_name}, ${d.bn_name}`,
                                  label_en: div ? `${u.name}, ${d.name}, ${div.name}` : `${u.name}, ${d.name}`,
                                  zone: resolveZoneFromGeo(d.name, u.name, u.zone),
                                  division_id: d.division_id,
                                  district_id: d.id,
                                  upazila_id: u.id,
                                  district_name: d.name,
                                  upazila_name: u.name,
                                },
                                'manual'
                              );
                            }}
                            className="min-h-[48px] rounded-2xl border border-[#D9CFBE] bg-[#FBF6EC] px-3 text-[15px] font-bn font-semibold text-[#0B2E1F] hover:border-[#0B2E1F] hover:bg-[#F3ECDD] active:scale-[0.98] transition-all"
                          >
                            {isEn ? u.name : u.bn_name}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {errors.area && <p className="font-bn text-xs text-red-600">{errors.area}</p>}

            {/* Plain free-delivery hint (only before selection) */}
            {!selectedLocation && (
              <p className="rounded-xl border border-[#E6DAC6] bg-[#FBF6EC] px-3.5 py-2.5 font-bn text-xs text-[#354B40]">
                {isEn
                  ? 'Free delivery on orders ৳3,000+ (up to 5 kg). Weight-based charge calculates automatically after picking your area.'
                  : '৳৩,০০০+ অর্ডারে ফ্রি ডেলিভারি (৫ কেজি পর্যন্ত)। এলাকা বাছলে ওজন অনুযায়ী সঠিক চার্জ সাথে সাথে দেখাবে।'}
              </p>
            )}

            {/* Full Address textarea with divider & house/road-only placeholder */}
            <div className="space-y-1.5 pt-3 border-t border-[#E6DAC6]">
              <label htmlFor="ord-address" className="block font-bn text-[15px] font-semibold text-[#0B2E1F]">
                {isEn ? 'House / Road / Flat *' : 'বাসা / রোড / বিস্তারিত ঠিকানা *'}
              </label>
              <textarea
                id="ord-address"
                value={address}
                onChange={(e) => {
                  setAddress(e.target.value);
                  if (errors.address) setErrors((p) => ({ ...p, address: '' }));
                }}
                placeholder={
                  isEn
                    ? 'e.g. House 12, Road 4, Block B'
                    : 'যেমন: বাড়ি ১২, রোড ৪, ব্লক বি'
                }
                className={cn(
                  'min-h-[92px] w-full box-border rounded-xl border bg-[#FBF6EC] p-3.5 text-[15px] font-bn text-[#0B2E1F] placeholder:text-[#6B6F65] focus:border-[#0B2E1F] focus:outline-none focus:ring-2 focus:ring-[#0B2E1F]/20',
                  errors.address ? 'border-red-500' : 'border-[#D9CFBE]'
                )}
              />
              {errors.address && <p className="font-bn text-xs text-red-600">{errors.address}</p>}
            </div>
          </section>
        </div>

        {/* Sticky Receipt Summary */}
        <div className="lg:col-span-2 lg:sticky lg:top-24">
          <div className="rounded-3xl border border-[#E6DAC6] bg-[#FFFDFA] p-6 shadow-md space-y-4">
            <h2 className="font-bn text-lg font-bold text-[#0B2E1F] border-b border-dashed border-[#E6DAC6] pb-3">
              {isEn ? 'Order Summary' : 'মূল্য বিবরণী'}
            </h2>
            <div className="space-y-2.5 text-[15px] font-bn">
              <div className="flex justify-between">
                <span className="text-[#5B6056]">{isEn ? 'Product Subtotal' : 'পণ্যের মূল্য'}</span>
                <span className="font-bold text-[#0B2E1F] tabular-nums">{formatBdt(subtotal)}</span>
              </div>
              {discount > 0 && appliedCoupon && (
                <div className="flex items-center justify-between text-emerald-700">
                  <span className="inline-flex items-center gap-1.5">
                    {isEn ? `Discount (${appliedCoupon.code})` : `ছাড় (${appliedCoupon.code})`}
                    <button
                      type="button"
                      onClick={() => {
                        setAppliedCoupon(null);
                        setCouponCode('');
                      }}
                      className="text-[11px] underline text-[#5B6056] hover:text-red-600"
                    >
                      {isEn ? 'Remove' : 'মুছুন'}
                    </button>
                  </span>
                  <span className="font-bold tabular-nums">-{formatBdt(discount)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="inline-flex items-center gap-1.5 text-[#5B6056]">
                  <Truck className="h-4 w-4" />
                  {isEn ? 'Delivery Charge' : 'ডেলিভারি চার্জ'}
                </span>
                <span className="font-bold text-[#0B2E1F] tabular-nums">
                  {!quote ? '—' : isFree ? (isEn ? 'FREE' : 'ফ্রি') : formatBdt(delivery)}
                </span>
              </div>
              {quote ? (
                <p className="text-[11px] text-[#5B6056]">
                  {isEn
                    ? `${quote.zone_label_en} · ${quote.billable_weight_kg}kg (${quote.slab_label} slab)`
                    : `ডেলিভারি: ${quote.zone_label_bn}, ${quote.billable_weight_kg} কেজি (${quote.slab_label} পর্যন্ত)`}
                </p>
              ) : (
                <p className="text-[11px] text-[#6B6F65]">
                  {isEn ? 'Charge calculated once area is selected' : 'এলাকা বাছলে চার্জ হিসাব হবে'}
                </p>
              )}
              {remainingForFree > 0 && (
                <p className="rounded-lg bg-[#F3ECDD] px-2.5 py-1.5 text-[11px] font-medium text-[#0B2E1F]">
                  {isEn
                    ? `Add ${formatBdt(remainingForFree)} more for FREE delivery`
                    : `আর ${formatBdt(remainingForFree)} কিনলেই ডেলিভারি ফ্রি`}
                </p>
              )}
            </div>
            <div className="flex items-baseline justify-between border-t border-dashed border-[#E6DAC6] pt-4">
              <span className="font-bn text-lg font-bold text-[#0B2E1F]">
                {isEn ? 'Total' : 'সর্বমোট'}
              </span>
              <span className="text-2xl font-extrabold text-[#A36F0D] tabular-nums">{formatBdt(total)}</span>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="hidden md:flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[#0B2E1F] font-bn text-base font-semibold text-[#FBF6EC] shadow-sm hover:bg-[#143d2c] disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-5 w-5 animate-spin" />}
              {isEn ? `Confirm Order — ${formatBdt(total)}` : `অর্ডার নিশ্চিত করুন — ${formatBdt(total)}`}
            </button>

            <p className="flex items-center justify-center gap-1.5 text-xs font-bn text-[#5B6056]">
              <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0" />
              {isEn ? 'Cash on Delivery — pay when you receive' : 'ক্যাশ অন ডেলিভারি — পণ্য হাতে পেয়ে টাকা দিন'}
            </p>

            {/* Collapsed Coupon Link (never clutters main path) */}
            <div className="border-t border-[#E6DAC6] pt-3">
              <button
                type="button"
                onClick={() => setCouponOpen((v) => !v)}
                className="flex w-full items-center justify-center gap-1.5 text-xs font-bn font-semibold text-[#5B6056] hover:text-[#A36F0D]"
              >
                <Tag className="h-3.5 w-3.5" />
                {isEn ? 'Have a coupon?' : 'কুপন আছে?'}
                <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', couponOpen && 'rotate-180')} />
              </button>
              {couponOpen && (
                <div className="mt-2.5 space-y-1.5">
                  <div className="flex gap-2">
                    <input
                      value={couponCode}
                      onChange={(e) => {
                        setCouponCode(e.target.value.toUpperCase());
                        if (couponErr) setCouponErr('');
                      }}
                      placeholder="KHANDANI100"
                      className="h-10 flex-1 rounded-xl border border-[#E6DAC6] bg-[#FBF6EC] px-3 text-xs font-mono text-[#0B2E1F] placeholder:text-[#6B6F65] focus:outline-none focus:ring-2 focus:ring-[#D9A441]"
                    />
                    <button
                      type="button"
                      disabled={applyingCoupon}
                      onClick={handleApplyCoupon}
                      className="rounded-xl border border-[#0B2E1F] bg-[#0B2E1F] px-4 text-xs font-bn font-semibold text-[#FBF6EC] hover:bg-[#143d2c] disabled:opacity-60"
                    >
                      {applyingCoupon ? '…' : isEn ? 'Apply' : 'প্রয়োগ'}
                    </button>
                  </div>
                  {couponErr && <p className="font-bn text-[11px] text-red-600">{couponErr}</p>}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Sticky Phone Confirm Bar (replaces BottomNav cleanly on /order) */}
        {!printedReceipt && (
          <div
            className="fixed bottom-0 left-0 right-0 z-[60] border-t border-[#E6DAC6] bg-[#FFFDFA] p-3 shadow-[0_-6px_24px_rgba(11,46,31,0.12)] md:hidden"
            style={{ paddingBottom: 'calc(12px + env(safe-area-inset-bottom, 0px))' }}
          >
            <button
              type="submit"
              disabled={submitting}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#0B2E1F] font-bn text-base font-semibold text-[#FBF6EC] disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-5 w-5 animate-spin" />}
              {isEn ? `Confirm Order — ${formatBdt(total)}` : `অর্ডার নিশ্চিত করুন — ${formatBdt(total)}`}
            </button>
          </div>
        )}
      </form>

      {/* In-Place Bottom-Up Receipt Printer Overlay (morphs right from the Confirm Order button) */}
      {printedReceipt && (
        <div
          className="animate-overlay-fade fixed inset-0 z-[70] flex flex-col justify-end bg-[#061A11]/72 backdrop-blur-sm px-4 pt-6 pb-5 sm:items-center sm:justify-center"
          style={{ paddingBottom: 'calc(20px + env(safe-area-inset-bottom, 0px))' }}
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Order Receipt' : 'অর্ডার রসিদ'}
        >
          <div className="w-full max-w-[380px] mx-auto space-y-3">
            <AnimatedReceiptPrinter receipt={printedReceipt} isEn={isEn} />

            <div
              className="no-print flex flex-col items-center gap-2 px-3 pt-1 animate-fade-up"
              style={{ animationDelay: '2.45s' }}
            >
              <Link prefetch={false}
                href={`/track?order_number=${encodeURIComponent(printedReceipt.order_number)}&phone=${encodeURIComponent(printedReceipt.phone || '')}`}
                className="inline-flex h-11 w-full items-center justify-center rounded-full bg-[#E3B341] font-bn text-sm font-bold text-[#0B2E1F] shadow-sm hover:bg-[#ecc25a] active:scale-[0.98] transition-colors"
              >
                {isEn ? 'Track Order' : 'অর্ডার ট্র্যাক করুন'}
              </Link>
              <Link prefetch={false}
                href="/"
                className="inline-flex h-8 items-center justify-center font-bn text-xs font-medium text-[#FBF6EC]/85 hover:text-[#E3B341] transition-colors"
              >
                {isEn ? 'Back to Home' : 'হোমে ফিরুন'}
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
