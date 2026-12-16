/**
 * Epic MyChart "On My Way" — the public page many health systems use to show
 * urgent care (and ED) wait estimates and let patients say they're coming.
 *
 *   1. GET  {base}/scheduling/onmyway → cookies, a hidden
 *      __RequestVerificationToken, and a JSON list of reasons for visit
 *      ({"Id": <per-session encrypted id>, "CategoryValue": <stable>, "Title"}).
 *   2. POST {base}/Scheduling/OnMyWay/GetOnMyWayDepartmentData (same cookies,
 *      the token as a header) with rfvId=<Id> → OnMyWayDepartments[].
 *
 * Reason-for-visit Ids change per session, so orgs are configured by the
 * stable CategoryValue (src/data/epic-omw-orgs.json) and the Id is looked up
 * on every GET.
 */
import { BROWSER_UA } from "./clockwise";
import type { Status } from "../data/clinics";
import { slugify } from "../utils";

export interface OmwOrg {
  /** Short stable key, used in clinic ids ("epic-{key}-…"). */
  key: string;
  /** Health system name, used as the brand. */
  name: string;
  /** MyChart base URL, e.g. https://mychart.renown.org/mychart */
  base: string;
  /** Optional display-group filter some orgs put in their On My Way links. */
  displayGroupIds?: string;
  /**
   * Reasons for visit whose departments are urgent / walk-in care.
   * requireUrgentName: the reason is generic ("New Problem/Sick Visit"), so
   * only departments whose name says urgent/walk-in/express care are kept.
   */
  urgentRfvs: { categoryValue: string; title: string; departments: number; withWait: number; requireUrgentName?: boolean }[];
  /** Emergency-department reasons for visit (recorded, never published). */
  edRfvs: { categoryValue: string; title: string; departments: number; withWait: number }[];
  /** Department names to leave out (e.g. EDs listed under an urgent care reason). */
  excludeDepartments?: string[];
  /**
   * Shared MyChart instances that list more than one system's clinics: the
   * first entry whose case-insensitive regex matches the department name sets
   * the clinic's brand (default: the org name).
   */
  brands?: { match: string; name: string }[];
  /**
   * "patients_in_line": the org's urgent cares show "N patients currently
   * waiting" (WaitTimeFormat 3) instead of a time; the count is published
   * under the patients-in-line metric. Default: a time (epic_omw).
   */
  metric?: "patients_in_line";
  note?: string;
}

export interface OmwRfv {
  id: string;
  categoryValue: string;
  title: string;
}

export interface OmwDepartment {
  ID: string;
  Name: string;
  Address: string[] | null;
  IsAlwaysOpen: boolean;
  IsOpenNow: boolean;
  IsEDDep: boolean;
  WaitTime: number | null;
  WaitTimeLower: number | null;
  WaitTimeFormat: number | null;
  WaitTimeDisplayString: string | null;
  CanShowWaitInfo: boolean;
  Coordinates: { Latitude: number | null; Longitude: number | null } | null;
  PhoneNumber: string | null;
  OverridePhoneNumber?: string | null;
  IsUsingOverridePhoneNumber?: boolean;
  TimeZone?: { CacheTimeZone?: { Title?: string | null } | null } | null;
  HoursOfOperation: { DayOfWeek: number; StartTimeDisplayString: string; EndTimeDisplayString: string }[] | null;
  NextOpenTimeDisplayString?: string | null;
}

export interface OmwSession {
  base: string;
  token: string;
  rfvs: OmwRfv[];
  cookies: Map<string, string>;
}

export const omwPageUrl = (base: string) => `${base}/scheduling/onmyway`;

function storeCookies(res: Response, jar: Map<string, string>) {
  for (const sc of res.headers.getSetCookie()) {
    const [pair] = sc.split(";");
    const i = pair.indexOf("=");
    if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
  }
}

const cookieHeader = (jar: Map<string, string>) => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");

/** Fetch with a cookie jar, following redirects by hand so no Set-Cookie is lost. */
async function jarFetch(url: string, jar: Map<string, string>, init: RequestInit = {}): Promise<Response> {
  let u = url;
  for (let hop = 0; hop < 6; hop++) {
    const res = await fetch(u, {
      ...init,
      redirect: "manual",
      headers: { "User-Agent": BROWSER_UA, "Accept-Language": "en-US,en;q=0.9", ...(init.headers ?? {}), Cookie: cookieHeader(jar) },
      signal: AbortSignal.timeout(30_000),
    });
    storeCookies(res, jar);
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) {
      u = new URL(loc, u).toString();
      init = { ...init, method: "GET", body: undefined };
      continue;
    }
    return res;
  }
  throw new Error(`too many redirects for ${url}`);
}

export class OmwHttpError extends Error {
  constructor(public status: number, url: string) {
    super(`HTTP ${status} for ${url}`);
  }
}

/** Reasons for visit embedded in the On My Way page ("ReasonsForVisit":[…]). */
export function parseRfvs(html: string): OmwRfv[] {
  const i = html.indexOf('"ReasonsForVisit":[');
  if (i < 0) return [];
  const chunk = html.slice(i, i + 300_000);
  const out: OmwRfv[] = [];
  const re = /\{"Id":"([^"]+)","CategoryValue":"([^"]*)","Title":"((?:[^"\\]|\\.)*)"/g;
  for (let m; (m = re.exec(chunk)); ) out.push({ id: m[1], categoryValue: m[2], title: JSON.parse(`"${m[3]}"`) as string });
  return out;
}

/** Step 1: load the public page; returns the session needed for step 2. */
export async function openOmw(base: string): Promise<OmwSession> {
  const jar = new Map<string, string>();
  const res = await jarFetch(omwPageUrl(base), jar, { headers: { Accept: "text/html,*/*" } });
  if (!res.ok) throw new OmwHttpError(res.status, omwPageUrl(base));
  const html = await res.text();
  const token = html.match(/name="__RequestVerificationToken" type="hidden" value="([^"]+)"/)?.[1];
  if (!token) throw new Error("no verification token on the On My Way page");
  return { base, token, rfvs: parseRfvs(html), cookies: jar };
}

/** Step 2: departments (with waits) for one reason for visit. */
export async function fetchOmwDepartments(s: OmwSession, rfvId: string, displayGroupIds = ""): Promise<OmwDepartment[]> {
  const url = `${s.base}/Scheduling/OnMyWay/GetOnMyWayDepartmentData`;
  const body = new URLSearchParams({
    rfvId,
    displayGroupIds,
    searchCoordinates: JSON.stringify({ Latitude: null, Longitude: null }),
  });
  const res = await jarFetch(url, s.cookies, {
    method: "POST",
    body,
    headers: {
      Accept: "application/json, text/javascript, */*; q=0.01",
      "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
      "X-Requested-With": "XMLHttpRequest",
      __RequestVerificationToken: s.token,
    },
  });
  if (!res.ok) throw new OmwHttpError(res.status, url);
  const j = (await res.json()) as { OnMyWayDepartments?: OmwDepartment[] };
  if (!Array.isArray(j.OnMyWayDepartments)) throw new Error("On My Way: unexpected response");
  return j.OnMyWayDepartments;
}

/** Minutes in "1h 30min", "50 minutes", "2h", "1 hr 5 min". */
export function parseDuration(s: string): number | null {
  const h = s.match(/(\d+)\s*h(?:ou)?r?s?\b|(\d+)\s*h(?=\s|\d|$)/i);
  const m = s.match(/(\d+)\s*m(?:in(?:ute)?s?)?\b/i);
  if (!h && !m) {
    const bare = s.match(/^\s*(\d+)\s*$/);
    return bare ? Number(bare[1]) : null;
  }
  return (h ? Number(h[1] ?? h[2]) * 60 : 0) + (m ? Number(m[1]) : 0);
}

/**
 * The published display string → minutes used for sorting/charts. The string
 * itself is what we show:
 *   "1h 30min"            → 90–90
 *   "20 minutes or less"  → 0–20
 *   "55min - 1h 25min"    → 55–85
 */
export function parseOmwDisplay(display: string | null | undefined): { low: number; high: number } | null {
  const d = (display ?? "").replace(/\s+/g, " ").trim();
  if (!d) return null;
  const orLess = d.match(/^(.*?)\s+or (less|fewer)$/i);
  if (orLess) {
    const v = parseDuration(orLess[1]);
    return v === null ? null : { low: 0, high: v };
  }
  const orMore = d.match(/^(.*?)\s+or (more|longer)$/i);
  if (orMore) {
    const v = parseDuration(orMore[1]);
    return v === null ? null : { low: v, high: v };
  }
  const parts = d.split(/\s+[-–—]\s+|\s+to\s+/i);
  if (parts.length === 2) {
    const a = parseDuration(parts[0]);
    const b = parseDuration(parts[1]);
    return a === null || b === null ? null : { low: Math.min(a, b), high: Math.max(a, b) };
  }
  const v = parseDuration(d);
  return v === null ? null : { low: v, high: v };
}

/** "Fernley NV 89408" / "Reno, NV 89502-1234" → parts. */
export function parseOmwAddress(lines: string[] | null | undefined): { street: string | null; city: string; state: string; zip: string } | null {
  const ls = (lines ?? []).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  for (let i = ls.length - 1; i >= 0; i--) {
    const m = ls[i].match(/^(.*?),?\s+([A-Z]{2}),?\s+(\d{5})(?:-\d{4})?$/);
    if (m) return { street: ls.slice(0, i).join(", ") || null, city: m[1].trim(), state: m[2], zip: m[3] };
  }
  return null;
}

const NOT_URGENT_CARE = /(emergency|\bE\.?D\.?\b|\bE\.?R\.?\b|\blab\b|laboratory|imaging|x-?ray|radiology|virtual|video)/i;

/** Departments never published: EDs, labs, imaging, virtual queues, plus per-org exclusions. */
export function isExcludedDepartment(org: Pick<OmwOrg, "excludeDepartments">, name: string): boolean {
  if (NOT_URGENT_CARE.test(name) && !/urgent care|walk-?in|express care/i.test(name)) return true;
  if (/emergency (department|room)/i.test(name)) return true;
  return (org.excludeDepartments ?? []).some((x) => x.toLowerCase() === name.toLowerCase());
}

export const URGENT_NAME = /(urgent|med-?stop|walk-?in|express ?care|immediate care|quick ?care|convenient care|care ?today|same[- ]day|after[- ]?hours|prompt ?care|careNow|care now)/i;

/** Minutes in MyChart's own style: "25 minutes", "1h", "1h 35min". */
function fmtOmwMinutes(m: number): string {
  if (m < 60) return `${m} minutes`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h}h ${r}min` : `${h}h`;
}

/**
 * The wait text MyChart shows. Most orgs send it ready-made in
 * WaitTimeDisplayString; some (format 0, e.g. Providence) send only WaitTime /
 * WaitTimeLower and MyChart renders them in the browser, so we render them the
 * same way: "80 - 95 minutes", "1h 20min - 1h 35min", "25 minutes".
 */
export function omwDisplayText(d: OmwDepartment): string | null {
  const given = (d.WaitTimeDisplayString ?? "").replace(/\s+/g, " ").trim();
  if (given) return given;
  if (d.WaitTimeFormat !== 0 || typeof d.WaitTime !== "number") return null;
  const hi = d.WaitTime, lo = typeof d.WaitTimeLower === "number" ? d.WaitTimeLower : null;
  if (lo === null || lo >= hi) return fmtOmwMinutes(hi);
  if (hi < 60) return `${lo} - ${hi} minutes`;
  return `${fmtOmwMinutes(lo)} - ${fmtOmwMinutes(hi)}`;
}

/** "3 patients currently waiting" / "1 patient currently waiting" → 3 / 1 (format 3 only). */
export function omwCount(d: Pick<OmwDepartment, "WaitTimeFormat" | "WaitTimeDisplayString">): number | null {
  if (d.WaitTimeFormat !== 3) return null;
  const m = (d.WaitTimeDisplayString ?? "").trim().match(/^(\d+)\s+patients?\b/i);
  return m ? Number(m[1]) : null;
}

/** The department's wait is actually displayed by MyChart right now. */
export const showsWait = (d: OmwDepartment) => d.CanShowWaitInfo && d.WaitTimeFormat !== 3 && !!omwDisplayText(d);

/** The department's patient count is actually displayed by MyChart right now. */
export const showsCount = (d: OmwDepartment) => d.CanShowWaitInfo && omwCount(d) !== null;

/** What this org publishes for a department: a time, or (count orgs) a head count. */
export const showsFigure = (org: Pick<OmwOrg, "metric">, d: OmwDepartment) => (org.metric === "patients_in_line" ? showsCount(d) : showsWait(d));

/**
 * Departments for one org's urgent-care reasons, keyed by departmentKey.
 * Same-named duplicates (some orgs list a department twice) keep the copy
 * that is showing a wait.
 */
export function collectDepartments(org: OmwOrg, lists: { rfv: OmwOrg["urgentRfvs"][number]; depts: OmwDepartment[] }[]): Map<string, OmwDepartment> {
  const out = new Map<string, OmwDepartment>();
  for (const { rfv, depts } of lists) {
    for (const d of depts) {
      if (d.IsEDDep || isExcludedDepartment(org, d.Name)) continue;
      if (rfv.requireUrgentName && !URGENT_NAME.test(d.Name)) continue;
      const k = departmentKey(d);
      const prev = out.get(k);
      if (!prev || (!showsFigure(org, prev) && showsFigure(org, d))) out.set(k, d);
    }
  }
  return out;
}

/** Brand for one department (see OmwOrg.brands). */
export const omwBrand = (org: Pick<OmwOrg, "name" | "brands">, deptName: string) =>
  org.brands?.find((b) => new RegExp(b.match, "i").test(deptName))?.name ?? org.name;

/** Stable clinic id part for a department (the encrypted ID changes per session). */
export const departmentKey = (d: Pick<OmwDepartment, "Name">) => slugify(d.Name);

export const DAY_NAMES = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** Today's hours as published (On My Way returns only today's entries). */
export function omwHoursText(d: OmwDepartment): string | null {
  if (d.IsAlwaysOpen) return "Open 24 hours";
  const h = d.HoursOfOperation ?? [];
  if (!h.length) return null;
  return h.map((x) => `${x.StartTimeDisplayString} - ${x.EndTimeDisplayString}`).join(", ");
}

export interface OmwState {
  status: Status;
  low: number | null;
  high: number | null;
  /** Patients waiting (count orgs only). */
  queue: number | null;
  text: string | null;
  hours: string | null;
}

/** Interpret one department's live fields (for a count org, the head count). */
export function readOmwState(d: OmwDepartment, org?: Pick<OmwOrg, "metric">): OmwState {
  const hours = omwHoursText(d);
  const none = { low: null, high: null, queue: null, text: null, hours };
  if (!d.IsOpenNow && !d.IsAlwaysOpen) return { status: "closed", ...none };
  // MyChart only renders the wait when CanShowWaitInfo is set.
  if (!d.CanShowWaitInfo) return { status: "hidden", ...none };
  if (org?.metric === "patients_in_line") {
    const n = omwCount(d);
    return n === null ? { status: "unavailable", ...none } : { status: "open", ...none, queue: n };
  }
  // Format 3 is "patients in line", not a time: only count orgs publish it.
  if (d.WaitTimeFormat === 3) return { status: "unavailable", ...none };
  const text = omwDisplayText(d);
  const p = parseOmwDisplay(text);
  if (!p || !text) return { status: "unavailable", ...none };
  return { status: "open", low: p.low, high: p.high, queue: null, text, hours };
}

export function omwPhone(d: OmwDepartment): string | null {
  const raw = (d.IsUsingOverridePhoneNumber && d.OverridePhoneNumber) || d.PhoneNumber || "";
  const digits = raw.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  if (digits.length !== 10) return raw.trim() || null;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}
