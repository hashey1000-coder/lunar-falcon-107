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
