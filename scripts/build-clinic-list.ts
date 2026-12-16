/**
 * Builds the clinic directory: src/data/clinics-us.json + src/data/active-groups.json.
 *
 * Input: a directory of crawled ClockwiseMD group snapshots ({gid}.json, each
 * { gid, title, hospitals: [...hsp_info] }) — pass it as the first argument or
 * CRAWL_DIR. CityMD's location list is fetched live (one request).
 *
 *   npx tsx scripts/build-clinic-list.ts /path/to/groups
 *
 * Epic On My Way rows (source "epic") are kept as they are; rebuild them with
 * `npm run build-epic-clinics` afterwards to re-check duplicates.
 */
import fs from "fs";
import path from "path";
import { classify, PUBLISHED_CATEGORIES, CATEGORY_LABEL, type Category } from "../src/lib/categories";
import { normalizeState, clinicTz } from "../src/lib/states";
import { slugify } from "../src/lib/utils";
import { checkinUrl, decodeEntities, parseWaitRange, stripTags, type HspInfo } from "../src/lib/scrape/clockwise";
import { fetchCityMdLocations, parseCityMdAddress, DAYS } from "../src/lib/scrape/citymd";
import type { MetricType } from "../src/lib/metrics";

export interface DirectoryClinic {
  id: string;
  /**
   * clockwise: ClockwiseMD (group pages, or hospital ids from chain sites:
   * gid null); citymd; epic (MyChart On My Way); pmp (PM Pediatric Care);
   * exer (Exer Urgent Care); osu (Ohio State Wexner); nationwide (Nationwide
   * Children's).
   */
  source: "clockwise" | "citymd" | "epic" | "pmp" | "exer" | "osu" | "nationwide";
  sourceId: string;
  /** ClockwiseMD group whose page carries this clinic in the scrape. */
  gid: number | null;
  name: string;
  slug: string;
  category: Category;
  brand: { name: string; slug: string } | null;
  address: string | null;
  city: string;
  citySlug: string;
  state: string;
  zip: string | null;
  phone: string | null;
  lat: number;
  lng: number;
  tz: string;
  checkinUrl: string | null;
  website: string | null;
  weeklyHours: Record<string, string> | null;
  /** Overrides the source's default metric (metrics.ts metricForSource). */
  metric?: MetricType;
}

/** ClockwiseMD rows this script builds from the group crawl (chain-site ids have gid null). */
const builtHere = (c: Pick<DirectoryClinic, "source" | "gid">) => c.source === "clockwise" && c.gid !== null;

const CRAWL_DIR = process.argv[2] || process.env.CRAWL_DIR;
if (!CRAWL_DIR || !fs.existsSync(CRAWL_DIR)) {
  console.error("Usage: tsx scripts/build-clinic-list.ts <crawl-dir with {gid}.json files>");
  process.exit(1);
}

const JUNK = /\b(demo|test|testing facility|sandbox|training|dummy|fake|deactivated|inactive|do not use|template|copy of|copy|not currently in use|not in use|do not book)\b/i;
const JUNK_GROUP = /(\b(demo|sandbox|test|training|template)\b|boot ?camp|imaad's group|jordan's scheduled care)/i;
// Placeholder addresses/cities used by vendor training accounts.
// Groups that are vendor demo accounts despite a normal-looking title
// (gid 5 "Atlanta Area Locations" holds "Millennium Lab Demo" and unrelated sites).
const EXCLUDED_GROUPS = new Set([5]);
const JUNK_PLACE = /(\btest\b|snowman|memory ln|immediateville|north pole|yellow (dr|ln)|tencare ave|^1234 st\b)/i;
const GENERIC_GROUP = /(area locations|all locations|^locations?$|clockwise|^group\b|^\s*$|^urgent care$|^home$)/i;
const CARE_WORD =
  /(urgent|care|clinic|medical|\bmed\b|health|express|doctor|immediate|hospital|\bvet|animal|\bpet|\blab|physician|\bmd\b|afc|\ber\b|emergency|walk)/i;

function cleanName(s: string): string {
  return decodeEntities(s)
    .replace(/\(?\bDEACTIVATED\b\)?/gi, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([,)])/g, "$1")
    .replace(/^[\s\-–—]+|[\s\-–—]+$/g, "")
    .trim();
}

function cleanBrand(title: string): string {
  return cleanName(title)
    .replace(/\s*[-–—]\s*[A-Z]{2}$/, "") // "NextCare - NC"
    .replace(/\s*[-–—]\s*(demo|old|new)$/i, "")
    .replace(/\s*[-–—]\s*DRX\d+$/i, "") // franchise codes
    .trim();
}

function titleCaseCity(c: string): string {
  const t = c.replace(/\s+/g, " ").trim();
  if (t !== t.toUpperCase() && t !== t.toLowerCase()) return t;
  return t.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\bMc([a-z])/g, (_, x) => `Mc${x.toUpperCase()}`);
}

function formatPhone(raw: string): string | null {
  const d = stripTags(raw).replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  if (d.length !== 10) return stripTags(raw) || null;
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

interface Snapshot {
  gid: number;
  title: string;
  hospitals: HspInfo[];
}

function loadGroups(dir: string): Snapshot[] {
  const out: Snapshot[] = [];
  for (const f of fs.readdirSync(dir)) {
    if (!/^\d+\.json$/.test(f)) continue;
    try {
      const g = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) as Snapshot;
      if (Array.isArray(g.hospitals) && g.hospitals.length) out.push({ ...g, title: decodeEntities(g.title ?? "") });
    } catch {
      console.warn(`  skip unreadable ${f}`);
    }
  }
  return out.sort((a, b) => a.gid - b.gid);
}

async function main() {
  const groups = loadGroups(CRAWL_DIR!);
  console.log(`Loaded ${groups.length} non-empty groups from ${CRAWL_DIR}`);

  // hospital_id → occurrences across groups
  const occ = new Map<number, { h: HspInfo; g: Snapshot }[]>();
  for (const g of groups) {
    for (const h of g.hospitals) {
      const id = Number(h.hospital_id);
      if (!id) continue;
      const list = occ.get(id) ?? [];
      list.push({ h, g });
      occ.set(id, list);
    }
  }
  console.log(`  ${occ.size} distinct ClockwiseMD clinics`);

  const drop: Record<string, number> = {};
  const bump = (k: string) => (drop[k] = (drop[k] ?? 0) + 1);
  const all: (DirectoryClinic & { hadWait: boolean })[] = [];
  // Clinics already in the directory stay, even if they weren't posting a wait
  // (or had wait display switched off) at crawl time: clinics toggle both
  // during the day, and dropping them would make live pages vanish.
  const prevDirPath = path.join(process.cwd(), "src/data/clinics-us.json");
  const prevCw = new Set(
    fs.existsSync(prevDirPath)
      ? (JSON.parse(fs.readFileSync(prevDirPath, "utf8")) as DirectoryClinic[]).filter(builtHere).map((c) => c.id)
      : [],
  );

  for (const [hid, list] of occ) {
    const h = list[0].h;
    const rawName = h.hospital_name ?? "";
    if (JUNK.test(rawName)) {
      bump("deactivated/test/demo name");
      continue;
    }
    if (JUNK_PLACE.test(`${h.address_1} ${h.city}`) || /^\D*(\d)\1{2}\D*\1{3}\D*\1{4}\D*$/.test(stripTags(h.phone_number))) {
      bump("placeholder address (training account)");
      continue;
    }
    const realGroups = list.filter((o) => !JUNK_GROUP.test(o.g.title) && !EXCLUDED_GROUPS.has(o.g.gid));
    if (!realGroups.length) {
      bump("only in demo/test groups");
      continue;
    }
    const state = normalizeState(h.state);
    if (!state) {
      bump("not a US state");
      continue;
    }
    const [lat, lng] = Array.isArray(h.coords) ? h.coords.map(Number) : [NaN, NaN];
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0) || lat < 17 || lat > 72 || lng > -64 || lng < -180) {
      bump("no usable coordinates");
      continue;
    }
    const hadWait = list.some((o) => o.h["show_wait_time?"] && parseWaitRange(o.h.current_wait) !== null);
    const showsWait = list.some((o) => o.h["show_wait_time?"]);
    if (!showsWait && prevCw.has(`cw-${hid}`)) bump("kept: listed before, wait display off at crawl time");
    if (!showsWait && !prevCw.has(`cw-${hid}`)) {
      bump("wait display switched off");
      continue;
    }

    // Brand: the largest real, non-generic group carrying this clinic.
    const named = realGroups
      .filter((o) => !GENERIC_GROUP.test(o.g.title.trim()))
      .sort((a, b) => b.g.hospitals.length - a.g.hospitals.length || a.g.gid - b.g.gid);
    const home = named[0] ?? realGroups.sort((a, b) => b.g.hospitals.length - a.g.hospitals.length || a.g.gid - b.g.gid)[0];
    let brandName = named[0] ? cleanBrand(named[0].g.title) : null;
    let name = cleanName(rawName);
    // "CUMMING URGENT CARE" → "Cumming Urgent Care"
    if (name === name.toUpperCase() && /[A-Z]{4}/.test(name)) name = titleCaseCity(name.toLowerCase()).replace(/\b(Afc|Md|Er|Llc|Pc)\b/g, (m) => m.toUpperCase());
    // A "Brand - Location" clinic name usually carries the consumer-facing
    // brand; prefer it unless the group's brand is already part of it.
    const prefix = / [-–—] /.test(name) ? name.split(/ [-–—] /)[0].trim() : null;
    if (prefix && CARE_WORD.test(prefix) && prefix.split(" ").length >= 2) {
      if (!brandName || !prefix.toLowerCase().includes(brandName.toLowerCase())) brandName = prefix;
    } else if (!brandName && prefix) brandName = prefix;
    if (brandName && !CARE_WORD.test(name) && !name.toLowerCase().includes(brandName.toLowerCase())) {
      name = `${brandName} – ${name}`;
    }
    // No brand and a bare place name ("Baybrook"): say what it is rather than
    // inventing a brand.
    const category = classify(name, home.g.title);
    if (!brandName && !CARE_WORD.test(name)) name = `${category === "vet" ? "Animal hospital" : "Urgent care"} – ${name}`;
    const city = titleCaseCity(stripTags(h.city));
    const street = [stripTags(h.address_1), stripTags(h.address_2)].filter(Boolean).join(", ");
    all.push({
      id: `cw-${hid}`,
      source: "clockwise",
      sourceId: String(hid),
      gid: home.g.gid,
      name,
      slug: "",
      category,
      brand: brandName ? { name: brandName, slug: slugify(brandName) } : null,
      address: street || null,
      city,
      citySlug: slugify(city),
      state,
      zip: (h.zip ?? "").trim().slice(0, 10) || null,
      phone: formatPhone(h.phone_number ?? ""),
      lat,
      lng,
      tz: clinicTz(state, lat, lng),
      checkinUrl: checkinUrl(hid),
      website: null,
      weeklyHours: null,
      hadWait,
    });
  }

  // Duplicates: same street address + zip (or same name at the same spot).
  // Prefer the copy that published a wait, then the newer hospital_id.
  const seen = new Map<string, (typeof all)[number]>();
  for (const c of all.sort((a, b) => Number(b.hadWait) - Number(a.hadWait) || Number(b.sourceId) - Number(a.sourceId))) {
    const k1 = `${(c.address ?? "").toLowerCase().replace(/[^a-z0-9]/g, "")}|${c.zip}|${c.category}`;
    const k2 = `${slugify(c.name)}|${c.lat.toFixed(3)}|${c.lng.toFixed(3)}`;
    if ((c.address && seen.has(k1)) || seen.has(k2)) {
      bump("duplicate");
      continue;
    }
    if (c.address) seen.set(k1, c);
    seen.set(k2, c);
  }
  let clinics = [...new Set(seen.values())];
  const noWaitAtCrawl = clinics.filter((c) => !c.hadWait && !prevCw.has(c.id));
  for (const c of clinics) if (!c.hadWait && prevCw.has(c.id)) bump("kept: listed before, no wait at crawl time");
  clinics = clinics.filter((c) => c.hadWait || prevCw.has(c.id));
  for (let i = 0; i < noWaitAtCrawl.length; i++) bump("no numeric wait at crawl time");
  const nowIds = new Set(clinics.map((c) => c.id));
  for (const id of prevCw) if (!nowIds.has(id)) console.warn(`  previously listed ClockwiseMD clinic ${id} not kept (gone from the crawl or now excluded)`);

  // CityMD
  let cityMdCount = 0;
  try {
    const locs = await fetchCityMdLocations();
    for (const l of locs) {
      const a = parseCityMdAddress(l.address);
      const lat = Number(l.latitude);
      const lng = Number(l.longitude);
      if (!a || !normalizeState(a.state) || !Number.isFinite(lat) || !Number.isFinite(lng)) {
        bump("CityMD: unparseable address/coords");
        continue;
      }
      const loc = decodeEntities(l.sitename).replace(/\s*urgent care\s*$/i, "").trim();
      const hours: Record<string, string> = {};
      for (const d of DAYS) hours[d] = (l[d] ?? "").trim();
      clinics.push({
        id: `citymd-${l.location_id}`,
        source: "citymd",
        sourceId: l.location_id,
        gid: null,
        name: `CityMD ${loc} Urgent Care`,
        slug: "",
        category: "urgent_care",
        brand: { name: "CityMD", slug: "citymd" },
        address: a.street,
        city: titleCaseCity(a.city),
        citySlug: slugify(a.city),
        state: a.state,
        zip: a.zip,
        phone: formatPhone(l.phone),
        lat,
        lng,
        tz: "America/New_York",
        checkinUrl: `https://www.citymd.com${l.location_path}`,
        website: `https://www.citymd.com${l.location_path}`,
        weeklyHours: hours,
        hadWait: true,
      });
      cityMdCount++;
    }
  } catch (e) {
    console.error(`  CityMD fetch failed: ${(e as Error).message} — keeping previous CityMD rows`);
    const prevPath = path.join(process.cwd(), "src/data/clinics-us.json");
    if (fs.existsSync(prevPath)) {
      const prev = JSON.parse(fs.readFileSync(prevPath, "utf8")) as DirectoryClinic[];
      for (const p of prev.filter((x) => x.source === "citymd")) clinics.push({ ...p, hadWait: true });
    }
  }

  // Report by category (before filtering to published categories).
  const byCat = new Map<string, number>();
  for (const c of clinics) byCat.set(c.category, (byCat.get(c.category) ?? 0) + 1);
  console.log("\nClinics with a live wait, by category:");
  for (const [k, v] of [...byCat.entries()].sort((a, b) => b[1] - a[1])) console.log(`  ${CATEGORY_LABEL[k as Category].padEnd(34)} ${v}`);
  fs.mkdirSync(path.join(process.cwd(), "data"), { recursive: true });
  fs.writeFileSync(
    path.join(process.cwd(), "data/directory-all.json"),
    JSON.stringify(clinics.map(({ hadWait, ...c }) => (void hadWait, c)), null, 1)
  );

  const published = clinics.filter((c) => PUBLISHED_CATEGORIES.includes(c.category));

  // Rows from other builders (Epic On My Way: build-epic-list.ts; chain-site
  // ClockwiseMD ids, PM Pediatric Care, Exer, health-system websites:
  // build-site-list.ts): keep them and their slugs. A chain-site ClockwiseMD
  // clinic that now shows up on a group page is carried by the crawl instead.
  const dirPath = path.join(process.cwd(), "src/data/clinics-us.json");
  const crawlIds = new Set(published.map((c) => c.id));
  const epicRows = fs.existsSync(dirPath)
    ? (JSON.parse(fs.readFileSync(dirPath, "utf8")) as DirectoryClinic[]).filter((c) => c.source !== "citymd" && !builtHere(c) && !crawlIds.has(c.id))
    : [];

  // Slugs: name + city + state, unique.
  const used = new Set<string>(epicRows.map((c) => c.slug));
  for (const c of published.sort((a, b) => a.state.localeCompare(b.state) || a.name.localeCompare(b.name) || Number(a.sourceId) - Number(b.sourceId))) {
    const n = slugify(c.name);
    const base = n.includes(c.citySlug) ? `${n}-${c.state.toLowerCase()}` : `${n}-${c.citySlug}-${c.state.toLowerCase()}`;
    let s = base;
    for (let i = 2; used.has(s); i++) s = `${base}-${i}`;
    used.add(s);
    c.slug = s;
  }

  // Brand names that slugify alike are the same brand: use one display name.
  const brandDisplay = new Map<string, string>();
  for (const c of published) if (c.brand && !brandDisplay.has(c.brand.slug)) brandDisplay.set(c.brand.slug, c.brand.name);
  for (const c of published) if (c.brand) c.brand.name = brandDisplay.get(c.brand.slug)!;

  // Minimal set of groups whose pages cover every published ClockwiseMD clinic.
  const need = new Set(published.filter((c) => c.source === "clockwise").map((c) => Number(c.sourceId)));
  const groupsFor = groups
    .filter((g) => !JUNK_GROUP.test(g.title) && !EXCLUDED_GROUPS.has(g.gid))
    .map((g) => ({ gid: g.gid, ids: new Set(g.hospitals.map((h) => Number(h.hospital_id))) }));
  const active: number[] = [];
  const left = new Set(need);
  while (left.size) {
    let best: { gid: number; ids: Set<number> } | null = null;
    let bestN = 0;
    for (const g of groupsFor) {
      let n = 0;
      for (const id of g.ids) if (left.has(id)) n++;
      if (n > bestN) {
        best = g;
        bestN = n;
      }
    }
    if (!best) break;
    active.push(best.gid);
    for (const id of best.ids) left.delete(id);
  }
  // Point each clinic at the active group that carries it.
  const carrier = new Map<number, number>();
  for (const gid of active) for (const id of groupsFor.find((g) => g.gid === gid)!.ids) if (!carrier.has(id)) carrier.set(id, gid);
  for (const c of published) if (c.source === "clockwise") c.gid = carrier.get(Number(c.sourceId)) ?? c.gid;

  const outClinics: DirectoryClinic[] = [...published.map(({ hadWait, ...c }) => (void hadWait, c)), ...epicRows].sort((a, b) =>
    a.slug.localeCompare(b.slug)
  );
  fs.writeFileSync(path.join(process.cwd(), "src/data/clinics-us.json"), JSON.stringify(outClinics, null, 1) + "\n");
  fs.writeFileSync(path.join(process.cwd(), "src/data/active-groups.json"), JSON.stringify(active.sort((a, b) => a - b)) + "\n");

  const byState = new Map<string, number>();
  for (const c of outClinics.filter((c) => c.category === "urgent_care")) byState.set(c.state, (byState.get(c.state) ?? 0) + 1);
  console.log(`\nPublished: ${outClinics.length} clinics incl. ${epicRows.length} kept rows from other builders (Epic, chain sites) (${outClinics.filter((c) => c.category === "urgent_care").length} urgent care, ${outClinics.filter((c) => c.category === "vet").length} vet; CityMD ${cityMdCount})`);
  console.log(`Active groups to scrape: ${active.length}`);
  console.log("Urgent care by state:", [...byState.entries()].sort((a, b) => b[1] - a[1]).map(([s, n]) => `${s} ${n}`).join(", "));
  console.log("Dropped:", drop);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
