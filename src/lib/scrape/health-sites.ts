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
