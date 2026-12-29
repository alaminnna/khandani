import type { DeliveryZoneId } from './delivery';

export interface BdDivision {
  id: string;
  name: string;
  bn_name: string;
}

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
  lat?: string;
  lon?: string;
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
  'fatullah',
  'siddhirganj',
  'sonargaon',
  'rupganj',
  'araihazar',
]);

let cachedDivisions: BdDivision[] | null = null;
let cachedDistricts: BdDistrict[] | null = null;
let cachedUpazilas: BdUpazila[] | null = null;

async function fetchTableData<T>(url: string): Promise<T[]> {
  const res = await fetch(url);
  if (!res.ok) return [];
  const raw = (await res.json()) as Array<PhpMyAdminTable<T>>;
  const table = raw.find((x) => x.type === 'table' && Array.isArray(x.data));
  return table?.data ?? [];
}

export async function loadBdDivisions(): Promise<BdDivision[]> {
  if (cachedDivisions) return cachedDivisions;
  cachedDivisions = await fetchTableData<BdDivision>('/geo/divisions.json');
  return cachedDivisions;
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

export async function searchBdPlaces(query: string) {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const [districts, upazilas] = await Promise.all([loadBdDistricts(), loadBdUpazilas()]);
  const dMap = new Map(districts.map((d) => [d.id, d]));

  const results: Array<{ label_en: string; label_bn: string; zone: DeliveryZoneId }> = [];

  for (const d of districts) {
    if (d.name.toLowerCase().includes(q) || d.bn_name.includes(query.trim())) {
      results.push({
        label_en: d.name,
        label_bn: d.bn_name,
        zone: resolveZoneFromGeo(d.name),
      });
    }
    if (results.length >= 12) break;
  }

  for (const u of upazilas) {
    if (results.length >= 16) break;
    if (u.name.toLowerCase().includes(q) || u.bn_name.includes(query.trim())) {
      const dist = dMap.get(u.district_id);
      if (!dist) continue;
      results.push({
        label_en: `${u.name}, ${dist.name}`,
        label_bn: `${u.bn_name}, ${dist.bn_name}`,
        zone: resolveZoneFromGeo(dist.name, u.name),
      });
    }
  }
  return results;
}
