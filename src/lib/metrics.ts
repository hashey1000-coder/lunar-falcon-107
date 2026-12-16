/**
 * Each source measures something different. Every reading is stored with its
 * metric and always labeled on the page. Different metrics are never ranked
 * together.
 */
export type MetricType = "clockwise_range" | "citymd_walkin" | "epic_omw" | "pmp_walkin" | "website_posted" | "patients_in_line";

/** Display order: one table per metric. */
export const METRIC_ORDER: MetricType[] = ["clockwise_range", "citymd_walkin", "epic_omw", "pmp_walkin", "website_posted", "patients_in_line"];

/**
 * Metrics that are a head count, not a time. Stored in queue_length (wait_low
 * and wait_high stay empty), shown as "3 people in line", sorted by the count
 * and never mixed into minute rankings.
 */
export const COUNT_METRICS: ReadonlySet<MetricType> = new Set(["patients_in_line"]);
export const isCountMetric = (m: string | null | undefined): boolean => !!m && COUNT_METRICS.has(m as MetricType);

export interface MetricInfo {
  short: string;
  /** Mid-sentence wording, e.g. "the shortest was 10 min ({phrase})". */
  phrase: string;
  /** "shortest" for times, "fewest in line" for counts. */
  best: string;
  long: string;
  source: string;
}

export const METRICS: Record<MetricType, MetricInfo> = {
  clockwise_range: {
    short: "Estimated wait to be seen",
    phrase: "the clinic's estimated wait to be seen",
    best: "shortest",
    long: "The clinic's own estimated range for how long a patient who checks in now may wait to be seen, as published by its online check-in system (ClockwiseMD by Experity). It reflects the clinic's current queue and is an estimate, not an appointment time.",
    source: "ClockwiseMD (Experity) check-in system",
  },
  citymd_walkin: {
    short: "CityMD posted walk-in wait",
    phrase: "CityMD's posted walk-in wait",
    best: "shortest",
    long: "The walk-in estimated wait time CityMD shows for this location on its own website. CityMD publishes a single number of minutes rather than a range (it shows very short waits as \u201c< 5 min\u201d) and does not explain how it is calculated, so it is shown separately and never ranked against other clinics' estimates.",
    source: "CityMD website",
  },
  epic_omw: {
    short: "Wait shown in MyChart On My Way",
    phrase: "wait shown in a health system's MyChart On My Way",
    best: "shortest",
    long: "The wait the health system's own MyChart \u201cOn My Way\u201d page (Epic) shows for this location right now. Health systems choose how it is worded: some show a single rounded time (\u201c1h 30min\u201d), some a range (\u201c55min - 1h 25min\u201d), and some cap short waits (\u201c20 minutes or less\u201d). We show the wording exactly as published and never rank it against other sources' estimates.",
    source: "health system's MyChart On My Way (Epic)",
  },
  pmp_walkin: {
    short: "PM Pediatric Care est. walk-in wait",
    phrase: "PM Pediatric Care's estimated walk-in wait",
    best: "shortest",
    long: "The estimated walk-in wait PM Pediatric Care shows for this location on its own website's location finder. PM Pediatric Care rounds it up to the next 5 minutes, shows no wait as \u201cNo Wait\u201d and caps it at \u201c45 Min+\u201d. We show it exactly as published and never rank it against other sources' estimates.",
    source: "PM Pediatric Care website",
  },
  website_posted: {
    short: "Wait posted on the health system's website",
    phrase: "wait posted on a health system's own website",
    best: "shortest",
    long: "The urgent care wait the health system posts for this location on its own website (for example \u201c4 \u2013 24 mins\u201d or \u201cMore than 90 minutes\u201d). Each system works out and words its figure its own way, so we show the wording exactly as published and never rank it against other sources' estimates.",
    source: "health system's website",
  },
  patients_in_line: {
    short: "Patients in line",
    phrase: "number of patients in line",
    best: "fewest in line",
    long: "How many patients the clinic's own system says are waiting right now. It is a head count, not a time: it tells you how busy the clinic is, but not how many minutes you would wait, because visits take different lengths of time and patients with appointments or more serious symptoms may be seen first. It is never mixed into wait-time rankings.",
    source: "clinic's own check-in system",
  },
};

/**
 * The metric a source's readings use by default. A clinic row can override it
 * (Epic orgs that show "N patients currently waiting" use patients_in_line);
 * use clinicMetric() for a clinic.
 */
export function metricForSource(source: string): MetricType {
  if (source === "citymd") return "citymd_walkin";
  if (source === "epic") return "epic_omw";
  if (source === "pmp") return "pmp_walkin";
  if (source === "osu" || source === "nationwide" || source === "metrohealth") return "website_posted";
  if (source === "exer") return "patients_in_line";
  return "clockwise_range";
}

/** The metric a clinic's readings use (directory override, else the source default). */
export function clinicMetric(c: { source: string; wait_metric?: string | null }): MetricType {
  return (c.wait_metric as MetricType | null | undefined) ?? metricForSource(c.source);
}

export function metricShort(m: string | null | undefined): string {
  return (m && METRICS[m as MetricType]?.short) || "Wait";
}

export function metricLong(m: string | null | undefined): string | null {
  return (m && METRICS[m as MetricType]?.long) || null;
}
