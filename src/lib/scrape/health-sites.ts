/**
 * Health systems that post urgent care waits on their own websites (not
 * through a check-in system we read elsewhere). Metric: website_posted — the
 * wait as the system words it, shown verbatim, with minutes parsed only for
 * sorting. One page per system per round.
 *
 *  - Ohio State Wexner Medical Center: https://wexnermedical.osu.edu/urgent-care
 *    embeds `new kendo.data.DataSource({ data: [...] })` with every urgent
 *    care location (address, coordinates, phone, WaitTimeMessage such as
 *    "4 – 24 mins" or "Closed – Opens 9 a.m. today", WaitTimeLastUpdated) —
 *    the same text each location page shows in `#waitTime .waitTime__text`.
 *  - Nationwide Children's Hospital: https://www.nationwidechildrens.org/urgent-care
 *    has one card per urgent care: name, address, a Google Maps link with
 *    coordinates, phone, and an "Urgent Care Wait Time" box with the posted
 *    text ("The location is currently closed. It will open today at 3:00PM.*").
 *  - MetroHealth (Cleveland): https://www.metrohealth.org/en/medical-services/express-care/
 *    server-renders one block per Express Care location: name, address, the
 *    week's Express Care hours and an "Estimated wait time" badge ("38 min",
 *    "1 hr 11 min"). Coordinates and phone come from each location page's
 *    JSON-LD (read once, at directory build). Outside the posted hours we
 *    record the location closed whatever the badge says.
 */
import { BROWSER_UA, decodeEntities, stripTags } from "./clockwise";
import { rawDecode } from "./clockwise-api";
import { parseDuration } from "./epic";
import type { Status } from "../data/clinics";

export const OSU_URL = "https://wexnermedical.osu.edu/urgent-care";
export const OSU_BASE = "https://wexnermedical.osu.edu";
export const NCH_URL = "https://www.nationwidechildrens.org/urgent-care";
export const NCH_BASE = "https://www.nationwidechildrens.org";
export const COLUMBUS_TZ = "America/New_York";

async function getHtml(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { "User-Agent": BROWSER_UA, Accept: "text/html,*/*" },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

/** A location as one of these sites lists it. */
export interface SiteLocation {
  /** Stable key (from the location's URL path). */
  key: string;
  name: string;
  url: string | null;
  street: string | null;
  city: string;
  state: string;
  zip: string | null;
  phone: string | null;
  lat: number | null;
  lng: number | null;
  /** The posted wait text, verbatim (trimmed); null when the site posts none. */
  posted: string | null;
  /** When the site says the text was updated (ISO), when it does. */
  updatedAt: string | null;
  /** { sunday: "10 a.m. - 2 p.m.", … } when the page lists the week's hours. */
  weeklyHours?: Record<string, string> | null;
}

export interface PostedState {
  status: Status;
  low: number | null;
  high: number | null;
  text: string | null;
}

/**
 * Posted wait text → status and minutes for sorting. The text itself is what
 * we show.
 *   "4 – 24 mins"                     → 4–24
 *   "2 hrs 20 mins – 2 hrs 40 mins"   → 140–160
 *   "More than 90 minutes"            → 90–90
 *   "Less than 15 minutes"            → 0–15
 *   "Average Wait Time: 01:28-01:38"  → 88–98 (Nationwide Children's, h:mm)
 *   "Closed – Opens 9 a.m. today", "The location is currently closed. …" → closed
 */
export function readPostedWait(raw: string | null | undefined): PostedState {
  const text = (raw ?? "").replace(/\s+/g, " ").replace(/\s*\*+\s*$/, "").trim();
  if (!text) return { status: "unavailable", low: null, high: null, text: null };
  if (/\bclosed\b|not (currently )?accepting|opens? (at|today|tomorrow)/i.test(text)) return { status: "closed", low: null, high: null, text: null };
  const hm = text.match(/(\d{1,2}):(\d{2})(?:\s*[-–—]\s*(\d{1,2}):(\d{2}))?\s*$/);
  if (hm) {
    const a = Number(hm[1]) * 60 + Number(hm[2]);
    const b = hm[3] ? Number(hm[3]) * 60 + Number(hm[4]) : a;
    return { status: "open", low: Math.min(a, b), high: Math.max(a, b), text };
  }
  const lt = text.match(/^(?:less than|under|fewer than|up to)\s+(.+)$/i) ?? text.match(/^(.+?)\s+or (?:less|fewer)$/i);
  if (lt) {
    const v = parseDuration(lt[1]);
    return v === null ? { status: "unavailable", low: null, high: null, text: null } : { status: "open", low: 0, high: v, text };
  }
  const gt = text.match(/^(?:more than|over|greater than)\s+(.+)$/i) ?? text.match(/^(.+?)(?:\s+or (?:more|longer)|\s*\+)$/i);
  if (gt) {
    const v = parseDuration(gt[1]);
    return v === null ? { status: "unavailable", low: null, high: null, text: null } : { status: "open", low: v, high: v, text };
  }
  const parts = text.split(/\s*[–—]\s*|\s+-\s+|\s+to\s+/i);
  if (parts.length === 2) {
    // "4 – 24 mins": the unit is given once, after the second figure.
    const unitHours = /^\s*\d+\s*$/.test(parts[0]) && /h(ou)?rs?\b/i.test(parts[1]) && !/min/i.test(parts[1]);
    const a = /^\s*\d+\s*$/.test(parts[0]) ? Number(parts[0]) * (unitHours ? 60 : 1) : parseDuration(parts[0]);
    const b = parseDuration(parts[1]);
    if (a !== null && b !== null) return { status: "open", low: Math.min(a, b), high: Math.max(a, b), text };
  }
  if (/\d/.test(text) && /(min|hour|hr)/i.test(text)) {
    const v = parseDuration(text);
    if (v !== null) return { status: "open", low: v, high: v, text };
  }
  return { status: "unavailable", low: null, high: null, text: null };
}

// ── Ohio State Wexner ────────────────────────────────────────────────────────

interface OsuRow {
  Name: string;
  DisplayName: string;
  Headline?: string;
  AddressLine1: string;
  AddressLine2?: string;
  City: string;
  State: string;
  PostalCode: string;
  Latitude: string;
  Longitude: string;
  Phone?: { Title: string; Number: string }[];
  Url: string;
  WaitTimeMessage: string | null;
  WaitTimeLastUpdated?: string;
}

/** Urgent care locations that post a wait; behavioral-health and orthopedic urgent care are left out. */
const OSU_EXCLUDE = /(behavioral|orthopedic|heart express)/i;

/** "Urgent Care" + "Urgent Care Rocky Fork Gahanna" → "Ohio State Urgent Care – Rocky Fork Gahanna". */
export function osuName(name: string, displayName: string): string {
  const n = name.replace(/\s+/g, " ").trim();
  const d = displayName.replace(/\s+/g, " ").trim();
  const rest = d.startsWith(n) ? d.slice(n.length).trim() : "";
  return rest ? `Ohio State ${n} – ${rest}` : `Ohio State ${d}`;
}

export async function fetchOsuLocations(): Promise<SiteLocation[]> {
  return parseOsuPage(await getHtml(OSU_URL));
}

export function parseOsuPage(html: string): SiteLocation[] {
  const out = new Map<string, SiteLocation>();
  for (const m of html.matchAll(/new kendo\.data\.DataSource\(\{\s*data:\s*/g)) {
    const rows = rawDecode(html, m.index! + m[0].length) as OsuRow[];
    for (const r of rows) {
      if (!r.Url || OSU_EXCLUDE.test(r.DisplayName) || !/urgent care/i.test(r.DisplayName)) continue;
      const key = r.Url.replace(/^\/locations\//, "").replace(/\/$/, "");
      const phone = (r.Phone ?? []).map((p) => p.Number.trim()).find(Boolean) ?? null;
      out.set(key, {
        key,
        name: osuName(r.Name, r.DisplayName),
        url: `${OSU_BASE}${r.Url}`,
        street: [r.AddressLine1, r.AddressLine2].map((x) => (x ?? "").trim()).filter(Boolean).join(", ") || null,
        city: r.City.trim(),
        state: r.State.trim(),
        zip: r.PostalCode?.trim() || null,
        phone,
        lat: Number(r.Latitude) || null,
        lng: Number(r.Longitude) || null,
        posted: r.WaitTimeMessage ? decodeEntities(r.WaitTimeMessage).trim() : null,
        updatedAt: r.WaitTimeLastUpdated && !r.WaitTimeLastUpdated.startsWith("0001") ? r.WaitTimeLastUpdated : null,
      });
    }
  }
  if (!out.size) throw new Error("Ohio State: no urgent care locations found on the page");
  return [...out.values()];
}

// ── Nationwide Children's ────────────────────────────────────────────────────

export async function fetchNchLocations(): Promise<SiteLocation[]> {
  return parseNchPage(await getHtml(NCH_URL));
}

export function parseNchPage(html: string): SiteLocation[] {
  const out: SiteLocation[] = [];
  // Each card: <h4><a href="/locations/…">Name</a></h4> … address … maps link
  // with @lat,lng … tel: … <h5>Urgent Care Wait Time</h5> <p …>text</p>, and
  // while open "<p>Average Wait Time*</p> <div …>01:28-01:38</div>".
  const re = /<h4>\s*<a href="(\/locations\/[^"]+)">([^<]+)<\/a>\s*<\/h4>([\s\S]*?)Urgent Care Wait Time<\/h5>\s*<p[^>]*>([\s\S]*?)<\/p>\s*(?:<div[^>]*>([^<]*)<\/div>)?/g;
  for (const m of html.matchAll(re)) {
    const [, path, rawName, body, pHtml, figure] = m;
    const label = stripTags(pHtml).replace(/\s*\*+\s*$/, "");
    const waitHtml = figure?.trim() ? `${label}: ${figure.trim()}` : pHtml;
    const addrBlock = body.match(/<span class="show-for-sr"><\/span>([\s\S]*?)<a href="https:\/\/www\.google\.com\/maps\/place\/[^"]*@(-?\d+\.\d+),(-?\d+\.\d+)"/);
    const lines = (addrBlock?.[1] ?? "").split(/<br\s*\/?>/i).map((l) => stripTags(l)).filter(Boolean);
    const last = lines[lines.length - 1]?.match(/^(.*?),\s*([A-Z]{2})\s+(\d{5})/);
    if (!last) continue;
    const phone = body.match(/href="tel:([^"]+)"/)?.[1]?.trim() ?? null;
    out.push({
      key: path.split("/").filter(Boolean).pop()!,
      name: decodeEntities(rawName).replace(/\s+/g, " ").trim(),
      url: `${NCH_BASE}${path}`,
      street: lines.slice(0, -1).join(", ") || null,
      city: last[1].trim(),
      state: last[2],
      zip: last[3],
      phone,
      lat: addrBlock ? Number(addrBlock[2]) : null,
      lng: addrBlock ? Number(addrBlock[3]) : null,
      posted: stripTags(waitHtml) || null,
      updatedAt: null,
    });
  }
  if (!out.length) throw new Error("Nationwide Children's: no urgent care cards found on the page");
  return out;
}

/** Nationwide Children's card name → our clinic name. */
export function nchName(cardName: string): string {
  const n = cardName.replace(/\s+/g, " ").trim();
  // "Downtown Urgent Care" / "Grove City Close To Home Center with Urgent Care"
  const place = n.replace(/\s*(Close To Home Center.*|Urgent Care.*)$/i, "").trim();
  return `Nationwide Children's Urgent Care – ${place || n}`;
}

// ── MetroHealth (Cleveland) Express Care ─────────────────────────────────────

export const METRO_URL = "https://www.metrohealth.org/en/medical-services/express-care/";
export const METRO_BASE = "https://www.metrohealth.org";
export const CLEVELAND_TZ = "America/New_York";
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

export async function fetchMetroLocations(): Promise<SiteLocation[]> {
  return parseMetroPage(await getHtml(METRO_URL));
}

/**
 * Each location is a `<div class="container" id="ExpressCare…WT_…">` block:
 * `<h2 class="h4"><a href="/en/find-a-location/…/">Name</a></h2>`, the street
 * and "City, ST 12345" as the next two paragraphs, "Express Care Hours" with
 * one `<p><strong>Monday</strong>: 7:30 a.m. - 7:30 p.m.</p>` per day, and the
 * badge `<span class="d-block wt-count mb-1"><strong>38 min</strong></span>
 * <span class="d-block">Estimated wait time</span>`.
 */
export function parseMetroPage(html: string): SiteLocation[] {
  const out: SiteLocation[] = [];
  const blocks = html.split(/<div class="container" id="ExpressCare/).slice(1);
  for (const b of blocks) {
    const head = b.match(/<h2 class="h4"><a href="(\/en\/find-a-location\/[^"]+)">([^<]+)<\/a><\/h2>\s*<p>([^<]*)<\/p>\s*<p>([^<]*)<\/p>/);
    if (!head) continue;
    const [, href, rawName, street, cityLine] = head;
    const cs = decodeEntities(cityLine).trim().match(/^(.*?),\s*([A-Z]{2})\s+(\d{5})/);
    if (!cs) continue;
    const hours: Record<string, string> = {};
    for (const m of b.matchAll(/<p><strong>(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)<\/strong>:\s*([^<]*)<\/p>/g)) hours[m[1].toLowerCase()] = decodeEntities(m[2]).trim();
    const badge = b.match(/wt-count[^>]*>\s*<strong>([^<]*)<\/strong>\s*<\/span>\s*<span[^>]*>\s*Estimated wait time/i);
    out.push({
      key: href.split("/").filter(Boolean).pop()!,
      name: decodeEntities(rawName).replace(/\s+/g, " ").trim(),
      url: `${METRO_BASE}${href}`,
      street: decodeEntities(street).trim() || null,
      city: cs[1].trim(),
      state: cs[2],
      zip: cs[3],
      phone: null,
      lat: null,
      lng: null,
      posted: badge ? decodeEntities(badge[1]).replace(/\s+/g, " ").trim() || null : null,
      updatedAt: null,
      weeklyHours: Object.keys(hours).length ? hours : null,
    });
  }
  if (!out.length) throw new Error("MetroHealth: no Express Care locations found on the page");
  return out;
}

/** Coordinates and phone from a MetroHealth location page's JSON-LD (`geo`, `contactPoint.telephone`). */
export async function fetchMetroLocationDetails(url: string): Promise<{ lat: number | null; lng: number | null; phone: string | null }> {
  const html = await getHtml(url);
  const lat = Number(html.match(/"latitude":\s*(-?\d+\.\d+)/)?.[1]);
  const lng = Number(html.match(/"longitude":\s*(-?\d+\.\d+)/)?.[1]);
  return { lat: Number.isFinite(lat) && lat ? lat : null, lng: Number.isFinite(lng) && lng ? lng : null, phone: html.match(/"telephone":\s*"([^"]+)"/)?.[1] ?? null };
}

/** "MetroHealth Express Care – Beachwood" from "Beachwood Health Center". */
export function metroName(locationName: string): string {
  const place = locationName.replace(/(\s+November)?(\s+Family)?\s+Health Center$/i, "").trim();
  return `MetroHealth Express Care – ${place || locationName}`;
}

/** "7:30 a.m." → minutes after midnight. */
function clockMinutes(t: string): number | null {
  const m = t.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s*m\.?$/i);
  if (!m) return /^noon$/i.test(t.trim()) ? 720 : null;
  const h = (Number(m[1]) % 12) + (m[3].toLowerCase() === "p" ? 12 : 0);
  return h * 60 + Number(m[2] ?? 0);
}

/**
 * Whether `at` falls inside today's posted hours ("7:30 a.m. - 7:30 p.m.",
 * "Closed"). null when today's hours aren't posted or can't be read.
 */
export function withinPostedHours(weekly: Record<string, string> | null | undefined, tz: string, at = new Date()): { open: boolean; today: string } | null {
  if (!weekly) return null;
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long", hour: "numeric", minute: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const day = parts.find((p) => p.type === "weekday")!.value.toLowerCase();
  const now = (Number(parts.find((p) => p.type === "hour")!.value) % 24) * 60 + Number(parts.find((p) => p.type === "minute")!.value);
  const today = weekly[day];
  if (!today || !WEEKDAYS.includes(day)) return null;
  if (/closed/i.test(today)) return { open: false, today };
  const [a, b] = today.split(/\s*[-–—]\s*|\s+to\s+/i);
  const from = a ? clockMinutes(a) : null;
  const to = b ? clockMinutes(b) : null;
  if (from === null || to === null) return null;
  return { open: now >= from && now < to, today };
}
