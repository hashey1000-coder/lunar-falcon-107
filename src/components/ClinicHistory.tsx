"use client";

import { useState } from "react";
import { waitText } from "@/lib/utils";
import type { WaitReading } from "@/lib/data/clinics";

// Pin the time zone so the server build (UTC) and the visitor's browser format
// the clock identically; otherwise hydration fails.
function clock(dateStr: string, tz: string): string {
  const iso = /[zZ]$/.test(dateStr) ? dateStr : dateStr.replace(" ", "T") + "Z";
  return new Date(iso).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit", timeZone: tz });
}

const STATUS: Record<string, string> = { closed: "Closed", unavailable: "Nothing posted", hidden: "Not published" };

export function ClinicHistory({ readings, tz, showQueue, countMetric = false }: { readings: WaitReading[]; tz: string; showQueue: boolean; countMetric?: boolean }) {
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? readings : readings.slice(0, 12);
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-xs uppercase tracking-wide text-ink/50">
              <th scope="col" className="pb-2 text-left font-semibold">Checked</th>
              <th scope="col" className="pb-2 pl-3 text-right font-semibold">{countMetric ? "In line" : "Posted wait"}</th>
              {showQueue && <th scope="col" className="pb-2 pl-3 text-right font-semibold">In line</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {visible.map((r) => (
              <tr key={r.id}>
                <td className="py-2 text-ink/70">{clock(r.scraped_at, tz)}</td>
                <td className="py-2 pl-3 text-right font-medium tabular-nums">
                  {r.status === "open" ? waitText(r.metric, r.wait_low, r.wait_high, r.wait_text, r.queue_length) : <span className="text-ink/45 font-normal">{STATUS[r.status] ?? "—"}</span>}
                </td>
                {showQueue && <td className="py-2 pl-3 text-right text-ink/70 tabular-nums">{r.status === "open" ? (r.queue_length ?? "—") : "—"}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {readings.length > 12 && (
        <button onClick={() => setShowAll(!showAll)} className="mt-3 text-sm font-semibold text-brand hover:underline">
          {showAll ? "Show fewer" : `Show all ${readings.length} readings`}
        </button>
      )}
    </div>
  );
}
