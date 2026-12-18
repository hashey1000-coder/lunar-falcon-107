import { BROWSER_UA } from "./clockwise";
import type { Status } from "../data/clinics";

export const CITYMD_LOCATIONS_URL = "https://www.citymd.com/locations/resource?_format=json";
export const CITYMD_WAITS_URL = "https://www.citymd.com/locations/resource/wait-time?_format=json";
export const CITYMD_TZ = "America/New_York";

export interface CityMdLocation {
  location_id: string;
  sitename: string;
  location_path: string;
  location_display_name: string;
  address: string;
  phone: string;
  temporarily_closed: boolean;
  monday: string;
  tuesday: string;
  wednesday: string;
  thursday: string;
  friday: string;
  saturday: string;
  sunday: string;
  latitude: string;
  longitude: string;
}

export const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const;

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    headers: { "User-Agent": BROWSER_UA, Accept: "application/json" },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return (await res.json()) as T;
}

export async function fetchCityMdLocations(): Promise<CityMdLocation[]> {
  const d = await getJson<{ locations: CityMdLocation[] }>(CITYMD_LOCATIONS_URL);
  if (!Array.isArray(d.locations)) throw new Error("CityMD locations: unexpected format");
  return d.locations;
}

/** location_id → posted walk-in wait in minutes. */
export async function fetchCityMdWaits(): Promise<Record<string, number>> {
  const d = await getJson<Record<string, unknown>>(CITYMD_WAITS_URL);
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(d)) {
    const n = typeof v === "number" ? v : Number(v);
    if (Number.isFinite(n)) out[k] = n;
  }
  return out;
}

/**
 * "\r\n31-11 Steinway Street\r\nAstoria, NY 11103\r\n" → parts. The last line is
 * "City, ST 12345"; every line before it is street (CityMD sometimes breaks
 * one street over two lines: "400 West 23rd\r\nStreet\r\nNew York, NY 10011").
 */
export function parseCityMdAddress(raw: string): { street: string; city: string; state: string; zip: string } | null {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return null;
  const m = lines[lines.length - 1].match(/^(.*?),?\s+([A-Z]{2}),?\s*(\d{5})/);
  if (!m) return null;
  return { street: lines.slice(0, -1).join(" "), city: m[1].trim(), state: m[2], zip: m[3] };
}

function toMinutes(t: string): number | null {
  const m = t.trim().match(/^(\d{1,2}):(\d{2})\s*([AP]M)$/i);
  if (!m) return null;
  let h = Number(m[1]) % 12;
  if (m[3].toUpperCase() === "PM") h += 12;
  return h * 60 + Number(m[2]);
}

/** Open now according to the published hours for today (America/New_York). */
export function cityMdOpenNow(loc: Pick<CityMdLocation, (typeof DAYS)[number]>, at = new Date()): boolean | null {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: CITYMD_TZ, weekday: "long", hour: "numeric", minute: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const day = parts.find((p) => p.type === "weekday")!.value.toLowerCase() as (typeof DAYS)[number];
  const now = Number(parts.find((p) => p.type === "hour")!.value) * 60 + Number(parts.find((p) => p.type === "minute")!.value);
  const hours = (loc[day] ?? "").trim();
  if (/closed/i.test(hours)) return false;
  if (/24\s*hours/i.test(hours)) return true;
  const [a, b] = hours.split(/\s*-\s*/);
  const open = a ? toMinutes(a) : null;
  const close = b ? toMinutes(b) : null;
  if (open === null || close === null) return null;
  return now >= open && now < close;
}

export function todaysHours(loc: Pick<CityMdLocation, (typeof DAYS)[number]>, at = new Date()): string | null {
  const day = new Intl.DateTimeFormat("en-US", { timeZone: CITYMD_TZ, weekday: "long" }).format(at).toLowerCase() as (typeof DAYS)[number];
  return loc[day]?.trim() || null;
}

export function cityMdStatus(loc: CityMdLocation, wait: number | undefined): Status {
  if (loc.temporarily_closed) return "closed";
  const open = cityMdOpenNow(loc);
  if (open === false) return "closed";
  if (wait === undefined) return "unavailable";
  return "open";
}
