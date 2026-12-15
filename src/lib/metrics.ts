/**
 * Each source measures something different. Every reading is stored with its
 * metric and always labeled on the page. Different metrics are never ranked
 * together.
 */
export type MetricType = "clockwise_range" | "citymd_walkin" | "epic_omw";

/** Display order: one table per metric. */
export const METRIC_ORDER: MetricType[] = ["clockwise_range", "citymd_walkin", "epic_omw"];

export interface MetricInfo {
  short: string;
  /** Mid-sentence wording, e.g. "the shortest was 10 min ({phrase})". */
  phrase: string;
  long: string;
  source: string;
}

export const METRICS: Record<MetricType, MetricInfo> = {
  clockwise_range: {
    short: "Estimated wait to be seen",
    phrase: "the clinic's estimated wait to be seen",
    long: "The clinic's own estimated range for how long a patient who checks in now may wait to be seen, as published by its online check-in system (ClockwiseMD by Experity). It reflects the clinic's current queue and is an estimate, not an appointment time.",
    source: "ClockwiseMD (Experity) check-in system",
  },
  citymd_walkin: {
    short: "CityMD posted walk-in wait",
    phrase: "CityMD's posted walk-in wait",
    long: "The walk-in estimated wait time CityMD shows for this location on its own website. CityMD publishes a single number of minutes rather than a range (it shows very short waits as \u201c< 5 min\u201d) and does not explain how it is calculated, so it is shown separately and never ranked against other clinics' estimates.",
    source: "CityMD website",
  },
  epic_omw: {
    short: "Wait shown in MyChart On My Way",
    phrase: "wait shown in a health system's MyChart On My Way",
    long: "The wait the health system's own MyChart \u201cOn My Way\u201d page (Epic) shows for this location right now. Health systems choose how it is worded: some show a single rounded time (\u201c1h 30min\u201d), some a range (\u201c55min - 1h 25min\u201d), and some cap short waits (\u201c20 minutes or less\u201d). We show the wording exactly as published and never rank it against other sources' estimates.",
    source: "health system's MyChart On My Way (Epic)",
  },
};

/** The metric a source's readings use. */
export function metricForSource(source: string): MetricType {
  if (source === "citymd") return "citymd_walkin";
  if (source === "epic") return "epic_omw";
  return "clockwise_range";
}

export function metricShort(m: string | null | undefined): string {
  return (m && METRICS[m as MetricType]?.short) || "Wait";
}

export function metricLong(m: string | null | undefined): string | null {
  return (m && METRICS[m as MetricType]?.long) || null;
}
