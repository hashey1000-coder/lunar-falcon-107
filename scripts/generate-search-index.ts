/**
 * Writes public/search-index.json — a compact static index that the search
 * box and Near-me page load on demand. Runs before `next build` ("prebuild").
 * Includes each clinic's wait as of the build (labeled with its metric).
 */
import fs from "fs";
import path from "path";
import { getAllClinics, getCities, hasWait } from "../src/lib/data/clinics";
import { STATE_BY_CODE } from "../src/lib/states";
import { clinicMetric, isCountMetric, type MetricType } from "../src/lib/metrics";
import { peopleInLine } from "../src/lib/utils";

/** One-letter metric code for the index (see SearchBar ClinicEntry.m). */
const M_CODE: Record<MetricType, string> = {
  clockwise_range: "w",
  citymd_walkin: "c",
  epic_omw: "e",
  pmp_walkin: "p",
  website_posted: "s",
  patients_in_line: "q",
};

const clinics = getAllClinics().map((c) => ({
  n: c.name,
  s: c.slug,
  c: c.city,
  st: c.state,
  la: Math.round(c.lat * 1e5) / 1e5,
  lo: Math.round(c.lng * 1e5) / 1e5,
  k: c.category === "vet" ? "v" : "u",
  m: M_CODE[clinicMetric(c)],
  ...(hasWait(c)
    ? isCountMetric(clinicMetric(c))
      ? { w: [c.queue_length, c.queue_length], t: peopleInLine(c.queue_length!) }
      : { w: [c.wait_low, c.wait_high], ...(c.wait_text ? { t: c.wait_text } : {}) }
    : { x: c.fresh ? c.status : "nodata" }),
}));
const cities = getCities().map((c) => ({ n: c.name, st: c.state, p: `/urgent-care/${STATE_BY_CODE[c.state].slug}/${c.slug}/`, k: c.count }));
// Optional output directory (default public/, before `next build`); the
// 30-minute live update writes it straight into out/.
const out = path.join(process.argv[2] ?? path.join(process.cwd(), "public"), "search-index.json");
fs.writeFileSync(out, JSON.stringify({ clinics, cities }));
console.log(`Wrote ${clinics.length} clinics + ${cities.length} cities to ${out}`);
