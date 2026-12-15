/**
 * One scrape round:
 *  - every ACTIVE ClockwiseMD group page (src/data/active-groups.json),
 *    sequentially, at most one request per second to clockwisemd.com;
 *  - CityMD's two JSON endpoints;
 *  - each health system's Epic MyChart "On My Way" page (src/data/epic-omw-orgs.json):
 *    one GET plus one POST per urgent-care reason for visit, sequential, at
 *    most one request per second overall.
 * Records one reading per clinic, then prunes raw history to 14 days.
 */
import { getDb } from "../src/lib/db";
import { seed } from "./seed";
import { makeRecorder } from "../src/lib/scrape/record";
import { fetchGroup, readState } from "../src/lib/scrape/clockwise";
import { fetchCityMdLocations, fetchCityMdWaits, cityMdStatus, todaysHours, CITYMD_TZ } from "../src/lib/scrape/citymd";
import { openOmw, fetchOmwDepartments, collectDepartments, readOmwState, OmwHttpError, type OmwOrg } from "../src/lib/scrape/epic";
import activeGroups from "../src/data/active-groups.json";
import epicOrgs from "../src/data/epic-omw-orgs.json";

const MIN_INTERVAL_MS = 1000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const t0 = Date.now();
  console.log(`[${new Date().toISOString()}] Starting scrape…`);
  const s = seed();
  console.log(`  Directory: ${s.clinics} clinics, ${s.brands} brands${s.removed ? `, removed ${s.removed}` : ""}`);

  const db = getDb();
  const rec = makeRecorder(db);
  const clinics = db.prepare("SELECT id, source, source_id, tz FROM clinics").all() as { id: string; source: string; source_id: string; tz: string }[];
  const cw = new Map(clinics.filter((c) => c.source === "clockwise").map((c) => [c.source_id, c]));
  const cmd = new Map(clinics.filter((c) => c.source === "citymd").map((c) => [c.source_id, c]));
  const epic = new Map(clinics.filter((c) => c.source === "epic").map((c) => [c.source_id, c]));
  const logRun = db.prepare("INSERT INTO scrape_runs (source, ok, readings, message) VALUES (?, ?, ?, ?)");

  // ── ClockwiseMD ────────────────────────────────────────────────────────────
  const done = new Set<string>();
  let cwReadings = 0;
  const errors: string[] = [];
  let last = 0;
  // MAX_GROUPS=n limits the round (for local testing only).
  const groupList = (activeGroups as number[]).slice(0, Number(process.env.MAX_GROUPS) || undefined);
  for (const gid of groupList) {
    const wait = last + MIN_INTERVAL_MS - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
    try {
      const r = await fetchGroup(gid);
      if (r.status === 429) {
        errors.push(`group ${gid}: 429 rate limited — stopping ClockwiseMD for this round`);
        break;
      }
      if (!r.hospitals) {
        errors.push(`group ${gid}: HTTP ${r.status}`);
        continue;
      }
      const tx = db.transaction(() => {
        for (const h of r.hospitals!) {
          const c = cw.get(String(h.hospital_id));
          if (!c || done.has(c.id)) continue;
          const st = readState(h);
          const res = rec.record(
            { clinicId: c.id, metric: "clockwise_range", status: st.status, waitLow: st.low, waitHigh: st.high, queueLength: st.queue, hoursText: st.hours },
            c.tz
          );
          if (res.inserted) {
            done.add(c.id);
            cwReadings++;
          } else if (res.reason) errors.push(`${c.id}: ${res.reason}`);
        }
      });
      tx();
    } catch (e) {
      errors.push(`group ${gid}: ${(e as Error).message}`);
    }
  }
  const missing = cw.size - done.size;
  const cwMsg = [...(missing ? [`${missing} clinics not found on their group page`] : []), ...errors].slice(0, 5).join("; ") || null;
  logRun.run("clockwise", errors.length < groupList.length / 2 ? 1 : 0, cwReadings, cwMsg);
  console.log(
    `  [ClockwiseMD] ${groupList.length} groups → ${cwReadings} readings${missing ? `, ${missing} missing` : ""} (${Math.round((Date.now() - t0) / 1000)}s)`
  );
  for (const e of errors.slice(0, 8)) console.log(`      ${e}`);

  // ── CityMD ─────────────────────────────────────────────────────────────────
  try {
    const [locs, waits] = await Promise.all([fetchCityMdLocations(), fetchCityMdWaits()]);
    let n = 0;
    const tx = db.transaction(() => {
      for (const l of locs) {
        const c = cmd.get(l.location_id);
        if (!c) continue;
        const w = waits[l.location_id];
        const status = cityMdStatus(l, w);
        const res = rec.record(
          {
            clinicId: c.id,
            metric: "citymd_walkin",
            status,
            waitLow: status === "open" ? w : null,
            waitHigh: status === "open" ? w : null,
            queueLength: null,
            hoursText: todaysHours(l),
          },
          CITYMD_TZ
        );
        if (res.inserted) n++;
      }
    });
    tx();
    logRun.run("citymd", 1, n, null);
    console.log(`  [CityMD] ${locs.length} locations, ${Object.keys(waits).length} waits → ${n} readings`);
  } catch (e) {
    logRun.run("citymd", 0, 0, (e as Error).message);
    console.log(`  [CityMD] FAILED: ${(e as Error).message}`);
  }

  // ── Epic MyChart On My Way ───────────────────────────────────────────────
  {
    const te = Date.now();
    const orgs = (epicOrgs as { orgs: OmwOrg[] }).orgs.filter((o) => o.urgentRfvs.length);
    const epicErrors: string[] = [];
    const seen = new Set<string>();
    let n = 0;
    let requests = 0;
    let lastE = 0;
    const paced = async <T>(fn: () => Promise<T>): Promise<T> => {
      const wait = lastE + MIN_INTERVAL_MS - Date.now();
      if (wait > 0) await sleep(wait);
      lastE = Date.now();
      requests++;
      return fn();
    };
    for (const org of orgs) {
      try {
        const sess = await paced(() => openOmw(org.base));
        const lists: Parameters<typeof collectDepartments>[1] = [];
        for (const r of org.urgentRfvs) {
          const rfv = sess.rfvs.find((x) => x.categoryValue === r.categoryValue) ?? sess.rfvs.find((x) => x.title === r.title);
          if (!rfv) {
            epicErrors.push(`${org.key}: reason "${r.title}" not offered`);
            continue;
          }
          lists.push({ rfv: r, depts: await paced(() => fetchOmwDepartments(sess, rfv.id, org.displayGroupIds)) });
        }
        const tx = db.transaction(() => {
          for (const [key, d] of collectDepartments(org, lists)) {
            const c = epic.get(`${org.key}:${key}`);
            if (!c || seen.has(c.id)) continue;
            const st = readOmwState(d);
            const res = rec.record(
              { clinicId: c.id, metric: "epic_omw", status: st.status, waitLow: st.low, waitHigh: st.high, queueLength: null, hoursText: st.hours, waitText: st.text },
              c.tz
            );
            if (res.inserted) {
              seen.add(c.id);
              n++;
            } else if (res.reason) epicErrors.push(`${c.id}: ${res.reason}`);
          }
        });
        tx();
      } catch (e) {
        // 403/429 or anything else: skip this org for the round, never retry.
        epicErrors.push(`${org.key}: ${e instanceof OmwHttpError ? `HTTP ${e.status}` : (e as Error).message}`);
      }
    }
    const missingE = epic.size - seen.size;
    const msg = [...(missingE ? [`${missingE} clinics not in their org's list`] : []), ...epicErrors].slice(0, 5).join("; ") || null;
    logRun.run("epic", epicErrors.length < orgs.length / 2 ? 1 : 0, n, msg);
    console.log(`  [Epic On My Way] ${orgs.length} orgs, ${requests} requests → ${n} readings${missingE ? `, ${missingE} missing` : ""} (${Math.round((Date.now() - te) / 1000)}s)`);
    for (const e of epicErrors.slice(0, 8)) console.log(`      ${e}`);
  }

  const pruned = db.prepare("DELETE FROM wait_readings WHERE scraped_at < datetime('now', '-14 days')").run();
  if (pruned.changes) console.log(`  Pruned ${pruned.changes} old readings`);
  db.prepare("DELETE FROM scrape_runs WHERE ran_at < datetime('now', '-14 days')").run();
  const open = (db.prepare("SELECT COUNT(*) c FROM latest WHERE status = 'open'").get() as { c: number }).c;
  console.log(`Done in ${Math.round((Date.now() - t0) / 1000)}s: ${open} clinics with a published wait right now.`);
  // Fold the WAL into the main file so the CI cache always holds a complete DB.
  db.pragma("wal_checkpoint(TRUNCATE)");
  db.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
