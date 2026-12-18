/**
 * Read the check-in page of each ClockwiseMD clinic listed from a group page
 * (see src/lib/scrape/clockwise-checkins.ts), unchecked clinics first, then
 * those last checked over RECHECK_DAYS ago; read what each active group page
 * prints for its clinics; and apply both to the directory. One request at a
 * time, 1.1 s apart (a second request when the check-in page redirects to the
 * appointment page).
 *
 *   npm run check-group-checkins -- [--limit N]
 */
import fs from "fs";
import path from "path";
import { fetchCheckinVerdict, currentVerdict, ClockwiseApiError, type CheckinVerdict } from "../src/lib/scrape/clockwise-api";
import { applyCheckins, readGroupDisplay, CHECKINS_PATH, RECHECK_DAYS, type CheckinState, type GroupDisplay } from "../src/lib/scrape/clockwise-checkins";
import { BROWSER_UA, groupUrl } from "../src/lib/scrape/clockwise";
import { makePacer } from "../src/lib/scrape/pace";

const DIR_PATH = path.join(process.cwd(), "src/data/clinics-us.json");
const STATE_PATH = path.join(process.cwd(), CHECKINS_PATH);
const li = process.argv.indexOf("--limit");
const LIMIT = li > 0 ? Number(process.argv[li + 1]) : Infinity;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Row = { id: string; name: string; source: string; sourceId: string; gid: number | null; feed?: unknown; metric?: string };

async function main() {
  const dir = JSON.parse(fs.readFileSync(DIR_PATH, "utf8")) as Row[];
  const state: CheckinState = fs.existsSync(STATE_PATH)
    ? JSON.parse(fs.readFileSync(STATE_PATH, "utf8"))
    : { about: "", checks: {} };
  state.about =
    "What each group-page ClockwiseMD clinic's own check-in page shows (hospital id → [verdict, wait format, date]). Built by `npm run check-group-checkins` (scripts/check-group-checkins.ts); applied by applyCheckins in src/lib/scrape/clockwise-checkins.ts.";
  const today = new Date().toISOString().slice(0, 10);
  const age = (id: string) => {
    const c = state.checks[id];
    return c ? (Date.now() - Date.parse(c[2])) / 86_400_000 : Infinity;
  };
  const targets = dir
    .filter((r) => r.source === "clockwise" && r.gid !== null && !r.feed)
    .map((r) => r.sourceId)
    .filter((id) => age(id) >= RECHECK_DAYS)
    .sort((a, b) => age(b) - age(a))
    .slice(0, LIMIT);
  console.log(`Check-in pages to read: ${targets.length}`);

  const www = makePacer(1100);
  let blocks = 0;
  let done = 0;
  const save = () => fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 0).replace(/("[0-9]+":\[)/g, "\n  $1") + "\n");
  for (const id of targets) {
    try {
      let v: { verdict: CheckinVerdict; waitFormat: string | null } = await www(() => fetchCheckinVerdict(id));
      if (v.verdict === "appointments") v = await www(() => fetchCheckinVerdict(id, "appointments"));
      v = currentVerdict(v);
      state.checks[id] = [v.verdict, v.waitFormat, today];
    } catch (e) {
      const st = e instanceof ClockwiseApiError ? e.status : 0;
      if (st === 403 || st === 429) {
        if (++blocks > 3) {
          console.warn(`HTTP ${st} again: stopping (progress saved)`);
          break;
        }
        console.warn(`HTTP ${st}: pausing 2 min`);
        await sleep(120_000);
        continue;
      }
      console.warn(`  ${id}: ${(e as Error).message}`);
    }
    if (++done % 50 === 0) {
      save();
      console.log(`  …${done}/${targets.length}`);
    }
  }
  save();

  const tally: Record<string, number> = {};
  for (const id of targets) {
    const v = state.checks[id]?.[0] ?? "error";
    tally[v] = (tally[v] ?? 0) + 1;
  }
  console.log("Verdicts this run:", tally);

  // What each group page carrying these clinics prints (one request per group).
  state.groups ??= {};
  const gids = [...new Set(dir.filter((r) => r.source === "clockwise" && r.gid !== null && !r.feed).map((r) => r.gid!))].sort((a, b) => a - b);
  let groupErrors = 0;
  for (const gid of gids) {
    try {
      const html = await www(async () => {
        const res = await fetch(groupUrl(gid), { headers: { "User-Agent": BROWSER_UA, Accept: "text/html,*/*" }, signal: AbortSignal.timeout(30_000) });
        if (!res.ok) throw new ClockwiseApiError(res.status, `group ${gid}`);
        return res.text();
      });
      state.groups[String(gid)] = readGroupDisplay(html, today);
    } catch (e) {
      groupErrors++;
      console.warn(`  group ${gid}: ${(e as Error).message} (keeping its previous reading)`);
    }
  }
  save();
  const gt: Record<string, number> = {};
  for (const gid of gids) {
    const g: GroupDisplay | undefined = state.groups[String(gid)];
    const k = !g ? "unknown" : g.template ?? (Object.keys(g.clinics).length ? "per-clinic" : "no template");
    gt[k] = (gt[k] ?? 0) + 1;
  }
  console.log(`Group pages: ${gids.length} read (${groupErrors} errors):`, gt);

  const { rows, dropped, counts } = applyCheckins(dir, state);
  for (const r of dropped) console.log(`  left out (no wait on its group page or check-in page): ${r.id} ${r.name} [${state.checks[r.sourceId]?.[0] ?? "unchecked"}]`);
  fs.writeFileSync(DIR_PATH, JSON.stringify(rows, null, 1) + "\n");
  console.log(`Directory: ${rows.length} clinics (${dropped.length} left out, ${counts} group-page clinics published as patients in line)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
