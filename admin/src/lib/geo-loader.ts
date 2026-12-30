import type { DeliveryZoneId } from './delivery';

export interface BdDistrict {
  id: string;
  division_id: string;
  name: string;
  bn_name: string;
  bbs_code?: string;
  lat: string;
  lon: string;
}

export interface BdUpazila {
  id: string;
  district_id: string;
  division_id?: string;
  name: string;
  bn_name: string;
  bbs_code?: string;
  lat?: string;
  lon?: string;
  zone?: DeliveryZoneId;
}

export interface BdCityCorporation {
  id: string;
  district_id: string;
  division_id: string;
  name: string;
  bn_name: string;
  short_name?: string;
  bbs_code?: string;
  lat?: string;
  lon?: string;
  zone: DeliveryZoneId;
}

export interface BdCityArea {
  id: string;
  city_corp_id: string;
  district_id: string;
  division_id: string;
  name: string;
  bn_name: string;
  lat?: string;
  lon?: string;
  zone: DeliveryZoneId;
}

interface BdGeoBundle {
  districts: BdDistrict[];
  upazilas: BdUpazila[];
  city_corporations: BdCityCorporation[];
  city_areas: BdCityArea[];
}

const DHAKA_SUBURB_UPAZILAS = new Set(['savar', 'keraniganj', 'dhamrai', 'dohar', 'nawabganj']);

let cachedBundle: BdGeoBundle | null = null;
let inflightBundle: Promise<BdGeoBundle> | null = null;

async function loadGeoBundle(): Promise<BdGeoBundle> {
  if (cachedBundle) return cachedBundle;
  if (inflightBundle) return inflightBundle;
  inflightBundle = (async () => {
    const res = await fetch('/geo/bd-geo.json');
    if (!res.ok) {
      return { districts: [], upazilas: [], city_corporations: [], city_areas: [] };
    }
    const raw = (await res.json()) as Partial<BdGeoBundle>;
    cachedBundle = {
      districts: Array.isArray(raw.districts) ? raw.districts : [],
      upazilas: Array.isArray(raw.upazilas) ? raw.upazilas : [],
      city_corporations: Array.isArray(raw.city_corporations) ? raw.city_corporations : [],
      city_areas: Array.isArray(raw.city_areas) ? raw.city_areas : [],
    };
    return cachedBundle;
  })();
  try {
    return await inflightBundle;
  } finally {
    inflightBundle = null;
  }
}

export async function loadBdDistricts(): Promise<BdDistrict[]> {
  return (await loadGeoBundle()).districts;
}

export async function loadBdUpazilas(): Promise<BdUpazila[]> {
  return (await loadGeoBundle()).upazilas;
}

export async function loadBdCityCorporations(): Promise<BdCityCorporation[]> {
  return (await loadGeoBundle()).city_corporations;
}

export async function loadBdCityAreas(): Promise<BdCityArea[]> {
  return (await loadGeoBundle()).city_areas;
}

export function resolveZoneFromGeo(
  districtName: string,
  upazilaOrAreaName?: string,
  explicitZone?: DeliveryZoneId
): DeliveryZoneId {
  if (explicitZone) return explicitZone;
  const d = districtName.trim().toLowerCase();
  const u = (upazilaOrAreaName || '').trim().toLowerCase();
  if (d === 'dhaka') {
    if (u && (u.includes('north city') || u.includes('south city') || u === 'dncc' || u === 'dscc')) {
      return 'inside_dhaka';
    }
    if (u && DHAKA_SUBURB_UPAZILAS.has(u)) return 'dhaka_suburb';
    return 'inside_dhaka';
  }
  if (d === 'gazipur' || d === 'narayanganj') return 'dhaka_suburb';
  return 'outside_dhaka';
}
