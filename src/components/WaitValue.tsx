import { metricShort } from "@/lib/metrics";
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

/**
 * The current published wait for a clinic, always with its metric label —
 * a ClockwiseMD estimate range and a CityMD posted wait are different things.
 */
export function WaitValue({ c, size = "sm", label = true }: { c: ClinicWithWait; size?: "sm" | "lg"; label?: boolean }) {
  const big = size === "lg";
  if (!hasWait(c)) {
    return <span className={`${big ? "text-xl font-semibold" : "text-sm"} text-ink/55`}>{statusText(c)}</span>;
  }
  const sev = waitSeverity(midpoint(c.wait_low, c.wait_high));
  return (
    <span>
      <span className="inline-flex items-center gap-2">
        <span className={`inline-block ${big ? "w-3 h-3" : "w-2 h-2"} rounded-full ${SEVERITY_DOT[sev]}`} aria-hidden="true" />
        <span className={`${big ? "font-display text-5xl" : "text-base"} font-bold text-ink tabular-nums`}>{waitText(c.metric, c.wait_low, c.wait_high, c.wait_text)}</span>
      </span>
      {label && <span className={`block ${big ? "text-sm mt-1" : "text-xs"} text-ink/55`}>{metricShort(c.metric)}</span>}
    </span>
  );
}
