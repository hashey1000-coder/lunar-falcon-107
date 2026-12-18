/**
 * Derived figures for a clinic page: last-7-days summary, day-of-week
 * averages and how the clinic compares with others nearby. Everything here
 * comes from readings we recorded ourselves; nothing is estimated or filled
 * in. Server-only (reads SQLite at build time).
 */
import { getDb } from "../db";
import { isCountMetric, clinicMetric } from "../metrics";
import { getClinicReadings, nearestTo, getAllClinics } from "./clinics";
import type { ClinicWithWait } from "./wait-logic";

/** A clinic's open readings over the last 7 days, for its own metric. */
export interface WeekStats {
  n: number;
  /** Average middle of the posted range (minutes), or average number in line. */
  avg: number;
  /** Lowest and highest figure posted (the ends of the posted ranges; for counts, the number in line). */
  min: number;
  max: number;
}

let _week: Map<string, WeekStats> | null = null;

/**
 * Every clinic's 7-day summary in one query. Time metrics use the middle of
 * the posted range; count metrics the number in line.
 */
export function getWeekStats(): Map<string, WeekStats> {
  if (_week) return _week;
  const rows = getDb()
    .prepare(
      `SELECT clinic_id, metric, wait_low, wait_high, queue_length FROM wait_readings
       WHERE status = 'open' AND scraped_at >= datetime('now', '-7 days')`
    )
    .all() as { clinic_id: string; metric: string; wait_low: number | null; wait_high: number | null; queue_length: number | null }[];
  const acc = new Map<string, number[]>();
  const ends = new Map<string, [number, number]>();
  for (const r of rows) {
    const v = isCountMetric(r.metric)
      ? r.queue_length
      : r.wait_low === null && r.wait_high === null
        ? null
        : ((r.wait_low ?? r.wait_high)! + (r.wait_high ?? r.wait_low)!) / 2;
    if (v === null) continue;
    const a = acc.get(r.clinic_id);
    if (a) a.push(v);
    else acc.set(r.clinic_id, [v]);
    const lo = isCountMetric(r.metric) ? v : (r.wait_low ?? r.wait_high)!;
    const hi = isCountMetric(r.metric) ? v : (r.wait_high ?? r.wait_low)!;
    const e = ends.get(r.clinic_id);
    ends.set(r.clinic_id, e ? [Math.min(e[0], lo), Math.max(e[1], hi)] : [lo, hi]);
  }
  _week = new Map(
    [...acc].map(([id, vs]) => [id, { n: vs.length, avg: vs.reduce((s, v) => s + v, 0) / vs.length, min: ends.get(id)![0], max: ends.get(id)![1] }])
  );
  return _week;
}

export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export interface DayStat {
  day: number;
  n: number;
  avg: number;
}

/** Minimum readings for a weekday to be shown, and weekdays for the chart to appear. */
export const MIN_DAY_READINGS = 3;
export const MIN_DAYS = 4;

/**
 * Average posted figure by local day of week, from the last 14 days of
 * readings (the raw readings we keep). Days with too few readings are left out.
 */
export function getDayOfWeek(c: ClinicWithWait): DayStat[] {
  const count = isCountMetric(clinicMetric(c));
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone: c.tz, weekday: "short" });
  const idx: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const acc = new Map<number, number[]>();
  for (const r of getClinicReadings(c.id, 14 * 24)) {
    if (r.status !== "open") continue;
    const v = count ? r.queue_length : r.wait_low === null && r.wait_high === null ? null : ((r.wait_low ?? r.wait_high)! + (r.wait_high ?? r.wait_low)!) / 2;
    if (v === null) continue;
    const d = idx[fmt.format(new Date(r.scraped_at.replace(" ", "T") + "Z"))];
    const a = acc.get(d);
    if (a) a.push(v);
    else acc.set(d, [v]);
  }
  return [...acc]
    .filter(([, vs]) => vs.length >= MIN_DAY_READINGS)
    .map(([day, vs]) => ({ day, n: vs.length, avg: vs.reduce((s, v) => s + v, 0) / vs.length }))
    .sort((a, b) => a.day - b.day);
}

/** Readings a clinic needs over 7 days before we compare it with others. */
export const MIN_COMPARE_READINGS = 6;
const COMPARE_MILES = 15;

export interface AreaComparison {
  /** This clinic's 7-day average. */
  avg: number;
  /** Median of the nearby clinics' 7-day averages. */
  areaAvg: number;
  /** Nearby clinics (same kind of figure) included. */
  peers: number;
  miles: number;
  verdict: "shorter" | "similar" | "longer";
}

/**
 * How this clinic's typical posted figure over the last 7 days compares with
 * other clinics within 15 miles that publish the same kind of figure. Never
 * compares different metrics.
 */
export function compareWithArea(c: ClinicWithWait): AreaComparison | null {
  const week = getWeekStats();
  const mine = week.get(c.id);
  if (!mine || mine.n < MIN_COMPARE_READINGS) return null;
  const m = clinicMetric(c);
  const peers = nearestTo(
    c.lat,
    c.lng,
    getAllClinics().filter((o) => o.id !== c.id && o.category === c.category && clinicMetric(o) === m && (week.get(o.id)?.n ?? 0) >= MIN_COMPARE_READINGS),
    50
  ).filter((o) => o.distance_mi <= COMPARE_MILES);
  if (peers.length < 2) return null;
  const avgs = peers.map((p) => week.get(p.id)!.avg).sort((a, b) => a - b);
  const mid = avgs.length % 2 ? avgs[(avgs.length - 1) / 2] : (avgs[avgs.length / 2 - 1] + avgs[avgs.length / 2]) / 2;
  // Within 15% (or 5 minutes / 1 person) counts as about the same.
  const tol = Math.max(mid * 0.15, isCountMetric(m) ? 1 : 5);
  const verdict = mine.avg < mid - tol ? "shorter" : mine.avg > mid + tol ? "longer" : "similar";
  return { avg: mine.avg, areaAvg: mid, peers: peers.length, miles: COMPARE_MILES, verdict };
}

/** Readings an hour (or day-and-hour cell) needs before it's shown nationally. */
export const MIN_NATIONAL_READINGS = 100;
/** Different dates an hour must be seen on (a single busy round can't make an hour). */
export const MIN_HOUR_DATES = 3;
/** Days of readings before the national chart is shown at all. */
export const MIN_NATIONAL_DAYS = 5;
/** Days of readings before the day-by-hour grid is shown (each weekday seen twice). */
export const MIN_GRID_DAYS = 13;

export interface NationalPattern {
  /** Average posted ClockwiseMD wait by clinic-local hour. */
  byHour: { hour: number; n: number; avg: number }[];
  /** Day (0 = Sunday) × hour cells, only once MIN_GRID_DAYS of readings exist. */
  grid: { day: number; hour: number; n: number; avg: number }[] | null;
  /** Distinct dates the readings cover, total readings, clinics contributing. */
  days: number;
  readings: number;
  clinics: number;
}

let _national: NationalPattern | null = null;

/**
 * When posted urgent care waits run longest and shortest across the country,
 * from every ClockwiseMD estimate we've recorded (the last 14 days), by each
 * clinic's local time. One kind of figure only, so nothing is mixed. Hours
 * with too few readings are left out.
 */
export function getNationalPattern(): NationalPattern {
  if (_national) return _national;
  const tz = new Map(getAllClinics().filter((c) => c.category === "urgent_care").map((c) => [c.id, c.tz]));
  const rows = getDb()
    .prepare(
      `SELECT clinic_id, scraped_at, wait_low, wait_high FROM wait_readings
       WHERE status = 'open' AND metric = 'clockwise_range' AND (wait_low IS NOT NULL OR wait_high IS NOT NULL)`
    )
    .all() as { clinic_id: string; scraped_at: string; wait_low: number | null; wait_high: number | null }[];
  const fmts = new Map<string, Intl.DateTimeFormat>();
  const fmtFor = (z: string) => {
    let f = fmts.get(z);
    if (!f) fmts.set(z, (f = new Intl.DateTimeFormat("en-US", { timeZone: z, weekday: "short", hour: "numeric", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit" })));
    return f;
  };
  const idx: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const hour = new Map<number, [number, number]>();
  const cell = new Map<number, [number, number]>();
  const hourDates = new Map<number, Set<string>>();
  const cellDates = new Map<number, Set<string>>();
  const dates = new Set<string>();
  const clinics = new Set<string>();
  let readings = 0;
  for (const r of rows) {
    const z = tz.get(r.clinic_id);
    if (!z) continue;
    const parts = Object.fromEntries(fmtFor(z).formatToParts(new Date(r.scraped_at.replace(" ", "T") + "Z")).map((p) => [p.type, p.value]));
    const h = Number(parts.hour) % 24;
    const d = idx[parts.weekday];
    const v = ((r.wait_low ?? r.wait_high)! + (r.wait_high ?? r.wait_low)!) / 2;
    const a = hour.get(h) ?? [0, 0];
    hour.set(h, [a[0] + 1, a[1] + v]);
    const k = d * 24 + h;
    const b = cell.get(k) ?? [0, 0];
    cell.set(k, [b[0] + 1, b[1] + v]);
    const date = `${parts.year}-${parts.month}-${parts.day}`;
    dates.add(date);
    if (!hourDates.has(h)) hourDates.set(h, new Set());
    hourDates.get(h)!.add(date);
    if (!cellDates.has(k)) cellDates.set(k, new Set());
    cellDates.get(k)!.add(date);
    clinics.add(r.clinic_id);
    readings++;
  }
  const byHour = [...hour]
    .filter(([h, [n]]) => dates.size >= MIN_NATIONAL_DAYS && n >= MIN_NATIONAL_READINGS && hourDates.get(h)!.size >= MIN_HOUR_DATES)
    .map(([h, [n, s]]) => ({ hour: h, n, avg: s / n }))
    .sort((a, b) => a.hour - b.hour);
  const grid =
    dates.size >= MIN_GRID_DAYS
      ? [...cell].filter(([k, [n]]) => n >= MIN_NATIONAL_READINGS / 2 && cellDates.get(k)!.size >= 2).map(([k, [n, s]]) => ({ day: Math.floor(k / 24), hour: k % 24, n, avg: s / n }))
      : null;
  _national = { byHour, grid, days: dates.size, readings, clinics: clinics.size };
  return _national;
}
