"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { byWait, hasWait, type LiveRow } from "@/lib/data/wait-logic";
import { METRICS, METRIC_ORDER, clinicMetric, isCountMetric, type MetricType } from "@/lib/metrics";
import { useLiveClinics, useLiveTop } from "@/lib/live";
import { WaitValueView } from "./WaitValueClient";

type Row = LiveRow;

function Table({ rows, metric, showState, showDistance }: { rows: Row[]; metric: MetricType; showState: boolean; showDistance: boolean }) {
  // ClockwiseMD clinics also publish their queue next to the wait.
  const queueCol = metric === "clockwise_range";
  return (
    <div className="overflow-x-auto card">
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase tracking-wide text-ink/50 border-b border-line">
          <tr>
            <th scope="col" className="px-4 py-3 font-semibold">Clinic</th>
            <th scope="col" className="px-4 py-3 font-semibold">{isCountMetric(metric) ? "In line now" : "Wait now"}</th>
            {queueCol && <th scope="col" className="px-4 py-3 font-semibold hidden sm:table-cell">In line</th>}
            <th scope="col" className="px-4 py-3 font-semibold hidden md:table-cell">Today&apos;s hours</th>
            {showDistance && <th scope="col" className="px-4 py-3 font-semibold text-right">Distance</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((c) => (
            <tr key={c.id} className="hover:bg-brand-soft/40">
              <td className="px-4 py-3">
                <Link href={`/clinics/${c.slug}/`} className="font-semibold text-brand hover:underline">
                  {c.name}
                </Link>
                <span className="block text-xs text-ink/55">{[c.address, c.city, showState ? c.state : null].filter(Boolean).join(", ")}</span>
              </td>
              <td className="px-4 py-3 whitespace-nowrap">
                <WaitValueView c={c} label={false} />
              </td>
              {queueCol && (
                <td className="px-4 py-3 hidden sm:table-cell text-ink/70 tabular-nums">
                  {c.fresh && c.queue_length !== null && c.status === "open" ? c.queue_length : "—"}
                </td>
              )}
              <td className="px-4 py-3 hidden md:table-cell text-ink/70 whitespace-nowrap">{c.fresh && c.hours_text ? c.hours_text : "—"}</td>
              {showDistance && <td className="px-4 py-3 text-right text-ink/70 whitespace-nowrap">{c.distance_mi?.toFixed(1)} mi</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Lists clinics in separate tables per metric (never ranked together), each
 * sorted by the published wait, clinics without a current wait last. Rows
 * come from the build and are re-read and re-sorted with the live waits.
 */
export function ClinicTableClient({
  clinics: built,
  showState = false,
  showDistance = false,
  sort = true,
  postingOnly = false,
  limit,
  empty,
  liveTop,
}: {
  clinics: Row[];
  showState?: boolean;
  showDistance?: boolean;
  sort?: boolean;
  /** Only clinics posting a figure right now (judged on the live data). */
  postingOnly?: boolean;
  /** At most this many rows per metric, after sorting. */
  limit?: number;
  /** Shown when nothing is left to list. */
  empty?: ReactNode;
  /** Replace the rows with this list from /live/top.json once it loads (homepage). */
  liveTop?: string;
}) {
  // Re-sorted in the browser when the live waits load.
  const top = useLiveTop(!!liveTop);
  const clinics = useLiveClinics((liveTop && top?.[liveTop]) || built);
  const groups = METRIC_ORDER
    .map((m) => {
      const all = clinics.filter((c) => clinicMetric(c) === m);
      const sorted = sort ? [...all].sort(byWait) : all;
      const shown = postingOnly ? sorted.filter(hasWait) : sorted;
      return { m, posting: all.filter(hasWait).length, total: all.length, rows: limit ? shown.slice(0, limit) : shown };
    })
    .filter((g) => g.rows.length);
  if (!groups.length) return <>{empty ?? <p className="text-ink/60">No clinics listed.</p>}</>;
  return (
    <div className="space-y-6">
      {groups.map(({ m, rows, posting, total }) => (
        <div key={m}>
          {groups.length > 1 || m !== "clockwise_range" ? (
            <h3 className="text-base font-semibold mb-2">
              {METRICS[m].short}{" "}
              <span className="text-ink/50 font-normal text-sm">
                ({posting} of {total} posting now)
              </span>
            </h3>
          ) : null}
          <Table rows={rows} metric={m} showState={showState} showDistance={showDistance} />
        </div>
      ))}
      <p className="text-xs text-ink/55">
        {groups.some((g) => g.m === "clockwise_range") && (
          <>
            <strong>{METRICS.clockwise_range.short}:</strong> the clinic&apos;s own estimate for a patient checking in now.{" "}
          </>
        )}
        {groups.some((g) => g.m === "citymd_walkin") && (
          <>
            <strong>{METRICS.citymd_walkin.short}:</strong> a single figure from CityMD&apos;s website, listed separately.{" "}
          </>
        )}
        {groups.some((g) => g.m === "epic_omw") && (
          <>
            <strong>{METRICS.epic_omw.short}:</strong> the health system&apos;s own MyChart figure, worded as it publishes it
            (&ldquo;20 minutes or less&rdquo; means exactly that), listed separately.{" "}
          </>
        )}
        {groups.some((g) => g.m === "pmp_walkin") && (
          <>
            <strong>{METRICS.pmp_walkin.short}:</strong> PM Pediatric Care&apos;s own figure from its website (rounded up to 5
            minutes, capped at &ldquo;45 Min+&rdquo;), listed separately.{" "}
          </>
        )}
        {groups.some((g) => g.m === "website_posted") && (
          <>
            <strong>{METRICS.website_posted.short}:</strong> the health system&apos;s own figure from its website, worded as
            it posts it, listed separately.{" "}
          </>
        )}
        {groups.some((g) => g.m === "patients_in_line") && (
          <>
            <strong>{METRICS.patients_in_line.short}:</strong> a head count of patients waiting, not a time, so it is
            sorted by fewest in line and never compared with wait times.{" "}
          </>
        )}
        <Link href="/methodology/" className="link">How to read these numbers</Link>
      </p>
    </div>
  );
}
