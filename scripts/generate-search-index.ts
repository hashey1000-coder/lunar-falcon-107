/**
 * Writes public/search-index.json — a compact static index that the search
 * box and Near-me page load on demand. Runs before `next build` ("prebuild").
 * Includes each clinic's wait as of the build (labeled with its metric).
 */
import fs from "fs";
import path from "path";
import { getAllClinics, getCities, hasWait } from "../src/lib/data/clinics";
import { STATE_BY_CODE } from "../src/lib/states";

const clinics = getAllClinics().map((c) => ({
  n: c.name,
  s: c.slug,
  c: c.city,
  st: c.state,
  la: Math.round(c.lat * 1e5) / 1e5,
  lo: Math.round(c.lng * 1e5) / 1e5,
  k: c.category === "vet" ? "v" : "u",
  m: c.source === "citymd" ? "c" : c.source === "epic" ? "e" : "w",
  ...(hasWait(c) ? { w: [c.wait_low, c.wait_high], ...(c.wait_text ? { t: c.wait_text } : {}) } : { x: c.fresh ? c.status : "nodata" }),
}));
const cities = getCities().map((c) => ({ n: c.name, st: c.state, p: `/urgent-care/${STATE_BY_CODE[c.state].slug}/${c.slug}/`, k: c.count }));
const out = path.join(process.cwd(), "public", "search-index.json");
fs.writeFileSync(out, JSON.stringify({ clinics, cities }));
console.log(`Wrote ${clinics.length} clinics + ${cities.length} cities to public/search-index.json`);
