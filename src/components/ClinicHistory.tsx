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

const STATUS: Record<string, string> = { closed: "Closed", unavailable: "Nothing posted", hidden: "Not published", past_closing: "Past closing" };

/** The reading's figure as one number: the middle of the posted range, or the number in line. */
function value(r: WaitReading, count: boolean): number | null {
  if (r.status !== "open") return null;
  if (count) return r.queue_length;
  if (r.wait_low === null && r.wait_high === null) return null;
  return ((r.wait_low ?? r.wait_high)! + (r.wait_high ?? r.wait_low)!) / 2;
}

/** Change against the previous reading, when both were posting: "+15 min", "−2", "no change". */
function change(d: number, count: boolean): string {
  const v = Math.round(d);
  if (v === 0) return "no change";
  return `${v > 0 ? "+" : "\u2212"}${Math.abs(v)}${count ? "" : " min"}`;
}

export function ClinicHistory({ readings, tz, showQueue, countMetric = false }: { readings: WaitReading[]; tz: string; showQueue: boolean; countMetric?: boolean }) {
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? readings : readings.slice(0, 12);
  // Readings are newest first: each one's previous reading is the next row.
  const deltas = readings.map((r, i) => {
    const now = value(r, countMetric);
    const prev = i + 1 < readings.length ? value(readings[i + 1], countMetric) : null;
    return now === null || prev === null ? null : now - prev;
  });
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-xs uppercase tracking-wide text-ink/50">
              <th scope="col" className="pb-2 text-left font-semibold">Checked</th>
              <th scope="col" className="pb-2 pl-3 text-right font-semibold">{countMetric ? "In line" : "Posted wait"}</th>
              {showQueue && <th scope="col" className="pb-2 pl-3 text-right font-semibold">In line</th>}
              <th scope="col" className="pb-2 pl-3 text-right font-semibold">Change</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {visible.map((r, i) => (
              <tr key={r.id}>
                <td className="py-2 text-ink/70">{clock(r.scraped_at, tz)}</td>
                <td className="py-2 pl-3 text-right font-medium tabular-nums">
                  {r.status === "open" ? waitText(r.metric, r.wait_low, r.wait_high, r.wait_text, r.queue_length) : <span className="text-ink/45 font-normal">{STATUS[r.status] ?? "—"}</span>}
                </td>
                {showQueue && <td className="py-2 pl-3 text-right text-ink/70 tabular-nums">{r.status === "open" || r.status === "past_closing" ? (r.queue_length ?? "—") : "—"}</td>}
                <td className={`py-2 pl-3 text-right tabular-nums whitespace-nowrap ${deltas[i] === null || Math.round(deltas[i]!) === 0 ? "text-ink/45" : deltas[i]! > 0 ? "text-rose-700" : "text-emerald-700"}`}>
                  {deltas[i] === null ? "—" : change(deltas[i]!, countMetric)}
                </td>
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
