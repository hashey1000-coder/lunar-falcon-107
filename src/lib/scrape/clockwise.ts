import type { Status } from "../data/clinics";

export const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

/** One clinic object from a ClockwiseMD group page's `var hsp_info = [...]`. */
export interface HspInfo {
  hospital_id: number;
  hospital_name: string;
  address_1: string;
  address_2: string;
  city: string;
  state: string;
  zip: string;
  phone_number: string;
  coords: [number, number] | null;
  business_hours: string | null;
  current_wait: string | null;
  current_queue_length: string | null;
  current_queue_total: string | null;
  current_next_available: string | null;
  "show_wait_time?": boolean;
}

export const groupUrl = (gid: number) => `https://www.clockwisemd.com/groups/${gid}`;
export const checkinUrl = (hospitalId: number | string) => `https://www.clockwisemd.com/hospitals/${hospitalId}/visits/new`;

const MARK = "var hsp_info = ";

/** Extract and parse the JSON array that follows `var hsp_info = `. */
export function parseHspInfo(html: string): HspInfo[] | null {
  const i = html.indexOf(MARK);
  if (i < 0) return null;
  const start = i + MARK.length;
  if (html[start] !== "[") return null;
  // Raw-decode: walk to the bracket that closes the array, respecting strings.
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let j = start; j < html.length; j++) {
    const ch = html[j];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "[" || ch === "{") depth++;
    else if (ch === "]" || ch === "}") {
      depth--;
      if (depth === 0) return JSON.parse(html.slice(start, j + 1)) as HspInfo[];
    }
  }
  return null;
}

export function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

export function stripTags(s: string | null | undefined): string {
  return decodeEntities((s ?? "").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

/** "0&nbsp;-&nbsp;10" → [0, 10]; "N/A", "Closed" → null. */
export function parseWaitRange(v: string | null | undefined): [number, number] | null {
  if (!v) return null;
  const m = decodeEntities(v).match(/^\s*(\d+)\s*-\s*(\d+)\s*$/);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

export function parseCount(v: string | null | undefined): number | null {
  const m = (v ?? "").match(/^\s*(\d+)/);
  return m ? Number(m[1]) : null;
}

export interface ClockwiseState {
  status: Status;
  low: number | null;
  high: number | null;
  queue: number | null;
  hours: string | null;
}

/** Interpret one clinic's live fields. */
export function readState(h: HspInfo): ClockwiseState {
  const hours = h.business_hours ? stripTags(h.business_hours) : null;
  const range = parseWaitRange(h.current_wait);
  const closed = /closed/i.test(h.current_wait ?? "") || /^closed$/i.test(hours ?? "");
  let status: Status;
  if (!h["show_wait_time?"]) status = closed ? "closed" : "hidden";
  else if (range) status = "open";
  else if (closed) status = "closed";
  else status = "unavailable";
  return {
    status,
    low: status === "open" && range ? range[0] : null,
    high: status === "open" && range ? range[1] : null,
    queue: parseCount(h.current_queue_length),
    // Some clinics report "Closed" hours while actively posting a queue
    // (hours not configured); don't print "Closed" next to a live wait.
    hours: hours && !(status === "open" && /^closed$/i.test(hours)) ? hours : null,
  };
}

export async function fetchGroup(gid: number): Promise<{ status: number; hospitals: HspInfo[] | null; title: string | null }> {
  const res = await fetch(groupUrl(gid), {
    headers: { "User-Agent": BROWSER_UA, Accept: "text/html,*/*" },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) return { status: res.status, hospitals: null, title: null };
  const html = await res.text();
  const title = (html.match(/<title>([^<]*)/)?.[1] ?? "").replace(/\s*\|\s*Clockwise\.MD\s*$/i, "").trim();
  return { status: res.status, hospitals: parseHspInfo(html) ?? [], title: decodeEntities(title) };
}
