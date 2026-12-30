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

interface PhpMyAdminTable<T> {
  type: string;
  data?: T[];
}

const DHAKA_SUBURB_UPAZILAS = new Set(['savar', 'keraniganj', 'dhamrai', 'dohar', 'nawabganj']);

let cachedDistricts: BdDistrict[] | null = null;
let cachedUpazilas: BdUpazila[] | null = null;
let cachedCityCorps: BdCityCorporation[] | null = null;
let cachedCityAreas: BdCityArea[] | null = null;

async function fetchTableData<T>(url: string): Promise<T[]> {
  const res = await fetch(url);
  if (!res.ok) return [];
  const raw = (await res.json()) as Array<PhpMyAdminTable<T>>;
  const table = raw.find((x) => x.type === 'table' && Array.isArray(x.data));
  return table?.data ?? [];
}

export async function loadBdDistricts(): Promise<BdDistrict[]> {
  if (cachedDistricts) return cachedDistricts;
  cachedDistricts = await fetchTableData<BdDistrict>('/geo/districts.json');
  return cachedDistricts;
}

export async function loadBdUpazilas(): Promise<BdUpazila[]> {
  if (cachedUpazilas) return cachedUpazilas;
  cachedUpazilas = await fetchTableData<BdUpazila>('/geo/upazilas.json');
  return cachedUpazilas;
}

export async function loadBdCityCorporations(): Promise<BdCityCorporation[]> {
  if (cachedCityCorps) return cachedCityCorps;
  cachedCityCorps = await fetchTableData<BdCityCorporation>('/geo/city_corporations.json');
  return cachedCityCorps;
}

export async function loadBdCityAreas(): Promise<BdCityArea[]> {
  if (cachedCityAreas) return cachedCityAreas;
  cachedCityAreas = await fetchTableData<BdCityArea>('/geo/city_areas.json');
  return cachedCityAreas;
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
