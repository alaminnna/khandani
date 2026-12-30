import type { DeliveryZoneId } from './delivery';

export interface BdDivision {
  id: string;
  name: string;
  bn_name: string;
  bbs_code?: string;
  lat?: string;
  lon?: string;
}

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

// Strict district-scoped suburb fallback (avoids Kaliganj in Jhenaidah/Lalmonirhat/Satkhira bug)
const DHAKA_SUBURB_UPAZILAS = new Set(['savar', 'keraniganj', 'dhamrai', 'dohar', 'nawabganj']);

let cachedDivisions: BdDivision[] | null = null;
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

export async function searchBdPlaces(query: string) {
  const raw = query.trim();
  const q = raw.toLowerCase();
  if (q.length < 2) return [];
  const [divisions, districts, upazilas, cityCorps, cityAreas] = await Promise.all([
    loadBdDivisions(),
    loadBdDistricts(),
    loadBdUpazilas(),
    loadBdCityCorporations(),
    loadBdCityAreas(),
  ]);
  const divMap = new Map(divisions.map((d) => [d.id, d]));
  const dMap = new Map(districts.map((d) => [d.id, d]));

  const results: Array<{ label_en: string; label_bn: string; zone: DeliveryZoneId }> = [];

  for (const a of cityAreas) {
    if (results.length >= 10) break;
    if (a.name.toLowerCase().includes(q) || a.bn_name.includes(raw)) {
      const dist = dMap.get(a.district_id);
      const div = divMap.get(a.division_id);
      if (!dist || !div) continue;
      results.push({
        label_en: `${a.name}, ${dist.name}, ${div.name}`,
        label_bn: `${a.bn_name}, ${dist.bn_name}, ${div.bn_name} বিভাগ`,
        zone: a.zone,
      });
    }
  }

  for (const cc of cityCorps) {
    if (results.length >= 14) break;
    if (
      cc.name.toLowerCase().includes(q) ||
      cc.bn_name.includes(raw) ||
      (cc.short_name && cc.short_name.toLowerCase().includes(q))
    ) {
      const dist = dMap.get(cc.district_id);
      const div = divMap.get(cc.division_id);
      if (!dist || !div) continue;
      results.push({
        label_en: `${cc.name}, ${dist.name}, ${div.name}`,
        label_bn: `${cc.bn_name}, ${dist.bn_name}, ${div.bn_name} বিভাগ`,
        zone: cc.zone,
      });
    }
  }

  for (const d of districts) {
    if (results.length >= 18) break;
    if (d.name.toLowerCase().includes(q) || d.bn_name.includes(raw)) {
      const div = divMap.get(d.division_id);
      results.push({
        label_en: div ? `${d.name}, ${div.name}` : d.name,
        label_bn: div ? `${d.bn_name}, ${div.bn_name} বিভাগ` : d.bn_name,
        zone: resolveZoneFromGeo(d.name),
      });
    }
  }

  for (const u of upazilas) {
    if (results.length >= 24) break;
    if (u.name.toLowerCase().includes(q) || u.bn_name.includes(raw)) {
      const dist = dMap.get(u.district_id);
      if (!dist) continue;
      const div = divMap.get(dist.division_id);
      results.push({
        label_en: div ? `${u.name}, ${dist.name}, ${div.name}` : `${u.name}, ${dist.name}`,
        label_bn: div ? `${u.bn_name}, ${dist.bn_name}, ${div.bn_name} বিভাগ` : `${u.bn_name}, ${dist.bn_name}`,
        zone: resolveZoneFromGeo(dist.name, u.name, u.zone),
      });
    }
  }
  return results;
}
