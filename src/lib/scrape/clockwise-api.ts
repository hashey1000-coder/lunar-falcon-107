/**
 * ClockwiseMD's public JSON API, for clinics whose group page lists no clinics
 * (e.g. Fast Pace Health: its group pages are empty, but its own location
 * finder carries each clinic's ClockwiseMD hospital id).
 *
 *   GET https://api.clockwisemd.com/v1/hospitals/{id}        → name, group_id, coordinates,
 *       full_address, phone, time_zone (read once, at directory build)
 *   GET https://api.clockwisemd.com/v1/hospitals/{id}/waits  → hospital_waits.current_wait
 *       ("0 - 10" or "N/A") and queue_length (read every scrape round)
 *
 * current_wait is the same "estimated wait to be seen" range the group pages
 * publish, so these clinics use the clockwise_range metric.
 *
 * Which ids to read comes from src/data/clockwise-chains.json: one entry per
 * chain, each naming the chain website the ids are taken from.
 *
 * Groups whose public page lists no (or not all) clinics still publish a
 * per-group wait feed:
 *
 *   GET https://api.clockwisemd.com/v1/groups/{gid}/waits → { group_id, hospitals:
 *       [{ hospital_id, waits: { current_wait, queue_length, queue_total, next_available_visit } }] }
 *
 * The feed carries every clinic of the group whether or not the clinic shows
 * its wait to patients, so a clinic from it is only listed when its own
 * public check-in page shows the wait (readCheckinPage). See
 * src/data/clockwise-hidden.json and scripts/build-hidden-list.ts.
 */
import { BROWSER_UA, parseWaitRange, type ClockwiseState } from "./clockwise";
import { DAYS } from "./citymd";

export const API_BASE = "https://api.clockwisemd.com/v1";

export interface ClockwiseHospital {
  id: number;
  name: string;
  group_id: number | null;
  latitude: number | null;
  longitude: number | null;
  full_address: string | null;
  phone_number: string | null;
  time_zone: string | null;
  todays_business_hours: string | null;
}

export interface ClockwiseWaits {
  hospital_id: number;
  hospital_waits: { current_wait: string | null; queue_length: number | null; queue_total?: number | null; next_available_visit?: string | null } | null;
}

export class ClockwiseApiError extends Error {
  constructor(public status: number, url: string) {
    super(`HTTP ${status} for ${url}`);
  }
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    headers: { "User-Agent": BROWSER_UA, Accept: "application/json" },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new ClockwiseApiError(res.status, url);
  return (await res.json()) as T;
}

export const fetchHospital = (id: number | string) => getJson<ClockwiseHospital>(`${API_BASE}/hospitals/${id}`);
export const fetchHospitalWaits = (id: number | string) => getJson<ClockwiseWaits>(`${API_BASE}/hospitals/${id}/waits`);

/** One clinic in a group's wait feed. */
export interface GroupFeedHospital {
  hospital_id: number;
  waits: ClockwiseWaits["hospital_waits"];
}
export interface GroupFeed {
  group_id: number;
  hospitals: GroupFeedHospital[];
}
export const groupWaitsUrl = (gid: number | string) => `${API_BASE}/groups/${gid}/waits`;
export const fetchGroupWaits = (gid: number | string) => getJson<GroupFeed>(groupWaitsUrl(gid));
/** A group-feed entry in the shape of /hospitals/{id}/waits. */
export const feedAsWaits = (h: GroupFeedHospital): ClockwiseWaits => ({ hospital_id: h.hospital_id, hospital_waits: h.waits });

/**
 * What a clinic's public check-in page (www.clockwisemd.com/hospitals/{id}/visits/new)
 * shows patients about the wait:
 *  - "shows-wait": the page prints the current walk-in wait ("Current walk-in
 *    wait time is 54 - 64 minutes", the same range as the feed). On the
 *    classic check-in form: the "Current Walk-In Wait" field
 *    (`"type":"current_wait"`) with wait_format "Number of Minutes" or
 *    "Number of Hours and Minutes". On the appointment-style page
 *    (/hospitals/{id}/appointments/new, where visits/new redirects for many
 *    health systems): `<div data-wait-format="Number of Minutes" …
 *    id="available-wait-time-presenter">`, filled in by the page's script;
 *  - "shows-count": wait_format "Patients in Line": the page prints
 *    "Currently 12 in line." instead of a time. That number is the feed's
 *    queue_length (checked in the browser against queue_total, which also
 *    counts appointment queues), so these clinics are published under the
 *    patients_in_line metric and their feed range is not shown;
 *  - "not-shown": wait_format "Do Not Show" (on the classic form the field is
 *    still there, but no figure is printed), "Time of Day", or no wait
 *    element at all;
 *  - "appointments": visits/new redirects to appointments/new — read that page next;
 *  - "new-page": the request redirects to the newer check-in app
 *    (clockwisemd.com/visit/{id}), which offers time slots and shows no wait;
 *  - "gone": 404.
 */
export type CheckinVerdict = "shows-wait" | "shows-count" | "not-shown" | "appointments" | "new-page" | "gone";
export const SHOWN_WAIT_FORMATS = new Set(["Number of Minutes", "Number of Hours and Minutes"]);
export const COUNT_WAIT_FORMAT = "Patients in Line";

const formatVerdict = (f: string | null): "shows-wait" | "shows-count" | "not-shown" =>
  f && SHOWN_WAIT_FORMATS.has(f) ? "shows-wait" : f === COUNT_WAIT_FORMAT ? "shows-count" : "not-shown";

export function readCheckinPage(html: string): { verdict: "shows-wait" | "shows-count" | "not-shown"; waitFormat: string | null } {
  // Appointment-style page: the presenter shown while visit times are available.
  const presenter = html.match(/<div[^>]*\bdata-wait-format="([^"]*)"[^>]*\bid="available-wait-time-presenter"/);
  if (presenter) return { verdict: formatVerdict(presenter[1]), waitFormat: presenter[1] };
  const t = html.replace(/&quot;/g, '"');
  const waitFormat = t.match(/"wait_format":"([^"]*)"/)?.[1] ?? null;
  const field = /"type":"current_wait"/.test(t);
  return { verdict: field ? formatVerdict(waitFormat) : "not-shown", waitFormat };
}

/**
 * A verdict as read now: results cached before "shows-count" existed
 * recorded "Patients in Line" pages as "not-shown".
 */
export function currentVerdict<T extends { verdict: CheckinVerdict; waitFormat: string | null }>(v: T): T {
  return v.verdict === "not-shown" && v.waitFormat === COUNT_WAIT_FORMAT ? { ...v, verdict: "shows-count" } : v;
}

/**
 * Load a clinic's check-in page (redirects are not followed) and classify it.
 * "appointments" means: call again with page "appointments" (a separate,
 * paced request).
 */
export async function fetchCheckinVerdict(
  id: number | string,
  page: "visits" | "appointments" = "visits",
): Promise<{ verdict: CheckinVerdict; waitFormat: string | null }> {
  const res = await fetch(`https://www.clockwisemd.com/hospitals/${id}/${page}/new`, {
    headers: { "User-Agent": BROWSER_UA, Accept: "text/html,*/*" },
    redirect: "manual",
    signal: AbortSignal.timeout(30_000),
  });
  if (res.status === 404) return { verdict: "gone", waitFormat: null };
  if (res.status >= 300 && res.status < 400) {
    void res.body?.cancel();
    const loc = res.headers.get("location") ?? "";
    if (/\/visit\//.test(loc)) return { verdict: "new-page", waitFormat: null };
    if (page === "visits" && new RegExp(`/hospitals/${id}/appointments/new`).test(loc)) return { verdict: "appointments", waitFormat: null };
    return { verdict: "not-shown", waitFormat: null };
  }
  if (!res.ok) throw new ClockwiseApiError(res.status, `checkin ${id}`);
  return readCheckinPage(await res.text());
}

/** "600 James M Campbell Blvd S, Columbia, TN 38401, USA" → parts. */
export function parseFullAddress(a: string | null | undefined): { street: string; city: string; state: string; zip: string } | null {
  const parts = (a ?? "").split(",").map((p) => p.trim()).filter(Boolean);
  if (parts[parts.length - 1]?.toUpperCase() === "USA") parts.pop();
  if (parts.length < 3) return null;
  const m = parts[parts.length - 1].match(/^([A-Z]{2})\s+(\d{5})(?:-\d{4})?$/);
  if (!m) return null;
  return { street: parts.slice(0, -2).join(", "), city: parts[parts.length - 2], state: m[1], zip: m[2] };
}

/** One chain whose ClockwiseMD clinics are found on its own website. */
export interface ClockwiseChain {
  key: string;
  brand: string;
  /** Page listing the chain's locations with their ClockwiseMD ids. */
  finderUrl: string;
  /** How to read the finder page (see extractChainLocations). */
  format: "fastpace-locationList";
  /** ClockwiseMD group ids the chain's (empty) group pages use; for reference. */
  groups?: number[];
  /**
   * Local-time window when none of the chain's clinics is open: the scrape
   * records them closed without a request (see inQuietHours).
   */
  quietHours?: { from: string; to: string };
  note?: string;
}

/** A location read from a chain website. */
export interface ChainLocation {
  hospitalId: string;
  title: string;
  /** Urgent care is among the location's services (a primary-care-only office is not listed). */
  urgentCare: boolean;
  street: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  phone: string | null;
  lat: number | null;
  lng: number | null;
  /** { monday: "8:00 am - 8:00 pm" | "Closed", … } as the chain publishes it. */
  weeklyHours: Record<string, string> | null;
  url: string | null;
}

interface FastPaceLocation {
  title: string;
  coming_soon?: boolean;
  lat?: string;
  lng?: string;
  locationLink?: string;
  addressLine1?: string;
  addressLine2?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  phone?: string;
  clockwise_id?: string | null;
  services?: ({ title?: string } | null)[] | null;
  workingHours?: Record<string, { open: string; close: string } | false> | null;
}

/** Raw-decode the JSON value that starts at `start` (an array or object). */
export function rawDecode(text: string, start: number): unknown {
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let j = start; j < text.length; j++) {
    const ch = text[j];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "[" || ch === "{") depth++;
    else if (ch === "]" || ch === "}") {
      depth--;
      if (depth === 0) return JSON.parse(text.slice(start, j + 1));
    }
  }
  throw new Error("unterminated JSON value");
}

/**
 * Locations with a ClockwiseMD hospital id, one per id. Fast Pace's finder
 * (`theme_args.locationList`) lists a clinic once per service line ("Columbia,
 * TN | Urgent Care", "Columbia, TN | Primary Care") with the same
 * clockwise_id; the urgent care entry wins. Ids that aren't 1–6 digits are
 * other systems' ids (15-digit Birdeye ids) and are ignored.
 */
export function extractChainLocations(chain: ClockwiseChain, html: string): ChainLocation[] {
  if (chain.format !== "fastpace-locationList") throw new Error(`unknown chain format ${chain.format}`);
  const mark = '"locationList":';
  const i = html.indexOf(mark);
  if (i < 0) throw new Error(`${chain.key}: no locationList on ${chain.finderUrl}`);
  const list = rawDecode(html, i + mark.length) as FastPaceLocation[];
  const byId = new Map<string, ChainLocation>();
  for (const l of list) {
    const id = String(l.clockwise_id ?? "").trim();
    if (!/^\d{1,6}$/.test(id) || l.coming_soon) continue;
    const urgent = (l.services ?? []).some((s) => /urgent care/i.test(s?.title ?? "")) || /urgent care/i.test(l.title);
    const hours: Record<string, string> = {};
    for (const d of DAYS) {
      const h = l.workingHours?.[d];
      hours[d] = h && h.open && h.close ? `${h.open} - ${h.close}` : "Closed";
    }
    const loc: ChainLocation = {
      hospitalId: id,
      title: l.title.replace(/&amp;/g, "&").trim(),
      urgentCare: urgent,
      street: [l.addressLine1, l.addressLine2].map((x) => (x ?? "").trim()).filter(Boolean).join(", ") || null,
      city: l.city?.trim() || null,
      state: l.state?.trim() || null,
      zip: l.zipCode?.trim() || null,
      phone: l.phone?.trim() || null,
      lat: Number(l.lat) || null,
      lng: Number(l.lng) || null,
      weeklyHours: l.workingHours ? hours : null,
      url: l.locationLink ?? null,
    };
    const prev = byId.get(id);
    // Prefer the urgent care entry (its hours are the walk-in hours).
    if (!prev || (!/urgent care/i.test(prev.title) && /urgent care/i.test(loc.title))) byId.set(id, { ...loc, urgentCare: urgent || !!prev?.urgentCare });
    else if (urgent) prev.urgentCare = true;
  }
  return [...byId.values()];
}

/**
 * Whether it is the chain's quiet window ("22:00"–"06:00", clinic local time)
 * when none of its clinics is open. The chain's per-location published hours
 * can't be used for this: on Fast Pace Health's finder about 1 in 6 disagree
 * with ClockwiseMD's own hours for today (a site "Closed" day that ClockwiseMD
 * shows open 8–8, or 8–5 vs 8–8), so only a chain-wide window well outside
 * every published opening time is safe to skip.
 */
export function inQuietHours(quiet: { from: string; to: string } | undefined, tz: string, at = new Date()): boolean {
  if (!quiet) return false;
  const hm = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return h * 60 + m;
  };
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const now = (Number(parts.find((p) => p.type === "hour")!.value) % 24) * 60 + Number(parts.find((p) => p.type === "minute")!.value);
  const from = hm(quiet.from);
  const to = hm(quiet.to);
  return from > to ? now >= from || now < to : now >= from && now < to;
}

/** Interpret /waits like a group page's hsp_info entry. */
export function readApiWaits(w: ClockwiseWaits, hours: string | null): ClockwiseState {
  const cur = w.hospital_waits?.current_wait ?? null;
  const range = parseWaitRange(cur);
  const closed = /closed/i.test(cur ?? "");
  const queue = typeof w.hospital_waits?.queue_length === "number" ? w.hospital_waits.queue_length : null;
  if (range) return { status: "open", low: range[0], high: range[1], queue, hours };
  return { status: closed ? "closed" : "unavailable", low: null, high: null, queue, hours };
}
