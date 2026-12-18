/**
 * Writes <dir>/live/waits.json (every clinic's latest reading, in the compact
 * format src/lib/live.ts reads) and <dir>/live/top.json (the homepage's
 * "shortest right now" lists). Pages are rebuilt a few times a day; this one
 * small file is what each 30-minute scrape uploads in between, and the pages
 * swap it in when they load.
 *
 *   npm run export-live -- [dir]     (default: out)
 */
import fs from "fs";
import path from "path";
import { getAllClinics, getLatestScrapeTime, hasWait, toLiveRow, topPosting } from "../src/lib/data/clinics";
import { longestKey, longestPosting } from "../src/lib/data/wait-logic";
import { METRIC_ORDER } from "../src/lib/metrics";
import type { LiveData, LiveReading, LiveTop } from "../src/lib/live";

const dir = process.argv[2] ?? "out";
const c: Record<string, LiveReading> = {};
for (const x of getAllClinics()) {
  if (!x.scraped_at || !x.status) continue;
  c[x.id] = [x.status, x.wait_low, x.wait_high, x.queue_length, x.hours_text, x.wait_text, x.scraped_at];
}
const t = getLatestScrapeTime();
if (!t) throw new Error("No readings in the database: refusing to write an empty live file");
const posting = getAllClinics().filter((x) => x.category === "urgent_care" && hasWait(x)).length;
const body: Omit<LiveData, "loadedAt"> = { t, c, posting };
const file = path.join(dir, "live", "waits.json");
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, JSON.stringify(body));
// The homepage's national lists (urgent care only), same rule as the build.
const uc = getAllClinics().filter((x) => x.category === "urgent_care");
const top: LiveTop = Object.fromEntries(METRIC_ORDER.map((m) => [m, topPosting(uc, m).map(toLiveRow)]));
// The homepage's "longest right now" list (ClockwiseMD estimates only).
top[longestKey("clockwise_range")] = longestPosting(uc, "clockwise_range").map(toLiveRow);
fs.writeFileSync(path.join(dir, "live", "top.json"), JSON.stringify(top));
console.log(`Wrote ${Object.keys(c).length} live readings (latest ${t}) to ${file} (${Math.round(fs.statSync(file).size / 1024)} KB)`);
