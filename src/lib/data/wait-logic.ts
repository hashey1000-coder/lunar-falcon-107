/**
 * Pure wait logic shared by server pages and client components (no database
 * access here, so it can ship to the browser for live updates).
 */
import type { Category } from "../categories";
import { clinicMetric, isCountMetric, METRIC_ORDER } from "../metrics";
import { midpoint, waitText } from "../utils";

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

/** past_closing: a wait is posted, but it would end after the clinic closes, so its minutes aren't shown. */
export type Status = "open" | "closed" | "unavailable" | "hidden" | "past_closing";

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

/** The fields the wait logic reads: enough to ship to the browser for live updates. */
export type WaitFields = Pick<
  ClinicWithWait,
  "id" | "name" | "source" | "wait_metric" | "status" | "wait_low" | "wait_high" | "queue_length" | "hours_text" | "wait_text" | "scraped_at" | "fresh"
>;

/** A clinic as listed in a table row or "best" line, trimmed for the browser. */
export type LiveRow = WaitFields & Pick<ClinicWithWait, "slug" | "address" | "city" | "state" | "tz"> & { distance_mi?: number };

const rowCache = new WeakMap<object, LiveRow>();

export function toLiveRow(c: ClinicWithWait & { distance_mi?: number }): LiveRow {
  const hit = rowCache.get(c);
  if (hit) return hit;
  const row: LiveRow = {
    id: c.id,
    name: c.name,
    slug: c.slug,
    address: c.address,
    city: c.city,
    state: c.state,
    tz: c.tz,
    source: c.source,
    wait_metric: c.wait_metric,
    status: c.status,
    wait_low: c.wait_low,
    wait_high: c.wait_high,
    queue_length: c.queue_length,
    hours_text: c.hours_text,
    wait_text: c.wait_text,
    scraped_at: c.scraped_at,
    fresh: c.fresh,
    ...(c.distance_mi !== undefined ? { distance_mi: c.distance_mi } : {}),
  };
  rowCache.set(c, row);
  return row;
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

/**
 * Fresh reading with a published figure (clinic open and posting): a wait in
 * minutes, or for a count metric (patients in line) a head count.
 */
export function hasWait(c: WaitFields): boolean {
  if (c.fresh !== 1 || c.status !== "open") return false;
  if (isCountMetric(clinicMetric(c))) return c.queue_length !== null;
  return c.wait_low !== null || c.wait_high !== null;
}

export function sortKey(c: WaitFields): number {
  if (!hasWait(c)) return Number.MAX_SAFE_INTEGER;
  if (isCountMetric(clinicMetric(c))) return c.queue_length! * 1000;
  return midpoint(c.wait_low, c.wait_high)! * 1000 + (c.wait_high ?? 0);
}

/** Sort by published figure (only meaningful within one metric). */
export function byWait(a: WaitFields, b: WaitFields): number {
  return sortKey(a) - sortKey(b) || a.name.localeCompare(b.name);
}

export function statusText(c: WaitFields): string {
  if (!c.scraped_at || !c.fresh) return "No current data";
  switch (c.status) {
    case "closed":
      return "Closed now";
    case "hidden":
      return "Wait not published";
    case "past_closing":
      return "Posted wait runs past closing";
    case "unavailable":
      return "No wait posted right now";
    default:
      return "No wait posted right now";
  }
}

/** The clinic's current figure as text: its wait, or for a count metric "3 people in line". */
export function clinicWaitText(c: WaitFields): string {
  return waitText(clinicMetric(c), c.wait_low, c.wait_high, c.wait_text, c.queue_length);
}


/** The clinic posting the best figure for each metric (never ranked across metrics). */
export function bestPerMetric<T extends WaitFields>(clinics: T[]): T[] {
  const posting = clinics.filter(hasWait);
  return METRIC_ORDER.map((m) => posting.filter((c) => clinicMetric(c) === m).sort(byWait)[0]).filter(Boolean);
}

/** How many rows per list /live/top.json carries (the homepage shows up to 12). */
export const TOP_LIMIT = 12;

/** The clinics of one metric posting now, best first: the homepage's national lists. */
export function topPosting<T extends WaitFields>(clinics: T[], m: string, n = TOP_LIMIT): T[] {
  return clinics.filter((c) => clinicMetric(c) === m && hasWait(c)).sort(byWait).slice(0, n);
}

/** /live/top.json key for a metric's longest-wait list. */
export const longestKey = (m: string) => `longest:${m}`;

/** Longest posted figures for one metric, longest first. */
export function longestPosting<T extends WaitFields>(clinics: T[], m: string, n = TOP_LIMIT): T[] {
  return clinics.filter((c) => clinicMetric(c) === m && hasWait(c)).sort((a, b) => byWait(b, a)).slice(0, n);
}
