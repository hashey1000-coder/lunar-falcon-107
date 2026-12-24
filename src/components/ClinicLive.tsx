"use client";

import { clinicMetric, isCountMetric, metricLong } from "@/lib/metrics";
import { hasWait, statusText, type WaitFields } from "@/lib/data/wait-logic";
import { formatUsTime } from "@/lib/utils";
import { useLiveClinic } from "@/lib/live";
import { WaitValueView } from "./WaitValueClient";

type LiveClinic = WaitFields & { tz: string };

/** The clinic page's "wait right now" block, live-updated in the browser. */
export function ClinicLiveStatus({ c: built }: { c: LiveClinic }) {
  const c = useLiveClinic(built);
  const metric = clinicMetric(c);
  const isCount = isCountMetric(metric);
  const live = hasWait(c);
  return (
    <div className="space-y-3">
      <p className="text-xs font-bold uppercase tracking-wider text-brand">{live ? (isCount ? "In line right now" : "Wait right now") : "Current status"}</p>
      <WaitValueView c={c} size="lg" />
      {live && <p className="text-sm text-ink/70 max-w-2xl">{metricLong(metric)}</p>}
      {!live && (
        <p className="text-sm text-ink/70 max-w-2xl">
          {c.fresh && c.status === "closed"
            ? "The clinic's own system or website shows it as closed right now."
            : c.fresh && c.status === "past_closing"
              ? "The clinic's system is posting a wait that would end after today's closing time, so we don't show it as a wait. The clinic may be very busy, or may have stopped taking patients for today: call before you go."
            : c.fresh
              ? `${statusText(c)}: the clinic isn't publishing an estimate at the moment (it may be closed, at capacity, or have online check-in switched off).`
              : "We don't have a recent reading for this clinic. Call the clinic or check its own website."}
        </p>
      )}
    </div>
  );
}

/** Queue, hours and "we checked" facts, live-updated in the browser. */
export function ClinicLiveFacts({ c: built, showQueue }: { c: LiveClinic; showQueue: boolean }) {
  const c = useLiveClinic(built);
  return (
    <>
      {showQueue && (
        <div>
          <dt className="text-ink/55">Patients in line</dt>
          <dd className="font-semibold">{c.fresh && (c.status === "open" || c.status === "past_closing") && c.queue_length !== null ? c.queue_length : "—"}</dd>
        </div>
      )}
      <div>
        <dt className="text-ink/55">Today&apos;s hours</dt>
        <dd className="font-semibold">{c.fresh && c.hours_text ? c.hours_text : "—"}</dd>
      </div>
      <div>
        <dt className="text-ink/55">We checked</dt>
        <dd className="font-semibold">{formatUsTime(c.scraped_at, c.tz)}</dd>
      </div>
    </>
  );
}
