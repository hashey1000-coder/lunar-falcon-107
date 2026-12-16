/**
 * Exer Urgent Care (California): its locations page
 * (https://exerurgentcare.com/exer-locations/) carries
 *   - `WP_vars.solv = {...}`: keyed by Solv location id, {post_id,
 *     location_name, waitlist_length, timestamp (Pacific)} — the number of
 *     patients in line, refreshed by the site;
 *   - one `.location-card` per location with data-pid, data-lat, data-lng,
 *     data-address, data-phone, data-url and today's hours (data-open /
 *     data-closed on the status element).
 * One request per round. The site's script words the count as "No patients
 * in line", "1 patient in line", "N patients in line", or "No longer
 * accepting patients." when the count is "closed", and shows none of it when
 * the location is closed by its hours. Metric: patients_in_line (a count, not
 * minutes).
 */
import { BROWSER_UA, decodeEntities } from "./clockwise";
import { rawDecode } from "./clockwise-api";
import type { Status } from "../data/clinics";

export const EXER_URL = "https://exerurgentcare.com/exer-locations/";
export const EXER_TZ = "America/Los_Angeles";
/** A count whose timestamp is older than this is not used. */
const STALE_MINUTES = 90;

export interface ExerSolv {
  post_id: number;
  location_name: string;
  waitlist_length: number | string | null;
  timestamp: string | null;
}

export interface ExerCard {
  pid: string;
  name: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  phone: string | null;
  url: string | null;
  zip: string | null;
  open: string | null;
  close: string | null;
}

export interface ExerPage {
  solv: Record<string, ExerSolv>;
  cards: Map<string, ExerCard>;
}

export async function fetchExerPage(): Promise<ExerPage> {
  const res = await fetch(EXER_URL, {
    headers: { "User-Agent": BROWSER_UA, Accept: "text/html,*/*" },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${EXER_URL}`);
  return parseExerPage(await res.text());
}

export function parseExerPage(html: string): ExerPage {
  const mark = "WP_vars.solv = ";
  const i = html.indexOf(mark);
  if (i < 0) throw new Error("Exer: no WP_vars.solv on the locations page");
  const solv = rawDecode(html, i + mark.length) as Record<string, ExerSolv>;
  const cards = new Map<string, ExerCard>();
  const re = /<div class="location-card location-data"([^>]*)>([\s\S]*?)(?=<div class="location-card location-data"|<\/section>|$)/g;
  for (let m; (m = re.exec(html)); ) {
    const attrs: Record<string, string> = {};
    for (const a of m[1].matchAll(/data-([\w-]+)=(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = decodeEntities(a[2] ?? a[3] ?? "");
    if (!attrs.pid || cards.has(attrs.pid)) continue;
    const st = m[2].match(/location-card__meta-status"\s+data-open="([^"]*)"\s+data-closed="([^"]*)"/);
    cards.set(attrs.pid, {
      pid: attrs.pid,
      name: attrs.name?.trim() ?? "",
      address: attrs.address?.trim() || null,
      lat: Number(attrs.lat) || null,
      lng: Number(attrs.lng) || null,
      phone: attrs.phone?.trim() || null,
      url: attrs.url || null,
      zip: attrs.zip?.trim() || null,
      open: st?.[1]?.trim() || null,
      close: st?.[2]?.trim() || null,
    });
  }
  return { solv, cards };
}

/** "18555 Ventura Boulevard, Tarzana, CA, USA" (+ data-zip) → parts. */
export function parseExerAddress(a: string | null, zip: string | null): { street: string; city: string; state: string; zip: string | null } | null {
  const parts = (a ?? "").split(",").map((p) => p.trim()).filter(Boolean);
  if (/^(USA|United States)$/i.test(parts[parts.length - 1] ?? "")) parts.pop();
  if (parts.length < 3) return null;
  const last = parts[parts.length - 1];
  const m = last.match(/^(CA|California)(?:\s+(\d{5}))?$/i);
  if (!m) return null;
  return { street: parts.slice(0, -2).join(", "), city: parts[parts.length - 2], state: "CA", zip: m[2] ?? (zip && /^\d{5}$/.test(zip) ? zip : null) };
}

function clockMinutes(t: string | null): number | null {
  const m = (t ?? "").trim().match(/^(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?$/i);
  if (!m) return null;
  let h = Number(m[1]) % 12;
  if (m[3].toLowerCase() === "p") h += 12;
  return h * 60 + Number(m[2] ?? 0);
}

function pacificNow(at: Date): { minutes: number; date: string } {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: EXER_TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "numeric", minute: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const g = (t: string) => p.find((x) => x.type === t)!.value;
  return { minutes: (Number(g("hour")) % 24) * 60 + Number(g("minute")), date: `${g("year")}-${g("month")}-${g("day")}` };
}

/** Minutes between a Pacific "YYYY-MM-DD HH:MM:SS" timestamp and now. */
function ageMinutes(ts: string | null, at: Date): number | null {
  const m = (ts ?? "").match(/^(\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2})/);
  if (!m) return null;
  const now = pacificNow(at);
  const dayDiff = (Date.parse(now.date) - Date.parse(m[1])) / 86_400_000;
  return dayDiff * 1440 + now.minutes - (Number(m[2]) * 60 + Number(m[3]));
}

export interface ExerState {
  status: Status;
  queue: number | null;
  hours: string | null;
}

export function exerTodaysHours(c: ExerCard | undefined): string | null {
  return c?.open && c?.close ? `${c.open} - ${c.close}` : null;
}

export function readExerState(s: ExerSolv, card: ExerCard | undefined, at = new Date()): ExerState {
  const hours = exerTodaysHours(card);
  const open = clockMinutes(card?.open ?? null);
  const close = clockMinutes(card?.close ?? null);
  const { minutes } = pacificNow(at);
  if (open !== null && close !== null) {
    const isOpen = close > open ? minutes >= open && minutes < close : minutes >= open || minutes < close;
    if (!isOpen) return { status: "closed", queue: null, hours };
  }
  const v = s.waitlist_length;
  if (v === "closed") return { status: "closed", queue: null, hours };
  const n = typeof v === "number" ? v : /^\d+$/.test(String(v ?? "")) ? Number(v) : null;
  const age = ageMinutes(s.timestamp, at);
  if (n === null || age === null || age > STALE_MINUTES || age < -60) return { status: "unavailable", queue: null, hours };
  return { status: "open", queue: n, hours };
}

export const exerName = (locationName: string) => `Exer Urgent Care – ${decodeEntities(locationName).replace(/\s+/g, " ").trim()}`;
