import type Database from "better-sqlite3";
import type { MetricType } from "../metrics";
import type { Status } from "../data/clinics";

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
  record(r: Reading, tz: string): { inserted: boolean; reason?: string };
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
    record(r, tz) {
      let { waitLow, waitHigh } = r;
      for (const v of [waitLow, waitHigh]) {
        if (v !== null && (!Number.isFinite(v) || v < 0)) return { inserted: false, reason: `invalid wait ${v}` };
        if (v !== null && v > PLAUSIBLE_MAX_MINUTES) return { inserted: false, reason: `implausible wait ${v} min` };
      }
      if (waitLow !== null && waitHigh !== null && waitLow > waitHigh) [waitLow, waitHigh] = [waitHigh, waitLow];
      const status: Status = r.status === "open" && waitLow === null && waitHigh === null ? "unavailable" : r.status;
      if (status !== "open") {
        waitLow = null;
        waitHigh = null;
      }
      const q = r.queueLength !== null && r.queueLength >= 0 && r.queueLength <= MAX_QUEUE ? Math.round(r.queueLength) : null;
      const text = status === "open" ? (r.waitText ?? null) : null;
      const now = new Date();
      const ts = now.toISOString().replace("T", " ").slice(0, 19);
      ins.run(r.clinicId, r.metric, status, waitLow, waitHigh, q, r.hoursText, text, ts);
      latest.run(r.clinicId, r.metric, status, waitLow, waitHigh, q, r.hoursText, text, ts);
      if (status === "open" && (waitLow !== null || waitHigh !== null)) {
        const mid = ((waitLow ?? waitHigh)! + (waitHigh ?? waitLow)!) / 2;
        hourly.run(r.clinicId, localHour(tz, now), mid);
      }
      return { inserted: true };
    },
  };
}
