import type Database from "better-sqlite3";
import { isCountMetric, type MetricType } from "../metrics";
import type { Status } from "../data/clinics";
import { runsPastClosing } from "./closing";

/** Waits above 12 hours are treated as a source glitch and not stored. */
export const PLAUSIBLE_MAX_MINUTES = 12 * 60;
const MAX_QUEUE = 500;

export interface Reading {
  clinicId: string;
  metric: MetricType;
  status: Status;
  waitLow: number | null;
  waitHigh: number | null;
  queueLength: number | null;
  hoursText: string | null;
  /** The wait as the source words it, when that differs from plain minutes. */
  waitText?: string | null;
}

export interface Recorder {
  record(r: Reading, tz: string, at?: Date): { inserted: boolean; reason?: string };
}

function localHour(tz: string, at: Date): number {
  const h = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(at);
  return Number(h) % 24;
}

export function makeRecorder(db: Database.Database): Recorder {
  const ins = db.prepare(
    `INSERT INTO wait_readings (clinic_id, metric, status, wait_low, wait_high, queue_length, hours_text, wait_text, scraped_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const latest = db.prepare(
    `INSERT INTO latest (clinic_id, metric, status, wait_low, wait_high, queue_length, hours_text, wait_text, scraped_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(clinic_id) DO UPDATE SET metric = excluded.metric, status = excluded.status, wait_low = excluded.wait_low,
       wait_high = excluded.wait_high, queue_length = excluded.queue_length, hours_text = excluded.hours_text,
       wait_text = excluded.wait_text, scraped_at = excluded.scraped_at`
  );
  const hourly = db.prepare(
    `INSERT INTO hourly_stats (clinic_id, hour, n, sum_mid) VALUES (?, ?, 1, ?)
     ON CONFLICT(clinic_id, hour) DO UPDATE SET n = n + 1, sum_mid = sum_mid + excluded.sum_mid`
  );

  return {
    record(input, tz, now = new Date()) {
      // A wait that ends after the clinic closes can't happen: keep the reading
      // and the number in line, but not the minutes. Checked before the 12-hour
      // limit, which skips the reading and so leaves the previous one showing.
      const past =
        input.status === "open" && !isCountMetric(input.metric) && runsPastClosing(input.waitLow ?? input.waitHigh, input.hoursText, tz, now);
      const r: Reading = past ? { ...input, status: "past_closing", waitLow: null, waitHigh: null } : input;
      let { waitLow, waitHigh } = r;
      for (const v of [waitLow, waitHigh]) {
        if (v !== null && (!Number.isFinite(v) || v < 0)) return { inserted: false, reason: `invalid wait ${v}` };
        if (v !== null && v > PLAUSIBLE_MAX_MINUTES) return { inserted: false, reason: `implausible wait ${v} min` };
      }
      if (waitLow !== null && waitHigh !== null && waitLow > waitHigh) [waitLow, waitHigh] = [waitHigh, waitLow];
      const q = r.queueLength !== null && r.queueLength >= 0 && r.queueLength <= MAX_QUEUE ? Math.round(r.queueLength) : null;
      // A count metric (patients in line) is published through queue_length
      // alone; it never carries minutes.
      const count = isCountMetric(r.metric);
      if (count) {
        waitLow = null;
        waitHigh = null;
      }
      const posted = count ? q !== null : waitLow !== null || waitHigh !== null;
      const status: Status = r.status === "open" && !posted ? "unavailable" : r.status;
      if (status !== "open") {
        waitLow = null;
        waitHigh = null;
      }
      const text = status === "open" ? (r.waitText ?? null) : null;
      const ts = now.toISOString().replace("T", " ").slice(0, 19);
      ins.run(r.clinicId, r.metric, status, waitLow, waitHigh, q, r.hoursText, text, ts);
      latest.run(r.clinicId, r.metric, status, waitLow, waitHigh, q, r.hoursText, text, ts);
      // Hour-of-day average: minutes for time metrics, the head count for counts.
      if (status === "open" && count && q !== null) hourly.run(r.clinicId, localHour(tz, now), q);
      else if (status === "open" && (waitLow !== null || waitHigh !== null)) {
        const mid = ((waitLow ?? waitHigh)! + (waitHigh ?? waitLow)!) / 2;
        hourly.run(r.clinicId, localHour(tz, now), mid);
      }
      return { inserted: true };
    },
  };
}

/**
 * Applies the closing-time rule to readings recorded before it existed: their
 * minutes are removed and taken back out of the hour-of-day averages. Changed
 * rows are no longer "open", so running it again changes nothing. Returns the
 * number of readings changed.
 */
export function relabelPastClosing(db: Database.Database): number {
  const rows = db
    .prepare(
      `SELECT r.id, r.clinic_id, r.metric, r.wait_low, r.wait_high, r.hours_text, r.scraped_at, c.tz
       FROM wait_readings r JOIN clinics c ON c.id = r.clinic_id
       WHERE r.status = 'open' AND r.hours_text IS NOT NULL AND COALESCE(r.wait_low, r.wait_high) > 0`
    )
    .all() as { id: number; clinic_id: string; metric: MetricType; wait_low: number | null; wait_high: number | null; hours_text: string; scraped_at: string; tz: string }[];
  const reading = db.prepare("UPDATE wait_readings SET status = 'past_closing', wait_low = NULL, wait_high = NULL, wait_text = NULL WHERE id = ?");
  const hourly = db.prepare("UPDATE hourly_stats SET n = n - 1, sum_mid = sum_mid - ? WHERE clinic_id = ? AND hour = ?");
  let changed = 0;
  db.transaction(() => {
    for (const r of rows) {
      const at = new Date(r.scraped_at.replace(" ", "T") + "Z");
      if (isCountMetric(r.metric) || !runsPastClosing(r.wait_low ?? r.wait_high, r.hours_text, r.tz, at)) continue;
      reading.run(r.id);
      hourly.run(((r.wait_low ?? r.wait_high)! + (r.wait_high ?? r.wait_low)!) / 2, r.clinic_id, localHour(r.tz, at));
      changed++;
    }
    db.prepare("DELETE FROM hourly_stats WHERE n <= 0").run();
  })();
  return changed;
}
