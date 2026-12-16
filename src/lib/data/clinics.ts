import { getDb } from "../db";
import { haversineKm, midpoint, miles } from "../utils";
import type { Category } from "../categories";
import { STATES, type StateInfo } from "../states";
import { clinicMetric, isCountMetric } from "../metrics";

export interface Clinic {
  id: string;
  source: string;
  source_id: string;
  name: string;
  slug: string;
  category: Category;
  brand_id: string | null;
  brand_name: string | null;
  brand_slug: string | null;
  address: string | null;
  city: string;
  city_slug: string;
  state: string;
  zip: string | null;
  phone: string | null;
  lat: number;
  lng: number;
  tz: string;
  checkin_url: string | null;
  website: string | null;
  /** JSON: { monday: "8:00AM - 8:00PM", … } where the source publishes a week (CityMD). */
  weekly_hours: string | null;
  /** The metric this clinic's readings use (metrics.ts clinicMetric). */
  wait_metric: string | null;
}

export type Status = "open" | "closed" | "unavailable" | "hidden";

export interface ClinicWithWait extends Clinic {
  metric: string | null;
  status: Status | null;
  wait_low: number | null;
  wait_high: number | null;
  queue_length: number | null;
  hours_text: string | null;
  wait_text: string | null;
  scraped_at: string | null;
  /** 1 when the latest reading is recent enough to show as current. */
  fresh: number;
}

export interface WaitReading {
  id: number;
  clinic_id: string;
  metric: string;
  status: Status;
  wait_low: number | null;
  wait_high: number | null;
  queue_length: number | null;
  hours_text: string | null;
  wait_text: string | null;
  scraped_at: string;
}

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

/**
 * Fresh reading with a published figure (clinic open and posting): a wait in
 * minutes, or for a count metric (patients in line) a head count.
 */
export function hasWait(c: ClinicWithWait): boolean {
  if (c.fresh !== 1 || c.status !== "open") return false;
  if (isCountMetric(clinicMetric(c))) return c.queue_length !== null;
  return c.wait_low !== null || c.wait_high !== null;
}

export function sortKey(c: ClinicWithWait): number {
  if (!hasWait(c)) return Number.MAX_SAFE_INTEGER;
  if (isCountMetric(clinicMetric(c))) return c.queue_length! * 1000;
  return midpoint(c.wait_low, c.wait_high)! * 1000 + (c.wait_high ?? 0);
}

/** Sort by published figure (only meaningful within one metric). */
export function byWait(a: ClinicWithWait, b: ClinicWithWait): number {
  return sortKey(a) - sortKey(b) || a.name.localeCompare(b.name);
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
