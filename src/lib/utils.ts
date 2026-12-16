export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function toDate(dateStr: string): Date {
  const iso = /[zZ]|[+-]\d\d:?\d\d$/.test(dateStr) ? dateStr : dateStr.replace(" ", "T") + "Z";
  return new Date(iso);
}

/**
 * Absolute clock time for a UTC SQLite timestamp in the clinic's time zone,
 * e.g. "9:30 AM CST, Dec 15". Pages are statically exported, so relative
 * phrases ("5 min ago") would go stale.
 */
export function formatUsTime(dateStr: string | null | undefined, tz = "America/New_York"): string {
  if (!dateStr) return "—";
  const d = toDate(dateStr);
  if (Number.isNaN(d.getTime())) return "—";
  const time = d.toLocaleTimeString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit", hour12: true });
  const day = d.toLocaleDateString("en-US", { timeZone: tz, month: "short", day: "numeric" });
  const zone =
    new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "short" }).formatToParts(d).find((p) => p.type === "timeZoneName")
      ?.value ?? "";
  return `${time}${zone ? ` ${zone}` : ""}, ${day}`;
}

export function clockTime(dateStr: string, tz: string): string {
  return toDate(dateStr).toLocaleTimeString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit", hour12: true });
}

export function formatWaitTime(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins === 0 ? `${hrs} hr` : `${hrs} hr ${mins} min`;
}

/** "10–25 min", "1 hr 5 min – 1 hr 20 min", or a single value when low = high. */
export function rangeText(low: number | null, high: number | null): string {
  if (low === null && high === null) return "—";
  if (low === null || high === null || low === high) return formatWaitTime((high ?? low) as number);
  if (high < 60) return `${low}–${high} min`;
  return `${formatWaitTime(low)} – ${formatWaitTime(high)}`;
}

/**
 * Wait text as the source itself words it. CityMD's site shows any posted
 * value under 5 minutes as "< 5 min" (its feed uses 1), so we do the same.
 * When the source published its own wording (`text`), that is shown verbatim.
 */
export function waitText(metric: string | null | undefined, low: number | null, high: number | null, text?: string | null, queue?: number | null): string {
  // Patients in line: a head count, never minutes.
  if (metric === "patients_in_line") return queue === null || queue === undefined ? "—" : peopleInLine(queue);
  // Epic On My Way: show the health system's own wording ("20 minutes or less").
  if (text) return text;
  if (metric === "citymd_walkin" && high !== null && high < 5) return "< 5 min";
  return rangeText(low, high);
}

/** "No one in line", "1 person in line", "3 people in line". */
export function peopleInLine(n: number): string {
  if (n === 0) return "No one in line";
  return `${n} ${n === 1 ? "person" : "people"} in line`;
}

export function midpoint(low: number | null, high: number | null): number | null {
  if (low === null && high === null) return null;
  return Math.round(((low ?? high)! + (high ?? low)!) / 2);
}

export type Severity = "short" | "moderate" | "long" | "unknown";

/** Urgent-care scale: under 30 min short, under 60 moderate, otherwise long. */
export function waitSeverity(minutes: number | null): Severity {
  if (minutes === null) return "unknown";
  if (minutes < 30) return "short";
  if (minutes < 60) return "moderate";
  return "long";
}

export const SEVERITY_DOT: Record<Severity, string> = {
  short: "bg-emerald-500",
  moderate: "bg-amber-500",
  long: "bg-rose-600",
  unknown: "bg-stone-400",
};

export const SEVERITY_HEX: Record<Severity, string> = {
  short: "#059669",
  moderate: "#d97706",
  long: "#e11d48",
  unknown: "#a8a29e",
};

export function miles(km: number): number {
  return km * 0.621371;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const r = (d: number) => (d * Math.PI) / 180;
  const a = Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lng2 - lng1) / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}
