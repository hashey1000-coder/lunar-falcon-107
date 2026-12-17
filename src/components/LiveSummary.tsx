"use client";

import type { ReactNode } from "react";
import { FRESH_MS, dbTimeMs, useLiveClinics, useLiveData, useLiveTop, type LiveData } from "@/lib/live";
import { hasWait, type LiveRow } from "@/lib/data/wait-logic";
import { formatUsTime } from "@/lib/utils";

/** The live file has loaded but its latest scrape is too old to show as current. */
const isStale = (d: LiveData | null) => !!d && d.loadedAt - dbTimeMs(d.t) > FRESH_MS;

/** "Last checked …" for the whole site: the build's time, then the live file's. */
export function LiveCheckedTime({ built, tz }: { built: string | null; tz: string }) {
  const d = useLiveData();
  return <>{formatUsTime(d?.t ?? built, tz)}</>;
}

/** Urgent care clinics posting a figure: the build's count, then the live file's. */
export function LivePostingCount({ built }: { built: number }) {
  const d = useLiveData();
  return <>{(d?.posting ?? built).toLocaleString("en-US")}</>;
}

/**
 * "N were posting a wait when we last checked." — or, when the latest check
 * is too old to count as current, says so instead of quoting its count.
 */
export function LivePostingSentence({ built }: { built: number }) {
  const d = useLiveData();
  if (isStale(d)) return <>Our latest check is more than two hours old, so we aren&apos;t showing its figures as current.</>;
  return (
    <>
      <strong className="text-ink">{(d?.posting ?? built).toLocaleString("en-US")}</strong> were posting a wait when we last
      checked.
    </>
  );
}

/** Local hour (0–23) in `tz` at `ms`. */
function hourIn(tz: string, ms: number): number {
  const h = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).formatToParts(new Date(ms)).find((p) => p.type === "hour");
  return Number(h?.value ?? 12) % 24;
}

/**
 * What to say when a "shortest waits" list is empty: the data is old, it's
 * night (most urgent cares are closed), or nobody is posting.
 */
export function QuietNote({ what = "No clinic", place, tz = "America/New_York", overnight = true }: { what?: string; place?: string; tz?: string; overnight?: boolean }) {
  const d = useLiveData();
  const where = place ? ` in ${place}` : "";
  if (isStale(d)) {
    return (
      <p className="text-ink/60">
        Our latest check is more than two hours old, so we aren&apos;t showing its figures as current. Please check again shortly,
        or check in through the clinic directly.
      </p>
    );
  }
  const h = d ? hourIn(tz, d.loadedAt) : null;
  if (overnight && h !== null && (h >= 21 || h < 7)) {
    return (
      <div className="card p-5 text-ink/75">
        <p className="font-semibold text-ink">Most urgent care clinics are closed overnight.</p>
        <p className="mt-1 text-sm">
          {what}
          {where} is posting a wait right now. Clinics usually start posting again from about 7 to 8 a.m. local time. If your
          problem can&apos;t wait and it&apos;s serious, go to an emergency room or call 911.
        </p>
      </div>
    );
  }
  return (
    <p className="text-ink/60">
      {what}
      {where} is posting a wait right now. Clinics stop posting when they close or pause online check-in.
    </p>
  );
}

/**
 * A homepage list section that is left out while nothing in its live list is
 * posting (overnight most are empty; one note above says why).
 */
export function LiveSection({ metric, built, children }: { metric: string; built: LiveRow[]; children: ReactNode }) {
  const top = useLiveTop(true);
  const rows = useLiveClinics(top?.[metric] ?? built);
  if (!rows.some(hasWait)) return null;
  return <>{children}</>;
}
