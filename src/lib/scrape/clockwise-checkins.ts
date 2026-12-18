/**
 * What each group-page ClockwiseMD clinic's own check-in page shows patients.
 *
 * A group page's template decides what it prints for each clinic: the wait in
 * minutes for many groups, but for others "14 patients in line", "Next
 * available: 4:15 PM" or nothing at all, while its data still carries a
 * minute range. A clinic's own check-in page may show the wait, a count, or
 * nothing ("Do Not Show"). We publish what patients can actually see on one
 * of the two: minutes, a count, or (neither) nothing. Built by
 * `npm run check-group-checkins`.
 */
import type { CheckinVerdict } from "./clockwise-api";

/** hospital id → [verdict, wait format, date checked (YYYY-MM-DD)]. */
export type CheckinRecord = [CheckinVerdict, string | null, string];
/** What a group page prints for its clinics. */
export type PageDisplay = "wait" | "count" | "none";
export interface GroupDisplay {
  /** From the page's clinic template (null: no template on the page). */
  template: PageDisplay | null;
  /** Per-clinic layouts ("Next available visit is in 9 - 24 minutes"): hospital id → display. */
  clinics: Record<string, PageDisplay>;
  date: string;
}
export interface CheckinState {
  about: string;
  checks: Record<string, CheckinRecord>;
  groups?: Record<string, GroupDisplay>;
}

export const CHECKINS_PATH = "src/data/clockwise-checkins.json";
/** Re-check each clinic's page after this many days. */
export const RECHECK_DAYS = 28;

export const showsFigure = (v: CheckinVerdict) => v === "shows-wait" || v === "shows-count";

const formatDisplay = (f: string): PageDisplay =>
  f === "Number of Minutes" || f === "Number of Hours and Minutes" ? "wait" : f === "Patients in Line" ? "count" : "none";

/**
 * What a group page prints for its clinics. Its mustache template shows the
 * wait (`current_wait`), the number in line (`current_queue_length`), a "next
 * available" time or nothing inside `{{#show_wait_time?}}`; some groups use a
 * per-clinic layout carrying `data-wait-format` instead.
 */
export function readGroupDisplay(html: string, date: string): GroupDisplay {
  const secs = [...html.matchAll(/\{\{#show_wait_time\?\}\}([\s\S]*?)\{\{\/show_wait_time\?\}\}/g)].map((m) => m[1]).join(" ");
  const hasTemplate = /\{\{#show_wait_time\?\}\}/.test(html);
  const template: PageDisplay | null = !hasTemplate
    ? null
    : /\bcurrent_wait(_hhmm)?\b/.test(secs)
      ? "wait"
      : /\bcurrent_queue_length\b/.test(secs)
        ? "count"
        : "none";
  const clinics: Record<string, PageDisplay> = {};
  for (const m of html.matchAll(/<[^>]*\bdata-hospital-id="(\d+)"[^>]*\bdata-wait-format="([^"]*)"[^>]*>/g)) clinics[m[1]] = formatDisplay(m[2]);
  return { template, clinics, date };
}

/** What patients can see for a clinic on its group page, if we know. */
export function groupPageShows(state: CheckinState, gid: number | null, id: string): PageDisplay | null {
  const g = gid === null ? undefined : state.groups?.[String(gid)];
  if (!g) return null;
  return g.clinics[id] ?? g.template;
}

/**
 * Apply what each group-page ClockwiseMD clinic shows patients, on its group
 * page or its own check-in page: minutes if either shows the wait, patients in
 * line if either shows a count, and left out if neither shows a figure.
 * Clinics with no group-page reading and no check-in verdict yet are kept as
 * they are.
 */
export function applyCheckins<T extends { source: string; sourceId: string; feed?: unknown; gid: number | null; metric?: string }>(
  rows: T[],
  state: CheckinState,
): { rows: T[]; dropped: T[]; counts: number } {
  const dropped: T[] = [];
  let counts = 0;
  const out: T[] = [];
  for (const r of rows) {
    if (r.source !== "clockwise" || r.gid === null || r.feed) {
      out.push(r);
      continue;
    }
    const v = state.checks[r.sourceId]?.[0];
    const page = groupPageShows(state, r.gid, r.sourceId);
    if ((!v || v === "appointments") && page === null) {
      out.push(r);
      continue;
    }
    const wait = v === "shows-wait" || page === "wait";
    const count = v === "shows-count" || page === "count";
    if (wait) {
      const { metric, ...rest } = r;
      out.push((metric === "patients_in_line" ? rest : r) as T);
    } else if (count) {
      counts++;
      out.push({ ...r, metric: "patients_in_line" });
    } else dropped.push(r);
  }
  return { rows: out, dropped, counts };
}
