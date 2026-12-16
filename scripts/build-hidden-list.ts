/**
 * Adds ClockwiseMD clinics that their group's public page doesn't list
 * ("hidden groups": UPMC, Geisinger, UrgentVet, Banner, …) to the clinic
 * directory, and writes src/data/clockwise-hidden.json (which group feeds the
 * scrape reads, and what was decided about each clinic).
 *
 * Input: a crawl directory from `npm run crawl-clockwise` — {gid}.json (group
 * page: title + the clinics the page lists) and {gid}.waits.json (the group's
 * public wait feed, api.clockwisemd.com/v1/groups/{gid}/waits, which lists
 * every clinic in the group).
 *
 *   npm run build-hidden-clinics -- <crawl-dir>
 *
 * A clinic that is in a feed but on no group page is listed when:
 *   - its group isn't a demo/test/training account;
 *   - the feed showed a numeric wait at crawl time (like the group-page rule);
 *   - its metadata (api.clockwisemd.com/v1/hospitals/{id}) has a real name, a
 *     US address and coordinates, and it classifies as urgent care or vet
 *     (src/lib/scrape/clockwise-naming.ts, the same rules as the group pages);
 *   - its own public check-in page shows patients the wait
 *     ("Current walk-in wait time is 15 - 30 minutes"; readCheckinPage) — the
 *     feed carries clinics that hide their wait too, so this is what keeps us
 *     to figures the clinic itself publishes. A page that shows the number in
 *     line instead ("Currently 12 in line.", wait_format "Patients in Line")
 *     lists the clinic under the patients_in_line metric: the scrape then
 *     publishes the feed's queue_length and never its minutes;
 *   - it isn't a duplicate of a clinic already listed from any source (same
 *     street address + zip and category, same name at the same spot, or the
 *     same street number + zip / within 75 m of another source's clinic of
 *     the same category).
 *
 * Listed clinics are kept even when not posting. Their check-in page is
 * re-checked every RECHECK_DAYS days (at most MAX_CHECKS check-in pages per
 * run, new clinics first): if it stops showing the wait, the clinic stays
 * listed but the scrape records "wait not published" until it shows again.
 * A listed clinic is dropped (and named in the log) only when its group's
 * feed no longer lists it, or its check-in page is gone (404).
 *
 * Polite: api.clockwisemd.com and www.clockwisemd.com each get one request at
 * a time, ≥1.5 s apart (the two hosts run side by side). On 403/429 a host is
 * paused for 2 minutes; after 3 such pauses it is left alone for the run and
 * every undecided clinic keeps its previous state.
 *
 * Run it after build-clinics (which keeps these rows) and before
 * build-epic-clinics and build-site-clinics.
 */
import fs from "fs";
import path from "path";
import { slugify, haversineKm } from "../src/lib/utils";
import { normalizeState, clinicTz } from "../src/lib/states";
import { PUBLISHED_CATEGORIES, type Category } from "../src/lib/categories";
import { checkinUrl, decodeEntities, parseWaitRange } from "../src/lib/scrape/clockwise";
import {
  fetchHospital,
  fetchCheckinVerdict,
  currentVerdict,
  parseFullAddress,
  ClockwiseApiError,
  type ClockwiseHospital,
  type CheckinVerdict,
  type GroupFeedHospital,
} from "../src/lib/scrape/clockwise-api";
import { JUNK, JUNK_PLACE, GENERIC_GROUP, realGroup, junkPhone, titleCaseCity, formatPhone, nameClinic } from "../src/lib/scrape/clockwise-naming";
import { makePacer } from "../src/lib/scrape/pace";
import type { DirectoryClinic } from "./build-clinic-list";

const CRAWL_DIR = process.argv[2] || process.env.CRAWL_DIR;
if (!CRAWL_DIR || !fs.existsSync(CRAWL_DIR)) {
  console.error("Usage: tsx scripts/build-hidden-list.ts <crawl-dir with {gid}.json and {gid}.waits.json files>");
  process.exit(1);
}

const DIR_PATH = path.join(process.cwd(), "src/data/clinics-us.json");
const STATE_PATH = path.join(process.cwd(), "src/data/clockwise-hidden.json");
const CHAINS_PATH = path.join(process.cwd(), "src/data/clockwise-chains.json");
/** Local cache of metadata/check-in results (not committed): lets an interrupted run resume. */
const CACHE_PATH = path.join(process.cwd(), "data/clockwise-hidden-cache.json");
const CACHE_DAYS = 3;
const GAP_MS = 1500;
/** Re-check a listed clinic's check-in page, or a clinic that didn't show its wait, after this many days. */
const RECHECK_DAYS = 28;
/** Re-check clinics excluded on their metadata (name, address, category, duplicate) after this many days. */
const RECHECK_EXCLUDED_DAYS = 91;
/** Check-in pages read per run (new clinics first, then the oldest re-checks). */
const MAX_CHECKS = Number(process.env.MAX_CHECKS) || 450;

/**
 * Per-clinic decision: [verdict, date (YYYY-MM-DD), gid].
 *  listed           — listed; its check-in page shows the wait (or the number in line: row metric patients_in_line)
 *  listed-not-shown — listed earlier; its check-in page no longer shows the wait (scrape records "hidden")
 *  not-shown        — check-in page doesn't print the wait (wait_format "Do Not Show", …)
 *  new-page         — check-in page is the newer app, which shows no wait
 *  no-wait          — no numeric wait in the feed at crawl time (looked at again every build, no request)
 *  x:<reason>       — excluded on its metadata or as a duplicate
 */
type Check = [string, string, number];
export interface HiddenState {
  about: string;
  built: string;
  /** Group feeds the 30-minute scrape reads (hidden clinics' groups + chain-site clinics' groups). */
  groups: number[];
  /** Of those, the groups that carry chain-site clinics (skippable in the chain's quiet hours if they carry nothing else). */
  chainGroups: number[];
  checks: Record<string, Check>;
}

interface Group {
  gid: number;
  title: string;
  pageIds: Set<number>;
  feed: GroupFeedHospital[] | null;
}

/** Old copies ("zzClermont", "xDEACTIVATED …", "_not Active_"), staff-only and campus clinics. */
const HIDDEN_JUNK = /(deactivated|not[\s_]?active|(^|[\s–-])zz|team member|employee health|student health|\bMIT Health\b|'s scheduled care)/i;
/** Telehealth, virtual visits, COVID/flu/vaccine and fever clinics (name or group title). */
const HIDDEN_VIRTUAL = /\b(tele ?medicine|tele ?health|virtual|video visits?|covid|vaccin\w*|flu (clinic|shots?)|fever clinic)\b/i;
/**
 * Emergency departments the classifier misses: "IU Health Jay Hospital
 * Emergency Medicine" (group "IU Health EDs"), "McLaren Clarkston (FSED)".
 * McLaren's groups ("McLaren - Macomb", …) are its hospitals' emergency
 * rooms (the check-in page talks about "your emergency room visit").
 */
const HIDDEN_ER = /\b(emergency medicine|emergency|fsed|eds?)\b/i;

/**
 * Experity staff/test accounts that look real: clinics named after people
 * ("Yiming's Urgent Care", "Ben's Urgent Care") in "Emory" (gid 23, all at
 * one university address), "Ben's Group", "John's Scheduled Care".
 */
const HIDDEN_JUNK_GROUP = /('s group|'s scheduled care)\b/i;
const HIDDEN_EXCLUDED_GROUPS = new Set([23]);

type Row = DirectoryClinic;
const today = new Date().toISOString().slice(0, 10);
const daysSince = (d: string) => (Date.parse(today) - Date.parse(d)) / 86_400_000;

const streetKey = (a: string | null, zip: string | null) => {
  const m = (a ?? "").toLowerCase().match(/^\s*(\d+)\s+([a-z0-9]+)/);
  return m && zip ? `${m[1]}|${m[2]}|${zip.slice(0, 5)}` : null;
};

/**
 * Hidden groups' titles are often internal ("MO001 - Total Access Urgent Care",
 * "Banner Urgent Care Zone 8", "GoHealth Inova (Production)"): strip franchise
 * codes, zones and environment tags before using one as a brand.
 */
export function hiddenGroupBrandTitle(title: string): string {
  return decodeEntities(title)
    .replace(/^(\s*[A-Z]{1,4}\d{2,4}\s*[-–—]?\s+)+/, "") // "MO001 - ", "ZCA08 - DRX0058 - ", "ZTX05 "
    .replace(/\s*[-–—]\s*[A-Z]{2}\d{3}\s*$/, "") // " - AL002"
    .replace(/\s*[-–—]\s*[A-Z]{3,5}\s*$/, "") // " - FPFL"
    .replace(/\s*\([A-Z]{2}\)\s*$/, "") // " (CO)"
    .replace(/(?<![-–—])\s+([A-Z]{2})\s*$/, (m, st: string) => (/^(UC|ER|MD|PA|ED)$/.test(st) ? m : "")) // "AFC Urgent Care TX"
    .replace(/\s*\((production|prod|live)\)\s*$/i, "")
    .replace(/\s+zone\s+\d+\s*$/i, "")
    .replace(/^\s*experity\s*[-–—]\s*/i, "")
    .replace(/^\s*urgent care wait times\s*\|\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function loadCrawl(dir: string): Map<number, Group> {
  const groups = new Map<number, Group>();
  for (const f of fs.readdirSync(dir)) {
    const m = f.match(/^(\d+)\.json$/);
    if (!m) continue;
    try {
      const g = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) as { gid: number; title: string; hospitals: { hospital_id: number }[] };
      groups.set(Number(m[1]), { gid: Number(m[1]), title: decodeEntities(g.title ?? ""), pageIds: new Set((g.hospitals ?? []).map((h) => Number(h.hospital_id))), feed: null });
    } catch {
      console.warn(`  skip unreadable ${f}`);
    }
  }
  for (const f of fs.readdirSync(dir)) {
    const m = f.match(/^(\d+)\.waits\.json$/);
    if (!m) continue;
    const g = groups.get(Number(m[1]));
    if (!g) continue;
    try {
      g.feed = (JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) as { hospitals: GroupFeedHospital[] }).hospitals ?? [];
    } catch {
      console.warn(`  skip unreadable ${f}`);
    }
  }
  return groups;
}

/** One host's requests: paced, paused on 403/429, abandoned after 3 pauses. */
function makeHost(name: string) {
  const pace = makePacer(GAP_MS);
  let blocks = 0;
  let stopped = false;
  const run = async <T>(fn: () => Promise<T>): Promise<T | null> => {
    for (;;) {
      if (stopped) return null;
      try {
        return await pace(fn);
      } catch (e) {
        const st = e instanceof ClockwiseApiError ? e.status : 0;
        if (st !== 403 && st !== 429) throw e;
        if (++blocks > 3) {
          if (!stopped) console.warn(`  ${name}: HTTP ${st} again — leaving it alone for this run`);
          stopped = true;
          return null;
        }
        console.warn(`  ${name}: HTTP ${st}, pausing 2 min`);
        await pace(() => new Promise((r) => setTimeout(r, 120_000)));
      }
    }
  };
  // Live getters (Object.assign would copy the values once).
  return Object.defineProperties(run, {
    count: { get: () => pace.count },
    stopped: { get: () => stopped },
  }) as typeof run & { readonly count: number; readonly stopped: boolean };
}

interface CacheEntry {
  at: string;
  meta?: ClockwiseHospital | null;
  checkin?: { verdict: CheckinVerdict; waitFormat: string | null };
}

async function main() {
  const t0 = Date.now();
  const groups = loadCrawl(CRAWL_DIR!);
  const withFeed = [...groups.values()].filter((g) => g.feed);
  console.log(`Loaded ${groups.size} groups, ${withFeed.length} with a wait feed (${withFeed.reduce((n, g) => n + g.feed!.length, 0)} feed entries) from ${CRAWL_DIR}`);
  if (!withFeed.length) {
    console.warn("No {gid}.waits.json files in the crawl: nothing to do (directory and state left as they are).");
    return;
  }

  const prevState: HiddenState = fs.existsSync(STATE_PATH)
    ? JSON.parse(fs.readFileSync(STATE_PATH, "utf8"))
    : { about: "", built: "", groups: [], chainGroups: [], checks: {} };
  const checks: Record<string, Check> = { ...prevState.checks };
  const cache: Record<string, CacheEntry> = fs.existsSync(CACHE_PATH) ? JSON.parse(fs.readFileSync(CACHE_PATH, "utf8")) : {};
  for (const [k, v] of Object.entries(cache)) if (daysSince(v.at) > CACHE_DAYS) delete cache[k];
  const saveCache = () => {
    fs.mkdirSync(path.dirname(CACHE_PATH), { recursive: true });
    fs.writeFileSync(CACHE_PATH, JSON.stringify(cache));
  };

  const dir = JSON.parse(fs.readFileSync(DIR_PATH, "utf8")) as Row[];
  const prevMine = new Map(dir.filter((c) => c.feed).map((c) => [c.sourceId, c]));
  const others = dir.filter((c) => !c.feed);
  const otherIds = new Set(others.filter((c) => c.source === "clockwise").map((c) => c.sourceId));
  const chainIds = new Set(
    (JSON.parse(fs.readFileSync(CHAINS_PATH, "utf8")) as { chains: { hospitalIds: number[] }[] }).chains.flatMap((c) => c.hospitalIds.map(String)),
  );

  // Every clinic id that appears on any group page (listed by build-clinics or not).
  const onPages = new Set<number>();
  for (const g of groups.values()) for (const id of g.pageIds) onPages.add(id);
  // Every clinic in a feed, with its group and crawl-time wait.
  const inFeed = new Map<string, { g: Group; h: GroupFeedHospital }>();
  for (const g of withFeed) for (const h of g.feed!) inFeed.set(String(h.hospital_id), { g, h });

  const counts: Record<string, number> = {};
  const bump = (k: string) => (counts[k] = (counts[k] ?? 0) + 1);
  const dropped: string[] = [];

  // ── Decide who needs a request ─────────────────────────────────────────────
  interface Task {
    id: string;
    g: Group;
    listed: Row | null;
    kind: "new" | "recheck";
    age: number;
  }
  const tasks: Task[] = [];
  const keepRows: Row[] = [];
  for (const [id, { g, h }] of inFeed) {
    if (onPages.has(Number(id)) || otherIds.has(id) || chainIds.has(id)) {
      // On a group page (build-clinics decides), or a chain-site clinic.
      if (prevMine.has(id)) bump("now listed from a group page or chain site (feed row removed)");
      delete checks[id];
      continue;
    }
    const prev = checks[id];
    const listed = prevMine.get(id) ?? null;
    if (listed) {
      keepRows.push({ ...listed, gid: g.gid });
      const age = prev ? daysSince(prev[1]) : Infinity;
      if (age >= RECHECK_DAYS) tasks.push({ id, g, listed, kind: "recheck", age });
      continue;
    }
    if (!realGroup(g) || HIDDEN_JUNK_GROUP.test(g.title) || HIDDEN_EXCLUDED_GROUPS.has(g.gid)) {
      checks[id] = ["x:demo/test/training group", today, g.gid];
      continue;
    }
    if (!parseWaitRange(h.waits?.current_wait)) {
      checks[id] = ["no-wait", today, g.gid];
      continue;
    }
    if (prev && prev[0] !== "no-wait") {
      // Decided under an older reading of the check-in page (a cached "Patients
      // in Line" page was "not-shown"): decide again from the cache.
      const cached = cache[id]?.checkin;
      if (prev[0] === "not-shown" && cached && currentVerdict(cached).verdict !== "not-shown") {
        tasks.push({ id, g, listed: null, kind: "new", age: Infinity });
        continue;
      }
      const age = daysSince(prev[1]);
      const due = prev[0].startsWith("x:") ? RECHECK_EXCLUDED_DAYS : RECHECK_DAYS;
      if (age < due) continue;
      tasks.push({ id, g, listed: null, kind: "recheck", age });
      continue;
    }
    tasks.push({ id, g, listed: null, kind: "new", age: Infinity });
  }
  // Listed clinics whose feed no longer carries them.
  const keptIds = new Set(keepRows.map((r) => r.sourceId));
  for (const [id, r] of prevMine) {
    if (keptIds.has(id) || inFeed.has(id)) continue;
    const fed = r.gid !== null && groups.get(r.gid)?.feed;
    if (!fed) {
      // Its group's feed wasn't read this time: keep it as it is.
      keepRows.push(r);
      keptIds.add(id);
      bump("kept: group feed not read this time");
      continue;
    }
    dropped.push(`${r.name} (cw-${id}, group ${r.gid}): no longer in its group's feed`);
    delete checks[id];
  }
  tasks.sort((a, b) => Number(a.kind === "recheck") - Number(b.kind === "recheck") || b.age - a.age);
  const todo = tasks.slice(0, MAX_CHECKS);
  console.log(`Clinics in feeds but on no group page: ${[...inFeed.keys()].filter((id) => !onPages.has(Number(id)) && !chainIds.has(id) && !otherIds.has(id)).length}; listed before: ${prevMine.size}`);
  console.log(`To check now: ${todo.length} (${todo.filter((t) => t.kind === "new").length} new, ${todo.filter((t) => t.kind === "recheck").length} re-checks; ${tasks.length - todo.length} deferred to a later run)`);

  // ── Requests: metadata (api) and check-in page (www), side by side ─────────
  const api = makeHost("api.clockwisemd.com");
  const www = makeHost("www.clockwisemd.com");
  const verdicts = new Map<string, { verdict: CheckinVerdict; waitFormat: string | null }>();
  let done = 0;

  /** Metadata-only exclusions, or the row to list. */
  function excludeReason(m: ClockwiseHospital, g: Group): { reason: string } | { row: Row } {
    const rawName = m.name ?? "";
    if (JUNK.test(rawName)) return { reason: "deactivated/test/demo name" };
    const a = parseFullAddress(m.full_address);
    if (!a) return { reason: "no parseable US address" };
    if (JUNK_PLACE.test(`${a.street} ${a.city}`) || junkPhone(m.phone_number)) return { reason: "placeholder address (training account)" };
    const state = normalizeState(a.state);
    if (!state) return { reason: "not a US state" };
    const lat = Number(m.latitude);
    const lng = Number(m.longitude);
    if (m.latitude === null || m.longitude === null || !Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0) || lat < 17 || lat > 72 || lng > -64 || lng < -180) {
      return { reason: "no usable coordinates" };
    }
    const title = hiddenGroupBrandTitle(g.title);
    const named = GENERIC_GROUP.test(title.trim()) ? null : title;
    const { name, brandName, category } = nameClinic(rawName, named, title);
    if (!PUBLISHED_CATEGORIES.includes(category)) return { reason: `category: ${category}` };
    // Hidden groups hold more internal entries than public pages do.
    const both = `${rawName} | ${g.title}`;
    if (HIDDEN_JUNK.test(rawName)) return { reason: "deactivated/internal/staff-only name" };
    if (HIDDEN_VIRTUAL.test(both)) return { reason: "telehealth/virtual/COVID/flu/fever site" };
    if (category !== "vet" && (HIDDEN_ER.test(both) || /^McLaren\b/i.test(g.title))) return { reason: "category: er" };
    const city = titleCaseCity(a.city);
    const tz = m.time_zone && /^(America|Pacific)\//.test(m.time_zone) ? m.time_zone : clinicTz(state, lat, lng);
    return {
      row: {
        id: `cw-${m.id}`,
        source: "clockwise",
        sourceId: String(m.id),
        gid: g.gid,
        feed: true,
        name,
        slug: "",
        category,
        brand: brandName ? { name: brandName, slug: slugify(brandName) } : null,
        address: a.street || null,
        city,
        citySlug: slugify(city),
        state,
        zip: a.zip,
        phone: formatPhone(m.phone_number),
        lat,
        lng,
        tz,
        checkinUrl: checkinUrl(m.id),
        website: null,
        weeklyHours: null,
      },
    };
  }

  /** The check-in page's verdict, following a redirect to the appointment page with a second paced request. */
  async function checkin(id: string) {
    const v = await www(() => fetchCheckinVerdict(id));
    if (v?.verdict !== "appointments") return v;
    return www(() => fetchCheckinVerdict(id, "appointments"));
  }
  const shows = (v: { verdict: CheckinVerdict }) => v.verdict === "shows-wait" || v.verdict === "shows-count";
  /** The row with the metric its check-in page shows: minutes (the source default) or the number in line. */
  const withMetric = (r: Row, v: { verdict: CheckinVerdict }): Row => {
    const { metric: _m, ...rest } = r;
    void _m;
    return v.verdict === "shows-count" ? { ...rest, metric: "patients_in_line" } : rest;
  };

  const candidates: Row[] = [];
  async function handle(t: Task) {
    const c = cache[t.id];
    try {
      if (t.listed) {
        // Re-check: the check-in page only.
        const got = c?.checkin ?? (await checkin(t.id));
        if (!got) return; // host left alone: keep the previous decision
        const v = currentVerdict(got);
        verdicts.set(t.id, v);
        cache[t.id] = { ...(cache[t.id] ?? { at: today }), checkin: v };
        if (v.verdict === "gone") {
          dropped.push(`${t.listed.name} (cw-${t.id}, group ${t.g.gid}): check-in page gone (404)`);
          keptIds.delete(t.id);
          delete checks[t.id];
          return;
        }
        checks[t.id] = [shows(v) ? "listed" : "listed-not-shown", today, t.g.gid];
        if (shows(v)) {
          const i = keepRows.findIndex((r) => r.sourceId === t.id);
          if (i >= 0) keepRows[i] = withMetric(keepRows[i], v);
        }
        return;
      }
      let m: ClockwiseHospital | null | undefined = c?.meta;
      if (m === undefined) {
        let got: ClockwiseHospital | "404" | null;
        try {
          got = await api(() => fetchHospital(t.id));
        } catch (e) {
          if (e instanceof ClockwiseApiError && e.status === 404) got = "404";
          else throw e;
        }
        if (got === null) return; // host left alone: keep the previous decision
        m = got === "404" ? null : got;
        cache[t.id] = { at: today, meta: m };
      }
      if (!m) {
        checks[t.id] = ["x:no metadata (404)", today, t.g.gid];
        return;
      }
      const r = excludeReason(m, t.g);
      if ("reason" in r) {
        checks[t.id] = [`x:${r.reason}`, today, t.g.gid];
        return;
      }
      const got = c?.checkin ?? (await checkin(t.id));
      if (!got) return;
      const v = currentVerdict(got);
      cache[t.id] = { ...cache[t.id], checkin: v };
      verdicts.set(t.id, v);
      if (shows(v)) {
        candidates.push(withMetric(r.row, v));
        checks[t.id] = ["listed", today, t.g.gid]; // may still become a duplicate below
      } else checks[t.id] = [v.verdict === "gone" ? "x:check-in page gone (404)" : v.verdict, today, t.g.gid];
    } catch (e) {
      console.warn(`  cw-${t.id}: ${(e as Error).message} (left as before)`);
    } finally {
      if (++done % 100 === 0) {
        saveCache();
        console.log(`  …${done}/${todo.length} (${api.count} metadata, ${www.count} check-in pages, ${Math.round((Date.now() - t0) / 60000)} min)`);
      }
    }
  }
  await Promise.all(todo.map(handle));
  saveCache();

  // ── Duplicates ─────────────────────────────────────────────────────────────
  // Keep rows (listed before) first so a new clinic never displaces one.
  const keep = keepRows.filter((r) => keptIds.has(r.sourceId));
  const seen = new Map<string, Row>();
  const keyA = (c: Row) => (c.address ? `${c.address.toLowerCase().replace(/[^a-z0-9]/g, "")}|${c.zip}|${c.category}` : null);
  const keyB = (c: Row) => `${slugify(c.name)}|${c.lat.toFixed(3)}|${c.lng.toFixed(3)}`;
  for (const c of others.filter((o) => o.source === "clockwise" && o.gid !== null)) {
    const a = keyA(c);
    if (a) seen.set(a, c);
    seen.set(keyB(c), c);
  }
  for (const c of keep) {
    const a = keyA(c);
    if (a) seen.set(a, c);
    seen.set(keyB(c), c);
  }
  const otherStreet = new Map<string, Row>();
  for (const o of others) {
    const k = streetKey(o.address, o.zip);
    if (k) otherStreet.set(`${k}|${o.category}`, o);
  }
  const dupes: string[] = [];
  const added: Row[] = [];
  for (const c of candidates.sort((a, b) => Number(b.sourceId) - Number(a.sourceId))) {
    const a = keyA(c);
    const same = (a && seen.get(a)) || seen.get(keyB(c));
    const sk = streetKey(c.address, c.zip);
    const near =
      (sk && otherStreet.get(`${sk}|${c.category}`)) ||
      others.find((o) => o.category === c.category && haversineKm(c.lat, c.lng, o.lat, o.lng) < 0.075) ||
      [...keep, ...added].find((o) => o.category === c.category && haversineKm(c.lat, c.lng, o.lat, o.lng) < 0.075);
    const dup = same || near;
    if (dup) {
      dupes.push(`${c.name} (cw-${c.sourceId}) ≈ ${dup.name} (${dup.id})`);
      checks[c.sourceId] = [`x:duplicate of ${dup.id}`, today, c.gid!];
      continue;
    }
    if (a) seen.set(a, c);
    seen.set(keyB(c), c);
    added.push(c);
  }

  // ── Slugs, brand names ─────────────────────────────────────────────────────
  const mine = [...keep, ...added];
  const used = new Set(others.map((c) => c.slug));
  for (const c of mine) if (c.slug && !used.has(c.slug)) used.add(c.slug);
  else c.slug = "";
  for (const c of mine.filter((x) => !x.slug).sort((a, b) => a.state.localeCompare(b.state) || a.name.localeCompare(b.name) || Number(a.sourceId) - Number(b.sourceId))) {
    const n = slugify(c.name);
    const base = n.includes(c.citySlug) ? `${n}-${c.state.toLowerCase()}` : `${n}-${c.citySlug}-${c.state.toLowerCase()}`;
    let s = base;
    for (let i = 2; used.has(s); i++) s = `${base}-${i}`;
    used.add(s);
    c.slug = s;
  }
  // Brands that slugify alike are one brand: use the name the directory already shows.
  const brandDisplay = new Map<string, string>();
  for (const c of [...others, ...mine]) if (c.brand && !brandDisplay.has(c.brand.slug)) brandDisplay.set(c.brand.slug, c.brand.name);
  for (const c of mine) if (c.brand) c.brand = { ...c.brand, name: brandDisplay.get(c.brand.slug)! };

  const all = [...others, ...mine].sort((a, b) => a.slug.localeCompare(b.slug));
  fs.writeFileSync(DIR_PATH, JSON.stringify(all, null, 1) + "\n");

  // ── Feeds to scrape: hidden clinics' groups + chain-site clinics' groups ───
  const feedGroups = new Set<number>(mine.map((c) => c.gid!));
  const chainGroups = new Set<number>();
  let chainInFeeds = 0;
  for (const id of chainIds) {
    const f = inFeed.get(id);
    if (f) {
      feedGroups.add(f.g.gid);
      chainGroups.add(f.g.gid);
      chainInFeeds++;
    }
  }
  const state: HiddenState = {
    about:
      "ClockwiseMD clinics whose group page doesn't list them, read from the group's public wait feed (api.clockwisemd.com/v1/groups/{gid}/waits). Built by `npm run build-hidden-clinics -- <crawl-dir>` (scripts/build-hidden-list.ts). groups: the feeds the 30-minute scrape reads (one request per group per round), covering every listed hidden clinic (directory rows with feed: true) and the chain-site clinics (clockwise-chains.json) that appear in a feed; chainGroups: those carrying chain-site clinics. checks: per hospital id, [decision, date, gid] — listed | listed-not-shown (check-in page stopped showing the wait: the scrape records 'wait not published') | not-shown | new-page (check-in page shows no wait) | no-wait (no numeric wait in the feed at crawl time) | x:<excluded reason>.",
    built: new Date().toISOString(),
    groups: [...feedGroups].sort((a, b) => a - b),
    chainGroups: [...chainGroups].sort((a, b) => a - b),
    checks: Object.fromEntries(Object.entries(checks).sort((a, b) => Number(a[0]) - Number(b[0]))),
  };
  fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 0).replace(/("[0-9]+":\[)/g, "\n  $1") + "\n");

  // ── Report ─────────────────────────────────────────────────────────────────
  const byVerdict: Record<string, number> = {};
  for (const [v] of Object.values(checks)) {
    const k = v.startsWith("x:duplicate") ? "x:duplicate" : v;
    byVerdict[k] = (byVerdict[k] ?? 0) + 1;
  }
  const byCat = (cat: Category) => mine.filter((c) => c.category === cat).length;
  const byState = new Map<string, number>();
  for (const c of mine) byState.set(c.state, (byState.get(c.state) ?? 0) + 1);
  const byBrand = new Map<string, number>();
  for (const c of mine) byBrand.set(c.brand?.name ?? "(no brand)", (byBrand.get(c.brand?.name ?? "(no brand)") ?? 0) + 1);
  const wf = new Map<string, number>();
  for (const v of verdicts.values()) wf.set(`${v.verdict}${v.waitFormat ? ` (${v.waitFormat})` : ""}`, (wf.get(`${v.verdict}${v.waitFormat ? ` (${v.waitFormat})` : ""}`) ?? 0) + 1);
  console.log(`\nHidden-group clinics listed: ${mine.length} (was ${prevMine.size}; ${added.length} new): ${byCat("urgent_care")} urgent care, ${byCat("vet")} vet`);
  console.log(`  listed but check-in page no longer shows the wait: ${mine.filter((c) => checks[c.sourceId]?.[0] === "listed-not-shown").length}`);
  console.log(`Feeds to scrape: ${state.groups.length} groups (${chainInFeeds} chain-site clinics found in feeds)`);
  console.log("By state:", [...byState.entries()].sort((a, b) => b[1] - a[1]).map(([s, n]) => `${s} ${n}`).join(", "));
  console.log("Top brands:", [...byBrand.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([s, n]) => `${s} ${n}`).join(", "));
  console.log("Check-in pages this run:", Object.fromEntries(wf));
  console.log("Decisions (all clinics ever seen in hidden feeds):", byVerdict);
  if (Object.keys(counts).length) console.log("Other:", counts);
  if (dropped.length) console.warn(`Dropped (${dropped.length}):\n  ` + dropped.join("\n  "));
  if (dupes.length) console.log(`Duplicates skipped (${dupes.length}):\n  ` + dupes.slice(0, 60).join("\n  "));
  console.log(`Requests: ${api.count} api.clockwisemd.com, ${www.count} www.clockwisemd.com; ${Math.round((Date.now() - t0) / 1000)}s. Directory now ${all.length} clinics.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
