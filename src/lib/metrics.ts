/**
 * Each source measures something different. Every reading is stored with its
 * metric and always labeled on the page. Different metrics are never ranked
 * together.
 */
export type MetricType = "clockwise_range" | "citymd_walkin";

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
};

export function metricShort(m: string | null | undefined): string {
  return (m && METRICS[m as MetricType]?.short) || "Wait";
}

export function metricLong(m: string | null | undefined): string | null {
  return (m && METRICS[m as MetricType]?.long) || null;
}
