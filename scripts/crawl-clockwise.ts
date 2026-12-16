/**
 * Crawl ClockwiseMD's public group pages (clockwisemd.com/groups/{gid}) into
 * a directory of {gid}.json snapshots for `npm run build-clinics`.
 *
 * Each group page embeds `var hsp_info = [...]`: every clinic in the group
 * with its live wait. Polite by design: one request at a time, 2 s apart.
 * Group ids are sequential (groups exist past 2,400); the crawl stops after
 * 150 404s in a row past the highest group seen, or at --max (default 10000,
 * a backstop: the 404 rule is what normally ends it). --from N resumes a crawl
 * into the same directory (files already there are kept).
 *
 *   npm run crawl-clockwise -- <out dir> [--from 1] [--max 10000]
 *
 * Run it in the US afternoon: clinics that are closed or not yet open post
 * "N/A" and are left out of the directory as new rows (existing rows stay).
 *
 * For every group page that exists it also reads the group's public wait feed
 * (api.clockwisemd.com/v1/groups/{gid}/waits) into {gid}.waits.json: the feed
 * also lists clinics the group page leaves out (see build-hidden-list.ts).
 * That is a different host, so feed requests run alongside the page crawl,
 * one at a time, 1.5 s apart; it adds no time to the crawl.
 */
import fs from "fs";
import path from "path";
import { BROWSER_UA } from "../src/lib/scrape/clockwise";
import { fetchGroupWaits, ClockwiseApiError } from "../src/lib/scrape/clockwise-api";
import { makePacer } from "../src/lib/scrape/pace";

const OUT = process.argv[2];
if (OUT?.startsWith("--")) {
  console.error("usage: crawl-clockwise <out dir> [--from N] [--max N]");
  process.exit(1);
}
const argNum = (flag: string, dflt: number) => {
  const i = process.argv.indexOf(flag);
  const v = i > 0 ? Number(process.argv[i + 1]) : dflt;
  if (!Number.isInteger(v) || v < 1) {
    console.error(`${flag} needs a positive integer`);
    process.exit(1);
  }
  return v;
};
const FROM_GID = argNum("--from", 1);
const MAX_GID = argNum("--max", 10000);
const GAP_MS = 2000;
const STOP_AFTER_404S = 150;

if (!OUT) {
  console.error("usage: crawl-clockwise <out dir> [--from N] [--max N]");
  process.exit(1);
}
fs.mkdirSync(OUT, { recursive: true });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function parseHspInfo(html: string): unknown[] {
  const marker = "var hsp_info = ";
  const i = html.indexOf(marker);
  if (i < 0) return [];
  // The array is followed by ";" — find the matching close bracket.
  const s = html.slice(i + marker.length);
  let depth = 0;
  let inStr = false;
  for (let j = 0; j < s.length; j++) {
    const ch = s[j];
    if (inStr) {
      if (ch === "\\") j++;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "[" || ch === "{") depth++;
    else if (ch === "]" || ch === "}") {
      depth--;
      if (depth === 0) return JSON.parse(s.slice(0, j + 1)) as unknown[];
    }
  }
  return [];
}

// Group wait feeds (api.clockwisemd.com), side by side with the page crawl.
const feedPace = makePacer(1500);
const feedJobs: Promise<void>[] = [];
let feedBlocks = 0;
let feedsStopped = false;
let feeds = 0;
let feedClinics = 0;
function queueFeed(gid: number) {
  if (feedsStopped) return;
  const job = async (retry: boolean): Promise<void> => {
    if (feedsStopped) return;
    try {
      const f = await feedPace(() => fetchGroupWaits(gid));
      fs.writeFileSync(path.join(OUT, `${gid}.waits.json`), JSON.stringify({ gid, hospitals: f.hospitals ?? [] }));
      feeds++;
      feedClinics += f.hospitals?.length ?? 0;
    } catch (e) {
      const st = e instanceof ClockwiseApiError ? e.status : 0;
      if (st === 403 || st === 429) {
        if (++feedBlocks > 3) {
          feedsStopped = true;
          console.warn(`  feed ${gid}: HTTP ${st} again: stopping the feed pass (pages carry on)`);
          return;
        }
        console.warn(`  feed ${gid}: HTTP ${st}, pausing feeds 2 min`);
        await feedPace(() => sleep(120_000));
        return job(retry);
      }
      if (st === 404) return; // group without a feed
      console.warn(`  feed ${gid}: ${(e as Error).message}`);
      if (retry) {
        await feedPace(() => sleep(15_000));
        return job(false);
      }
    }
  };
  feedJobs.push(job(true));
}

async function main() {
  let misses = 0;
  let groups = 0;
  let clinics = 0;
  let blocks = 0;
  let retried = -1;
  for (let gid = FROM_GID; gid <= MAX_GID; gid++) {
    const file = path.join(OUT, `${gid}.json`);
    try {
      const res = await fetch(`https://www.clockwisemd.com/groups/${gid}`, {
        headers: { "User-Agent": BROWSER_UA, Accept: "text/html,*/*" },
        signal: AbortSignal.timeout(30_000),
      });
      if (res.status === 404) {
        misses++;
      } else if (res.status === 429 || res.status === 403) {
        if (++blocks > 3) throw new Error(`HTTP ${res.status} again at gid ${gid}: stopping the crawl`);
        console.warn(`  ${gid}: HTTP ${res.status}, pausing 2 min`);
        await sleep(120_000);
        gid--; // retry the same group once the pause is over
        continue;
      } else if (!res.ok) {
        console.warn(`  ${gid}: HTTP ${res.status}`);
      } else {
        misses = 0;
        const html = await res.text();
        const title = (html.match(/<title>([^<]*)/)?.[1] ?? "").replace(/\s*\|\s*Clock[Ww]ise\.MD\s*$/, "").trim();
        const hospitals = parseHspInfo(html);
        fs.writeFileSync(file, JSON.stringify({ gid, title, hospitals }));
        queueFeed(gid);
        groups++;
        clinics += hospitals.length;
      }
    } catch (e) {
      if ((e as Error).message.includes("stopping the crawl")) throw e;
      console.warn(`  ${gid}: ${(e as Error).message}`);
      // Network errors and timeouts come in short bursts: retry the group once
      // after a pause instead of silently losing every clinic in it.
      if (retried !== gid) {
        retried = gid;
        await sleep(15_000);
        gid--;
        continue;
      }
    }
    if (misses >= STOP_AFTER_404S) {
      console.log(`  stop: ${STOP_AFTER_404S} consecutive 404s at gid ${gid}`);
      break;
    }
    if (gid % 100 === 0) console.log(`  …gid ${gid}: ${groups} groups, ${clinics} clinic entries`);
    await sleep(GAP_MS);
  }
  await Promise.all(feedJobs);
  console.log(`Crawled ${groups} groups, ${clinics} clinic entries → ${OUT}`);
  console.log(`Group wait feeds: ${feeds} read, ${feedClinics} clinic entries${feedsStopped ? " (stopped early: blocked)" : ""}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
