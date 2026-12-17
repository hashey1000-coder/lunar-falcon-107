import { getDb } from "../db";
export * from "./wait-logic";
import { haversineKm, miles } from "../utils";
import type { Category } from "../categories";
import { hasWait, type Clinic, type ClinicWithWait, type WaitReading } from "./wait-logic";
import { STATES, type StateInfo } from "../states";

/** City pages with fewer clinics than this are noindex and left out of the sitemap. */
export const MIN_INDEXED_CITY_CLINICS = 2;

/** A reading older than this is not shown as current. */
const FRESH_WINDOW = "-2 hours";

let _all: ClinicWithWait[] | null = null;

export function getAllClinics(): ClinicWithWait[] {
  if (_all) return _all;
  _all = getDb()
    .prepare(
      `SELECT c.*, b.name AS brand_name, b.slug AS brand_slug,
              l.metric, l.status, l.wait_low, l.wait_high, l.queue_length, l.hours_text, l.wait_text, l.scraped_at,
              CASE WHEN l.scraped_at > datetime('now', '${FRESH_WINDOW}') THEN 1 ELSE 0 END AS fresh
       FROM clinics c
       LEFT JOIN brands b ON b.id = c.brand_id
       LEFT JOIN latest l ON l.clinic_id = c.id
       ORDER BY c.name`
    )
    .all() as ClinicWithWait[];
  return _all;
}

export function byCategory(cat: Category): ClinicWithWait[] {
  return getAllClinics().filter((c) => c.category === cat);
}

export function getClinicBySlug(slug: string): ClinicWithWait | null {
  return getAllClinics().find((c) => c.slug === slug) ?? null;
}

export function getClinicsByState(code: string, cat: Category = "urgent_care"): ClinicWithWait[] {
  return getAllClinics().filter((c) => c.state === code && c.category === cat);
}

export interface CityInfo {
  state: string;
  slug: string;
  name: string;
  count: number;
  withWait: number;
  lat: number;
  lng: number;
}

let _cities: CityInfo[] | null = null;

/** Cities that have at least one urgent care clinic. */
export function getCities(): CityInfo[] {
  if (_cities) return _cities;
  const map = new Map<string, CityInfo & { names: Map<string, number> }>();
  for (const c of byCategory("urgent_care")) {
    const key = `${c.state}/${c.city_slug}`;
    let e = map.get(key);
    if (!e) {
      e = { state: c.state, slug: c.city_slug, name: c.city, count: 0, withWait: 0, lat: 0, lng: 0, names: new Map() };
      map.set(key, e);
    }
    e.count++;
    if (hasWait(c)) e.withWait++;
    e.lat += c.lat;
    e.lng += c.lng;
    e.names.set(c.city, (e.names.get(c.city) ?? 0) + 1);
  }
  _cities = [...map.values()].map(({ names, ...e }) => ({
    ...e,
    name: [...names.entries()].sort((a, b) => b[1] - a[1])[0][0],
    lat: e.lat / e.count,
    lng: e.lng / e.count,
  }));
  return _cities;
}

export function getCitiesByState(code: string): CityInfo[] {
  return getCities()
    .filter((c) => c.state === code)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function getCity(code: string, slug: string): CityInfo | null {
  return getCities().find((c) => c.state === code && c.slug === slug) ?? null;
}

export function getClinicsInCity(code: string, slug: string, cat: Category = "urgent_care"): ClinicWithWait[] {
  return getAllClinics().filter((c) => c.state === code && c.city_slug === slug && c.category === cat);
}

export interface BrandInfo {
  id: string;
  name: string;
  slug: string;
  count: number;
  states: string[];
  category: Category;
}

let _brands: BrandInfo[] | null = null;

/** Brands with at least two published clinics get a page. */
export function getBrands(): BrandInfo[] {
  if (_brands) return _brands;
  const map = new Map<string, BrandInfo & { cats: Map<Category, number>; st: Set<string> }>();
  for (const c of getAllClinics()) {
    if (!c.brand_id || !c.brand_slug || !c.brand_name) continue;
    let e = map.get(c.brand_id);
    if (!e) {
      e = { id: c.brand_id, name: c.brand_name, slug: c.brand_slug, count: 0, states: [], category: c.category, cats: new Map(), st: new Set() };
      map.set(c.brand_id, e);
    }
    e.count++;
    e.st.add(c.state);
    e.cats.set(c.category, (e.cats.get(c.category) ?? 0) + 1);
  }
  _brands = [...map.values()]
    .filter((b) => b.count >= 2)
    .map(({ cats, st, ...b }) => ({
      ...b,
      states: [...st].sort(),
      category: [...cats.entries()].sort((a, b2) => b2[1] - a[1])[0][0],
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return _brands;
}

export function getBrandBySlug(slug: string): BrandInfo | null {
  return getBrands().find((b) => b.slug === slug) ?? null;
}

export function getClinicsByBrand(id: string): ClinicWithWait[] {
  return getAllClinics().filter((c) => c.brand_id === id);
}

export function getClinicReadings(clinicId: string, hours = 24): WaitReading[] {
  return getDb()
    .prepare(`SELECT * FROM wait_readings WHERE clinic_id = ? AND scraped_at >= datetime('now', ?) ORDER BY scraped_at DESC`)
    .all(clinicId, `-${hours} hours`) as WaitReading[];
}

export interface HourStat {
  hour: number;
  n: number;
  avg: number;
}

export function getHourly(clinicId: string): HourStat[] {
  return (
    getDb().prepare(`SELECT hour, n, sum_mid FROM hourly_stats WHERE clinic_id = ? ORDER BY hour`).all(clinicId) as {
      hour: number;
      n: number;
      sum_mid: number;
    }[]
  ).map((r) => ({ hour: r.hour, n: r.n, avg: r.sum_mid / r.n }));
}

export function getLatestScrapeTime(): string | null {
  const row = getDb().prepare("SELECT MAX(scraped_at) as t FROM latest").get() as { t: string | null };
  return row.t;
}

export interface SourceStatus {
  source: string;
  ran_at: string;
  ok: number;
  readings: number;
  message: string | null;
}

export function getSourceStatuses(): SourceStatus[] {
  return getDb()
    .prepare(
      `SELECT s.source, s.ran_at, s.ok, s.readings, s.message FROM scrape_runs s
       JOIN (SELECT source, MAX(id) AS id FROM scrape_runs GROUP BY source) l ON l.id = s.id`
    )
    .all() as SourceStatus[];
}

export type Near<T> = T & { distance_mi: number };

export function nearestTo<T extends { lat: number; lng: number }>(lat: number, lng: number, list: T[], limit: number, maxMi = Infinity): Near<T>[] {
  return list
    .map((o) => ({ ...o, distance_mi: miles(haversineKm(lat, lng, o.lat, o.lng)) }))
    .filter((o) => o.distance_mi <= maxMi)
    .sort((a, b) => a.distance_mi - b.distance_mi)
    .slice(0, limit);
}

/** Nearest clinics of the same category (excluding the clinic itself). */
export function getNearby(c: Clinic, limit = 6): Near<ClinicWithWait>[] {
  return nearestTo(
    c.lat,
    c.lng,
    getAllClinics().filter((o) => o.id !== c.id && o.category === c.category),
    limit
  );
}

export function statesWithClinics(cat: Category = "urgent_care"): StateInfo[] {
  return STATES.filter((s) => getClinicsByState(s.code, cat).length > 0);
}
