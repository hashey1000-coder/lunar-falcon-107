/**
 * One scrape round. Each source runs on its own (they are different hosts, so
 * they run side by side to keep the round short); requests to any one host
 * are sequential and spaced out:
 *  - ClockwiseMD group pages (www.clockwisemd.com): every ACTIVE group
 *    (src/data/active-groups.json), ≥1 s apart;
 *  - ClockwiseMD API (api.clockwisemd.com): /v1/hospitals/{id}/waits for
 *    clinics found on chain websites (gid null in the directory), ≥1 s apart,
 *    skipping them in the chain's quiet hours (src/data/clockwise-chains.json);
 *  - CityMD's two JSON endpoints;
 *  - each health system's Epic MyChart "On My Way" page
 *    (src/data/epic-omw-orgs.json): one GET plus one POST per urgent-care
 *    reason for visit, sequential, ≥1 s apart;
 *  - PM Pediatric Care's location finder, Exer Urgent Care's locations page,
 *    Ohio State Wexner's and Nationwide Children's urgent care pages: one
 *    request each.
 * Records one reading per clinic, then prunes raw history to 14 days. Prints
 * the time each source took.
 */
import { getDb } from "../src/lib/db";
import { seed } from "./seed";
import { makeRecorder, type Reading } from "../src/lib/scrape/record";
import { fetchGroup, readState } from "../src/lib/scrape/clockwise";
import { fetchHospitalWaits, readApiWaits, inQuietHours, ClockwiseApiError, type ClockwiseChain } from "../src/lib/scrape/clockwise-api";
import { fetchCityMdLocations, fetchCityMdWaits, cityMdStatus, todaysHours, CITYMD_TZ } from "../src/lib/scrape/citymd";
import { openOmw, fetchOmwDepartments, collectDepartments, readOmwState, OmwHttpError, type OmwOrg } from "../src/lib/scrape/epic";
import { fetchPmpLocations, readPmpState } from "../src/lib/scrape/pmp";
import { fetchExerPage, readExerState } from "../src/lib/scrape/exer";
import { fetchOsuLocations, fetchNchLocations, readPostedWait, type SiteLocation } from "../src/lib/scrape/health-sites";
import { makePacer } from "../src/lib/scrape/pace";
import { clinicMetric } from "../src/lib/metrics";
import activeGroups from "../src/data/active-groups.json";
import epicOrgs from "../src/data/epic-omw-orgs.json";
import directory from "../src/data/clinics-us.json";
import chainsJson from "../src/data/clockwise-chains.json";
import type { DirectoryClinic } from "./build-clinic-list";

const MIN_INTERVAL_MS = 1000;

type ClinicRow = { id: string; source: string; source_id: string; tz: string; wait_metric: string | null };

interface SourceResult {
  name: string;
  key: string;
  ok: boolean;
  readings: number;
  requests: number;
  seconds: number;
  message: string | null;
  errors: string[];
}

async function main() {
  const t0 = Date.now();
  console.log(`[${new Date().toISOString()}] Starting scrape…`);
  const s = seed();
  console.log(`  Directory: ${s.clinics} clinics, ${s.brands} brands${s.removed ? `, removed ${s.removed}` : ""}`);

  const db = getDb();
  const rec = makeRecorder(db);
  const clinics = db.prepare("SELECT id, source, source_id, tz, wait_metric FROM clinics").all() as ClinicRow[];
  const bySource = (src: string) => new Map(clinics.filter((c) => c.source === src).map((c) => [c.source_id, c]));
  const logRun = db.prepare("INSERT INTO scrape_runs (source, ok, readings, message) VALUES (?, ?, ?, ?)");
  const record = (c: ClinicRow, r: Omit<Reading, "clinicId" | "metric">) => rec.record({ clinicId: c.id, metric: clinicMetric(c), ...r }, c.tz);

  // Chain-site ClockwiseMD clinics (gid null) are read from the API, not a group page.
  const dir = directory as unknown as DirectoryClinic[];
  const apiIds = new Set(dir.filter((c) => c.source === "clockwise" && c.gid === null).map((c) => c.sourceId));
  const chainOf = new Map<string, ClockwiseChain>();
  for (const ch of (chainsJson as { chains: (ClockwiseChain & { hospitalIds: number[] })[] }).chains) for (const id of ch.hospitalIds) chainOf.set(String(id), ch);

  // ── ClockwiseMD group pages ────────────────────────────────────────────────
  async function clockwiseGroups(): Promise<SourceResult> {
    const ts = Date.now();
    const cw = new Map([...bySource("clockwise")].filter(([sid]) => !apiIds.has(sid)));
    const pace = makePacer(MIN_INTERVAL_MS);
    const done = new Set<string>();
    let n = 0;
    const errors: string[] = [];
    // MAX_GROUPS=n limits the round (for local testing only).
    const groupList = (activeGroups as number[]).slice(0, Number(process.env.MAX_GROUPS) || undefined);
    for (const gid of groupList) {
      try {
        const r = await pace(() => fetchGroup(gid));
        if (r.status === 429) {
          errors.push(`group ${gid}: 429 rate limited — stopping ClockwiseMD for this round`);
          break;
        }
        if (!r.hospitals) {
          errors.push(`group ${gid}: HTTP ${r.status}`);
          continue;
        }
        db.transaction(() => {
          for (const h of r.hospitals!) {
            const c = cw.get(String(h.hospital_id));
            if (!c || done.has(c.id)) continue;
            const st = readState(h);
            const res = record(c, { status: st.status, waitLow: st.low, waitHigh: st.high, queueLength: st.queue, hoursText: st.hours });
            if (res.inserted) {
              done.add(c.id);
              n++;
            } else if (res.reason) errors.push(`${c.id}: ${res.reason}`);
          }
        })();
      } catch (e) {
        errors.push(`group ${gid}: ${(e as Error).message}`);
      }
    }
    const missing = cw.size - done.size;
    return {
      name: "ClockwiseMD groups",
      key: "clockwise",
      ok: errors.length < groupList.length / 2,
      readings: n,
      requests: pace.count,
      seconds: (Date.now() - ts) / 1000,
      message: [`${groupList.length} groups`, ...(missing ? [`${missing} clinics not found on their group page`] : []), ...errors].slice(0, 5).join("; "),
      errors,
    };
  }

  // ── ClockwiseMD API (chain-site clinics) ───────────────────────────────────
  async function clockwiseApi(): Promise<SourceResult> {
    const ts = Date.now();
    const list = [...bySource("clockwise").values()].filter((c) => apiIds.has(c.source_id));
    const pace = makePacer(MIN_INTERVAL_MS);
    let n = 0;
    let skipped = 0;
    const errors: string[] = [];
    for (const c of list) {
      // In the chain's quiet window (no clinic open) record closed without a request.
      if (inQuietHours(chainOf.get(c.source_id)?.quietHours, c.tz)) {
        record(c, { status: "closed", waitLow: null, waitHigh: null, queueLength: null, hoursText: null });
        skipped++;
        n++;
        continue;
      }
      try {
        const w = await pace(() => fetchHospitalWaits(c.source_id));
        const st = readApiWaits(w, null);
        const res = record(c, { status: st.status, waitLow: st.low, waitHigh: st.high, queueLength: st.queue, hoursText: st.hours });
        if (res.inserted) n++;
        else if (res.reason) errors.push(`${c.id}: ${res.reason}`);
      } catch (e) {
        if (e instanceof ClockwiseApiError && e.status === 429) {
          errors.push(`${c.id}: 429 rate limited — stopping the ClockwiseMD API for this round`);
          break;
        }
        errors.push(`${c.id}: ${(e as Error).message}`);
      }
    }
    return {
      name: "ClockwiseMD API (chain sites)",
      key: "clockwise_api",
      ok: errors.length < Math.max(1, (list.length - skipped) / 2),
      readings: n,
      requests: pace.count,
      seconds: (Date.now() - ts) / 1000,
      message: [`${list.length} clinics, ${skipped} in quiet hours (no request)`, ...errors].slice(0, 5).join("; "),
      errors,
    };
  }

  // ── CityMD ─────────────────────────────────────────────────────────────────
  async function cityMd(): Promise<SourceResult> {
    const ts = Date.now();
    const cmd = bySource("citymd");
    const locs = await fetchCityMdLocations();
    const waits = await fetchCityMdWaits();
    let n = 0;
    db.transaction(() => {
      for (const l of locs) {
        const c = cmd.get(l.location_id);
        if (!c) continue;
        const w = waits[l.location_id];
        const status = cityMdStatus(l, w);
        const res = rec.record(
          { clinicId: c.id, metric: "citymd_walkin", status, waitLow: status === "open" ? w : null, waitHigh: status === "open" ? w : null, queueLength: null, hoursText: todaysHours(l) },
          CITYMD_TZ,
        );
        if (res.inserted) n++;
      }
    })();
    return { name: "CityMD", key: "citymd", ok: true, readings: n, requests: 2, seconds: (Date.now() - ts) / 1000, message: `${locs.length} locations, ${Object.keys(waits).length} waits`, errors: [] };
  }

  // ── Epic MyChart On My Way ─────────────────────────────────────────────────
  async function epicOmw(): Promise<SourceResult> {
    const ts = Date.now();
    const epic = bySource("epic");
    const orgs = (epicOrgs as { orgs: OmwOrg[] }).orgs.filter((o) => o.urgentRfvs.length);
    const errors: string[] = [];
    const seen = new Set<string>();
    let n = 0;
    // Orgs are read one after another (one pacer), as before.
    const pace = makePacer(MIN_INTERVAL_MS);
    for (const org of orgs) {
      try {
        const sess = await pace(() => openOmw(org.base));
        const lists: Parameters<typeof collectDepartments>[1] = [];
        for (const r of org.urgentRfvs) {
          const rfv = sess.rfvs.find((x) => x.categoryValue === r.categoryValue) ?? sess.rfvs.find((x) => x.title === r.title);
          if (!rfv) {
            errors.push(`${org.key}: reason "${r.title}" not offered`);
            continue;
          }
          lists.push({ rfv: r, depts: await pace(() => fetchOmwDepartments(sess, rfv.id, org.displayGroupIds)) });
        }
        db.transaction(() => {
          for (const [key, d] of collectDepartments(org, lists)) {
            const c = epic.get(`${org.key}:${key}`);
            if (!c || seen.has(c.id)) continue;
            const st = readOmwState(d, org);
            const res = record(c, { status: st.status, waitLow: st.low, waitHigh: st.high, queueLength: st.queue, hoursText: st.hours, waitText: st.text });
            if (res.inserted) {
              seen.add(c.id);
              n++;
            } else if (res.reason) errors.push(`${c.id}: ${res.reason}`);
          }
        })();
      } catch (e) {
        // 403/429 or anything else: skip this org for the round, never retry.
        errors.push(`${org.key}: ${e instanceof OmwHttpError ? `HTTP ${e.status}` : (e as Error).message}`);
      }
    }
    const missing = epic.size - seen.size;
    return {
      name: "Epic On My Way",
      key: "epic",
      ok: errors.length < orgs.length / 2,
      readings: n,
      requests: pace.count,
      seconds: (Date.now() - ts) / 1000,
      message: [`${orgs.length} orgs`, ...(missing ? [`${missing} clinics not in their org's list`] : []), ...errors].slice(0, 5).join("; "),
      errors,
    };
  }

  // ── PM Pediatric Care ──────────────────────────────────────────────────────
  async function pmp(): Promise<SourceResult> {
    const ts = Date.now();
    const rows = bySource("pmp");
    const list = await fetchPmpLocations();
    let n = 0;
    const errors: string[] = [];
    db.transaction(() => {
      for (const l of list) {
        const c = rows.get(l.locationId);
        if (!c) continue;
        const st = readPmpState(l);
        const res = record(c, { status: st.status, waitLow: st.low, waitHigh: st.high, queueLength: null, hoursText: st.hours, waitText: st.text });
        if (res.inserted) n++;
        else if (res.reason) errors.push(`${c.id}: ${res.reason}`);
      }
    })();
    const missing = rows.size - n;
    return { name: "PM Pediatric Care", key: "pmp", ok: true, readings: n, requests: 1, seconds: (Date.now() - ts) / 1000, message: [`${list.length} locations`, ...(missing ? [`${missing} listed clinics missing`] : []), ...errors].slice(0, 5).join("; "), errors };
  }

  // ── Exer Urgent Care ───────────────────────────────────────────────────────
  async function exer(): Promise<SourceResult> {
    const ts = Date.now();
    const rows = bySource("exer");
    const page = await fetchExerPage();
    let n = 0;
    const errors: string[] = [];
    db.transaction(() => {
      for (const sv of Object.values(page.solv)) {
        const c = rows.get(String(sv.post_id));
        if (!c) continue;
        const st = readExerState(sv, page.cards.get(String(sv.post_id)));
        const res = record(c, { status: st.status, waitLow: null, waitHigh: null, queueLength: st.queue, hoursText: st.hours });
        if (res.inserted) n++;
        else if (res.reason) errors.push(`${c.id}: ${res.reason}`);
      }
    })();
    const missing = rows.size - n;
    return { name: "Exer Urgent Care", key: "exer", ok: true, readings: n, requests: 1, seconds: (Date.now() - ts) / 1000, message: [`${Object.keys(page.solv).length} locations`, ...(missing ? [`${missing} listed clinics missing`] : []), ...errors].slice(0, 5).join("; "), errors };
  }

  // ── Health-system websites ─────────────────────────────────────────────────
  async function site(source: "osu" | "nationwide", name: string, fetcher: () => Promise<SiteLocation[]>): Promise<SourceResult> {
    const ts = Date.now();
    const rows = bySource(source);
    const list = await fetcher();
    let n = 0;
    const errors: string[] = [];
    db.transaction(() => {
      for (const l of list) {
        const c = rows.get(l.key);
        if (!c) continue;
        const st = readPostedWait(l.posted);
        // Text we can't read as a time is left out (and logged), not guessed.
        if (st.status === "unavailable" && l.posted) errors.push(`${c.id}: unrecognised "${l.posted}"`);
        const res = record(c, { status: st.status, waitLow: st.low, waitHigh: st.high, queueLength: null, hoursText: null, waitText: st.text });
        if (res.inserted) n++;
        else if (res.reason) errors.push(`${c.id}: ${res.reason}`);
      }
    })();
    const missing = rows.size - n;
    return { name, key: source, ok: true, readings: n, requests: 1, seconds: (Date.now() - ts) / 1000, message: [`${list.length} locations`, ...(missing ? [`${missing} listed clinics missing`] : []), ...errors].slice(0, 5).join("; "), errors };
  }

  const guard = (name: string, key: string, fn: () => Promise<SourceResult>) =>
    fn().catch((e): SourceResult => ({ name, key, ok: false, readings: 0, requests: 0, seconds: (Date.now() - t0) / 1000, message: (e as Error).message, errors: [(e as Error).message] }));

  const results = await Promise.all([
    guard("ClockwiseMD groups", "clockwise", clockwiseGroups),
    guard("ClockwiseMD API (chain sites)", "clockwise_api", clockwiseApi),
    guard("CityMD", "citymd", cityMd),
    guard("Epic On My Way", "epic", epicOmw),
    guard("PM Pediatric Care", "pmp", pmp),
    guard("Exer Urgent Care", "exer", exer),
    guard("Ohio State Wexner", "osu", () => site("osu", "Ohio State Wexner", fetchOsuLocations)),
    guard("Nationwide Children's", "nationwide", () => site("nationwide", "Nationwide Children's", fetchNchLocations)),
  ]);

  for (const r of results) {
    logRun.run(r.key, r.ok ? 1 : 0, r.readings, r.message);
    console.log(`  [${r.name}] ${r.readings} readings, ${r.requests} requests, ${Math.round(r.seconds)}s${r.ok ? "" : " — FAILED"}${r.message ? ` (${r.message.slice(0, 160)})` : ""}`);
    for (const e of r.errors.slice(0, 6)) console.log(`      ${e}`);
  }

  const pruned = db.prepare("DELETE FROM wait_readings WHERE scraped_at < datetime('now', '-14 days')").run();
  if (pruned.changes) console.log(`  Pruned ${pruned.changes} old readings`);
  db.prepare("DELETE FROM scrape_runs WHERE ran_at < datetime('now', '-14 days')").run();
  const open = (db.prepare("SELECT COUNT(*) c FROM latest WHERE status = 'open'").get() as { c: number }).c;
  console.log(`Done in ${Math.round((Date.now() - t0) / 1000)}s: ${open} clinics with a published figure right now.`);
  // Fold the WAL into the main file so the CI cache always holds a complete DB.
  db.pragma("wal_checkpoint(TRUNCATE)");
  db.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
