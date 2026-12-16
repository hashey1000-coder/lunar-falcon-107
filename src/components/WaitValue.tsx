import { clinicMetric, isCountMetric, metricShort } from "@/lib/metrics";
import { midpoint, waitText, waitSeverity, SEVERITY_DOT } from "@/lib/utils";
import { hasWait, type ClinicWithWait } from "@/lib/data/clinics";

export function statusText(c: ClinicWithWait): string {
  if (!c.scraped_at || !c.fresh) return "No current data";
  switch (c.status) {
    case "closed":
      return "Closed now";
    case "hidden":
      return "Wait not published";
    case "unavailable":
      return "No wait posted right now";
    default:
      return "No wait posted right now";
  }
}

/** The clinic's current figure as text: its wait, or for a count metric "3 people in line". */
export function clinicWaitText(c: ClinicWithWait): string {
  return waitText(clinicMetric(c), c.wait_low, c.wait_high, c.wait_text, c.queue_length);
}

/**
 * The current published wait for a clinic, always with its metric label —
 * a ClockwiseMD estimate range and a CityMD posted wait are different things,
 * and a patients-in-line count is not a wait at all (no time-based color).
 */
export function WaitValue({ c, size = "sm", label = true }: { c: ClinicWithWait; size?: "sm" | "lg"; label?: boolean }) {
  const big = size === "lg";
  if (!hasWait(c)) {
    return <span className={`${big ? "text-xl font-semibold" : "text-sm"} text-ink/55`}>{statusText(c)}</span>;
  }
  const metric = clinicMetric(c);
  const sev = isCountMetric(metric) ? "unknown" : waitSeverity(midpoint(c.wait_low, c.wait_high));
  return (
    <span>
      <span className="inline-flex items-center gap-2">
        <span className={`inline-block ${big ? "w-3 h-3" : "w-2 h-2"} rounded-full ${SEVERITY_DOT[sev]}`} aria-hidden="true" />
        <span className={`${big ? "font-display text-5xl" : "text-base"} font-bold text-ink tabular-nums`}>{clinicWaitText(c)}</span>
      </span>
      {label && <span className={`block ${big ? "text-sm mt-1" : "text-xs"} text-ink/55`}>{metricShort(metric)}</span>}
    </span>
  );
}
