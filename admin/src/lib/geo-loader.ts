import type { DeliveryZoneId } from './delivery';

export interface BdDistrict {
  id: string;
  division_id: string;
  name: string;
  bn_name: string;
  lat: string;
  lon: string;
}

export interface BdUpazila {
  id: string;
  district_id: string;
  name: string;
  bn_name: string;
}

interface PhpMyAdminTable<T> {
  type: string;
  data?: T[];
}

const SUBURB_UPAZILA_NAMES = new Set([
  'savar',
  'keraniganj',
  'dhamrai',
  'dohar',
  'nawabganj',
  'gazipur sadar',
  'kaliakair',
  'kapasia',
  'sreepur',
  'kaliganj',
  'narayanganj sadar',
  'bandar',
  'sonargaon',
  'rupganj',
  'araihazar',
]);

let cachedDistricts: BdDistrict[] | null = null;
let cachedUpazilas: BdUpazila[] | null = null;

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

export function resolveZoneFromGeo(districtName: string, upazilaName?: string): DeliveryZoneId {
  const d = districtName.trim().toLowerCase();
  const u = (upazilaName || '').trim().toLowerCase();
  if (u && SUBURB_UPAZILA_NAMES.has(u)) return 'dhaka_suburb';
  if (d === 'gazipur' || d === 'narayanganj') return 'dhaka_suburb';
  if (d === 'dhaka') return 'inside_dhaka';
  return 'outside_dhaka';
}
