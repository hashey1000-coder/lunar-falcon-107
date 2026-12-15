import Link from "next/link";
import { byWait, hasWait, type ClinicWithWait } from "@/lib/data/clinics";
import { METRICS, METRIC_ORDER, metricForSource } from "@/lib/metrics";
import { WaitValue } from "./WaitValue";

type Row = ClinicWithWait & { distance_mi?: number };

function Table({ rows, showState, showDistance }: { rows: Row[]; showState: boolean; showDistance: boolean }) {
  const queueCol = rows.some((r) => r.metric === "clockwise_range");
  return (
    <div className="overflow-x-auto card">
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase tracking-wide text-ink/50 border-b border-line">
          <tr>
            <th scope="col" className="px-4 py-3 font-semibold">Clinic</th>
            <th scope="col" className="px-4 py-3 font-semibold">Wait now</th>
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
      const rows = clinics.filter((c) => metricForSource(c.source) === m);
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
          <Table rows={rows} showState={showState} showDistance={showDistance} />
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
        <Link href="/methodology/" className="link">How to read these numbers</Link>
      </p>
    </div>
  );
}
