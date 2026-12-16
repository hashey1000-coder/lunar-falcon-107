import Link from "next/link";
import { byWait, hasWait, type ClinicWithWait } from "@/lib/data/clinics";
import { METRICS, METRIC_ORDER, clinicMetric, isCountMetric, type MetricType } from "@/lib/metrics";
import { WaitValue } from "./WaitValue";

type Row = ClinicWithWait & { distance_mi?: number };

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
                <WaitValue c={c} label={false} />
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
 * sorted by the published wait, clinics without a current wait last.
 */
export function ClinicTable({
  clinics,
  showState = false,
  showDistance = false,
  sort = true,
}: {
  clinics: Row[];
  showState?: boolean;
  showDistance?: boolean;
  sort?: boolean;
}) {
  const groups = METRIC_ORDER
    .map((m) => {
      const rows = clinics.filter((c) => clinicMetric(c) === m);
      return { m, rows: sort ? [...rows].sort(byWait) : rows };
    })
    .filter((g) => g.rows.length);
  if (!groups.length) return <p className="text-ink/60">No clinics listed.</p>;
  return (
    <div className="space-y-6">
      {groups.map(({ m, rows }) => (
        <div key={m}>
          {groups.length > 1 || m !== "clockwise_range" ? (
            <h3 className="text-base font-semibold mb-2">
              {METRICS[m].short}{" "}
              <span className="text-ink/50 font-normal text-sm">
                ({rows.filter(hasWait).length} of {rows.length} posting now)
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
            sorted by fewest in line and never compared with the waits above.{" "}
          </>
        )}
        <Link href="/methodology/" className="link">How to read these numbers</Link>
      </p>
    </div>
  );
}
