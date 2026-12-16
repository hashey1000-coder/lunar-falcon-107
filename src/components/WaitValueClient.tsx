"use client";

import { clinicMetric, isCountMetric, metricShort } from "@/lib/metrics";
import { midpoint, waitSeverity, SEVERITY_DOT } from "@/lib/utils";
import { clinicWaitText, hasWait, statusText, type WaitFields } from "@/lib/data/wait-logic";
import { useLiveClinic } from "@/lib/live";

export type WaitValueProps = { size?: "sm" | "lg"; label?: boolean };

/** Renders a wait already merged with its live reading (used inside live tables). */
export function WaitValueView({ c, size = "sm", label = true }: WaitValueProps & { c: WaitFields }) {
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

/** A single clinic's wait, live-updated in the browser. */
export function WaitValueClient({ c, ...rest }: WaitValueProps & { c: WaitFields }) {
  return <WaitValueView c={useLiveClinic(c)} {...rest} />;
}
