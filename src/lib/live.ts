"use client";

/**
 * Live waits in the browser. Pages are rebuilt a few times a day; between
 * rebuilds, every scrape (about every 30 minutes) uploads one small file,
 * /live/waits.json, with each clinic's latest reading. Pages render the
 * reading baked in at build time (what search engines and no-JS visitors
 * see), then swap in the live reading once the file loads.
 *
 * File format (compact, ~2,300 clinics): { t: scrape time, c: { [clinic id]:
 * [status, wait_low, wait_high, queue_length, hours_text, wait_text, scraped_at] } }
 * with times as "YYYY-MM-DD HH:MM:SS" UTC, the database's own format.
 */
import { useSyncExternalStore } from "react";
import type { LiveRow, Status, WaitFields } from "./data/wait-logic";

export const LIVE_PATH = "/live/waits.json";
/** The homepage's national "shortest right now" lists: top rows per list key. */
export const TOP_PATH = "/live/top.json";
export type LiveTop = Record<string, LiveRow[]>;
/** Same rule as the build: a reading older than this is not shown as current. */
export const FRESH_MS = 2 * 60 * 60 * 1000;
const REFRESH_MS = 5 * 60 * 1000;

export type LiveReading = [Status, number | null, number | null, number | null, string | null, string | null, string];
export interface LiveData {
  t: string;
  c: Record<string, LiveReading>;
  /** Urgent care clinics posting a figure at scrape time (homepage count). */
  posting?: number;
  /** When the browser loaded the file: freshness is judged against this. */
  loadedAt: number;
}

let data: LiveData | null = null;
let top: LiveTop | null = null;
let wantTop = false;
let started = false;
const listeners = new Set<() => void>();

async function loadTop() {
  try {
    const res = await fetch(TOP_PATH, { cache: "no-store" });
    if (res.ok) top = (await res.json()) as LiveTop;
  } catch {
    // Keep the lists from the build.
  }
}

async function load() {
  if (wantTop) await loadTop();
  try {
    const res = await fetch(LIVE_PATH, { cache: "no-store" });
    if (!res.ok) return;
    const next = (await res.json()) as LiveData;
    if (!next?.c) return;
    data = { ...next, loadedAt: Date.now() };
    listeners.forEach((l) => l());
  } catch {
    // Keep showing the built-in figures.
  }
}

function subscribe(l: () => void) {
  listeners.add(l);
  if (!started && typeof window !== "undefined") {
    started = true;
    void load();
    window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, REFRESH_MS);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") void load();
    });
  }
  return () => listeners.delete(l);
}

/** The live file, or null until it has loaded (and always null while server rendering). */
export function useLiveData(): LiveData | null {
  return useSyncExternalStore(
    subscribe,
    () => data,
    () => null
  );
}

/** The live top lists (homepage only: requesting them makes every refresh fetch top.json too). */
function subscribeTop(l: () => void) {
  if (!wantTop) {
    wantTop = true;
    // The first load may already have run without top.json.
    if (started) void load();
  }
  return subscribe(l);
}

export function useLiveTop(enabled: boolean): LiveTop | null {
  const d = useSyncExternalStore(
    enabled ? subscribeTop : subscribe,
    () => data,
    () => null
  );
  return enabled && d ? top : null;
}

export const dbTimeMs = (t: string) => Date.parse(t.replace(" ", "T") + "Z");

/** The clinic with its live reading swapped in; unchanged until the live file loads. */
export function applyLive<T extends WaitFields>(c: T, d: LiveData | null): T {
  if (!d) return c;
  const r = d.c[c.id];
  if (!r) return { ...c, fresh: 0 };
  const [status, wait_low, wait_high, queue_length, hours_text, wait_text, scraped_at] = r;
  return {
    ...c,
    status,
    wait_low,
    wait_high,
    queue_length,
    hours_text,
    wait_text,
    scraped_at,
    fresh: d.loadedAt - dbTimeMs(scraped_at) < FRESH_MS ? 1 : 0,
  };
}

export function useLiveClinic<T extends WaitFields>(c: T): T {
  return applyLive(c, useLiveData());
}

export function useLiveClinics<T extends WaitFields>(cs: T[]): T[] {
  const d = useLiveData();
  if (!d) return cs;
  return cs.map((c) => applyLive(c, d));
}
