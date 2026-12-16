"use client";

import Link from "next/link";
import { useState } from "react";
import { loadIndex, type ClinicEntry } from "./SearchBar";

function mi(aLat: number, aLng: number, bLat: number, bLng: number) {
  const r = (d: number) => (d * Math.PI) / 180;
  const a = Math.sin(r(bLat - aLat) / 2) ** 2 + Math.cos(r(aLat)) * Math.cos(r(bLat)) * Math.sin(r(bLng - aLng) / 2) ** 2;
  return 3958.8 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const M_LABEL: Record<string, string> = {
  w: "estimated wait",
  c: "CityMD posted wait",
  e: "MyChart On My Way",
  p: "PM Pediatric Care wait",
  s: "health system's posted wait",
  q: "patients in line (not a time)",
};

function waitLabel(e: ClinicEntry): string {
  if (!e.w) {
    if (e.x === "closed") return "Closed";
    return e.m === "q" ? "No count posted" : "No wait posted";
  }
  if (e.t) return e.t;
  const [lo, hi] = e.w;
  if (e.m === "c" && hi !== null && hi < 5) return "< 5 min";
  if (lo === null || hi === null || lo === hi) return `${hi ?? lo} min`;
  return `${lo}–${hi} min`;
}

/** Uses the browser's location once, in the browser only. Nothing is sent to us. */
export function NearMeClient({ kind = "u" }: { kind?: "u" | "v" }) {
  const [state, setState] = useState<"idle" | "locating" | "done" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<(ClinicEntry & { d: number })[]>([]);

  const locate = () => {
    if (!navigator.geolocation) {
      setState("error");
      setError("Your browser doesn't support location. Browse by state instead.");
      return;
    }
    setState("locating");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const idx = await loadIndex();
        const { latitude, longitude } = pos.coords;
        setRows(
          idx.clinics
            .filter((h) => h.k === kind)
            .map((h) => ({ ...h, d: mi(latitude, longitude, h.la, h.lo) }))
            .sort((a, b) => a.d - b.d)
            .slice(0, 15)
        );
        setState("done");
      },
      () => {
        setState("error");
        setError("Location access was denied or timed out. You can browse clinics by state instead.");
      },
      { timeout: 10_000 }
    );
  };

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={locate}
        disabled={state === "locating"}
        className="rounded-full bg-brand px-7 py-3.5 text-white font-semibold hover:bg-brand-dark disabled:opacity-60"
      >
        {state === "locating" ? "Finding your location…" : "Use my location"}
      </button>
      {error && (
        <p className="text-sm text-rose-700">
          {error}{" "}
          <Link href="/urgent-care/" className="underline">
            Browse by state
          </Link>
        </p>
      )}
      {state === "done" && rows.length === 0 && <p className="text-ink/60">We don&apos;t list any clinics yet.</p>}
      {state === "done" && rows.length > 0 && (
        <>
          {rows[0].d > 60 && (
            <p className="rounded-xl bg-accent-soft border border-accent/40 p-4 text-sm">
              The nearest clinic we list is {rows[0].d.toFixed(0)} miles away. We only cover clinics that publish live
              waits, so there may be closer urgent care options that we don&apos;t list.
            </p>
          )}
          <ol className="divide-y divide-line card">
            {rows.map((r) => (
              <li key={r.s} className="px-4 py-3 flex items-center justify-between gap-4">
                <Link href={`/clinics/${r.s}/`} className="font-semibold text-brand hover:underline">
                  {r.n}
                  <span className="block text-xs text-ink/55 font-normal">
                    {r.c}, {r.st} · {r.d.toFixed(1)} mi
                  </span>
                </Link>
                <span className="text-right whitespace-nowrap">
                  <span className={`text-sm font-semibold ${r.w ? "text-ink" : "text-ink/50"}`}>{waitLabel(r)}</span>
                  {r.w && <span className="block text-[11px] text-ink/50">{M_LABEL[r.m] ?? "estimated wait"}</span>}
                </span>
              </li>
            ))}
          </ol>
          <p className="text-xs text-ink/55">
            Straight-line distance. Waits shown here are from our last update when this page was built; open a clinic for
            the latest figure, its hours and a link to check in online. If this is an emergency, call 911.
          </p>
        </>
      )}
    </div>
  );
}
