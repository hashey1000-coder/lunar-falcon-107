/**
 * PM Pediatric Care: its location finder (https://pmpediatriccare.com/find-care/)
 * embeds `window.pmpLocations = [...]`, one entry per location with hours,
 * coordinates and `apiData.waitingMinutes`. The page sits behind a 10-minute
 * CDN cache, which is fine for a 30-minute round. One request per round.
 *
 * The site's own script renders the wait as "Est. Walk-In Wait:" followed by
 * formatWaitTime(waitingMinutes): rounded up to the next 5 minutes, 0 → "No
 * Wait", above 45 → "45 Min+", otherwise "N Min" — and only when the
 * location is open now by its published hours and displayWaitTime is on. We
 * produce exactly the same text.
 */
import { BROWSER_UA, decodeEntities } from "./clockwise";
import { rawDecode } from "./clockwise-api";
import type { Status } from "../data/clinics";

export const PMP_FINDER_URL = "https://pmpediatriccare.com/find-care/";
const MAX_WAIT_DISPLAY = 45;

export interface PmpLocation {
  title: string;
  locationId: string;
  displayWaitTime: boolean;
  lat: string;
  long: string;
  timezone: string | null;
  permalink: string;
  hours: ({ ts?: Record<string, { opens_at?: string; closes_at?: string }> } & Record<string, unknown>) | null;
  apiData: { facilityId?: number; available?: string | false | null; waitingMinutes?: number | null } | null;
}

export async function fetchPmpLocations(): Promise<PmpLocation[]> {
  const res = await fetch(PMP_FINDER_URL, {
    headers: { "User-Agent": BROWSER_UA, Accept: "text/html,*/*" },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${PMP_FINDER_URL}`);
  const html = await res.text();
  const mark = "window.pmpLocations = ";
  const i = html.indexOf(mark);
  if (i < 0) throw new Error("PM Pediatric Care: no pmpLocations on the finder page");
  const list = rawDecode(html, i + mark.length) as PmpLocation[];
  if (!Array.isArray(list)) throw new Error("PM Pediatric Care: unexpected pmpLocations");
  return list;
}

/** The site's formatWaitTime(). */
export function pmpWaitText(minutes: number): string {
  const e = Math.ceil(minutes / 5) * 5;
  return e === 0 ? "No Wait" : e > MAX_WAIT_DISPLAY ? `${MAX_WAIT_DISPLAY} Min+` : `${e} Min`;
}

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

function hm(t: string | undefined): number | null {
  const m = (t ?? "").match(/^(\d{1,2}):(\d{2})$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** Today's opening window in the location's own time zone, as the site computes it. */
function todayWindow(l: PmpLocation, at: Date): { open: number | null; close: number | null; now: number; day: string } {
  const tz = l.timezone || "America/New_York";
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long", hour: "numeric", minute: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const day = parts.find((p) => p.type === "weekday")!.value.toLowerCase();
  const now = (Number(parts.find((p) => p.type === "hour")!.value) % 24) * 60 + Number(parts.find((p) => p.type === "minute")!.value);
  const t = l.hours?.ts?.[day];
  // The site treats "00:00" as 23:59 (open until midnight).
  const fix = (v: string | undefined) => (v === "00:00" ? "23:59" : v);
  return { open: hm(fix(t?.opens_at)), close: hm(fix(t?.closes_at)), now, day };
}

/** The site's open-now rule (_u): open ≤ now < close, overnight windows wrap. */
export function pmpOpenNow(l: PmpLocation, at = new Date()): boolean {
  const { open, close, now } = todayWindow(l, at);
  if (open !== null && close !== null) {
    if (open === close) return true;
    if (close < open) return now >= open || now < close;
    return open <= now && now < close;
  }
  if (open !== null) return open < now;
  if (close !== null) return now < close;
  return false;
}

function fmtClock(min: number): string {
  if (min >= 23 * 60 + 59) return "Midnight";
  const h = Math.floor(min / 60), m = min % 60;
  const ap = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 || 12;
  if (h === 12 && m === 0) return "Noon";
  return `${h12}:${String(m).padStart(2, "0")} ${ap}`;
}

export function pmpTodaysHours(l: PmpLocation, at = new Date()): string | null {
  const { open, close } = todayWindow(l, at);
  if (open === null && close === null) return null;
  if (open === null || close === null) return null;
  return `${fmtClock(open)} - ${fmtClock(close)}`;
}

/** Weekly hours for the directory, e.g. { monday: "8:00 AM - 11:00 PM" }. */
export function pmpWeeklyHours(l: PmpLocation): Record<string, string> | null {
  const ts = l.hours?.ts;
  if (!ts) return null;
  const out: Record<string, string> = {};
  for (const d of DAYS) {
    const o = hm(ts[d]?.opens_at === "00:00" ? "23:59" : ts[d]?.opens_at);
    const c = hm(ts[d]?.closes_at === "00:00" ? "23:59" : ts[d]?.closes_at);
    out[d] = o !== null && c !== null ? `${fmtClock(o)} - ${fmtClock(c)}` : "Closed";
  }
  return out;
}

export interface PmpState {
  status: Status;
  low: number | null;
  high: number | null;
  text: string | null;
  hours: string | null;
}

export function readPmpState(l: PmpLocation, at = new Date()): PmpState {
  const hours = pmpTodaysHours(l, at);
  if (!pmpOpenNow(l, at)) return { status: "closed", low: null, high: null, text: null, hours };
  if (!l.displayWaitTime) return { status: "hidden", low: null, high: null, text: null, hours };
  const w = l.apiData?.facilityId ? l.apiData.waitingMinutes : null;
  if (typeof w !== "number" || !Number.isFinite(w) || w < 0) return { status: "unavailable", low: null, high: null, text: null, hours };
  const text = pmpWaitText(w);
  const shown = Math.min(Math.ceil(w / 5) * 5, MAX_WAIT_DISPLAY);
  return { status: "open", low: shown, high: shown, text, hours };
}

/** "Los Angeles, CA" → { city, state }. */
export function pmpCityState(title: string): { city: string; state: string } | null {
  const m = decodeEntities(title).match(/^(.*?),\s*([A-Z]{2})\s*$/);
  return m ? { city: m[1].trim(), state: m[2] } : null;
}
