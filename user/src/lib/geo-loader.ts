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

interface BdGeoBundle {
  divisions: BdDivision[];
  districts: BdDistrict[];
  upazilas: BdUpazila[];
  city_corporations: BdCityCorporation[];
  city_areas: BdCityArea[];
}

// Strict district-scoped suburb fallback (avoids Kaliganj in Jhenaidah/Lalmonirhat/Satkhira bug)
const DHAKA_SUBURB_UPAZILAS = new Set(['savar', 'keraniganj', 'dhamrai', 'dohar', 'nawabganj']);

let cachedBundle: BdGeoBundle | null = null;
let inflightBundle: Promise<BdGeoBundle> | null = null;

/**
 * Single HTTP request for the entire Bangladesh geo dataset (divisions + districts + upazilas + city corps + areas).
 * Replaces 5 separate JSON fetches (~1.8s waterfall -> 1 cached immutable request).
 */
async function loadGeoBundle(): Promise<BdGeoBundle> {
  if (cachedBundle) return cachedBundle;
  if (inflightBundle) return inflightBundle;
  inflightBundle = (async () => {
    const res = await fetch('/geo/bd-geo.json');
    if (!res.ok) {
      return { divisions: [], districts: [], upazilas: [], city_corporations: [], city_areas: [] };
    }
    const raw = (await res.json()) as Partial<BdGeoBundle>;
    cachedBundle = {
      divisions: Array.isArray(raw.divisions) ? raw.divisions : [],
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

export async function loadBdDivisions(): Promise<BdDivision[]> {
  return (await loadGeoBundle()).divisions;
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

export async function searchBdPlaces(query: string) {
  const raw = query.trim();
  const q = raw.toLowerCase();
  if (q.length < 2) return [];
  const { divisions, districts, upazilas, city_corporations: cityCorps, city_areas: cityAreas } =
    await loadGeoBundle();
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
