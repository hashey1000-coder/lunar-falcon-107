/**
 * Adds health-system urgent cares from Epic MyChart "On My Way" to the clinic
 * directory (src/data/clinics-us.json), next to the ClockwiseMD and CityMD rows.
 *
 * Reads src/data/epic-omw-orgs.json (which orgs, which reasons for visit are
 * urgent care), loads each org's public On My Way page once and its urgent-care
 * department lists (sequential, ≥1 s between requests), and:
 *   - keeps departments with a US address, coordinates and wait display on;
 *   - drops ED departments (EDs are never published) and labs;
 *   - drops departments that duplicate a ClockwiseMD/CityMD clinic
 *     (same street number + zip, or within 75 m);
 *   - keeps earlier slugs for clinics already listed.
 * If an org can't be read, its previous rows are kept.
 *
 *   npm run build-epic-clinics
 */
import fs from "fs";
import path from "path";
import { slugify, haversineKm } from "../src/lib/utils";
import { normalizeState, clinicTz } from "../src/lib/states";
import {
  openOmw,
  fetchOmwDepartments,
  parseOmwAddress,
  omwPageUrl,
  omwPhone,
  omwBrand,
  collectDepartments,
  showsFigure,
  OmwHttpError,
  type OmwOrg,
  type OmwDepartment,
} from "../src/lib/scrape/epic";
import type { DirectoryClinic } from "./build-clinic-list";
import orgsJson from "../src/data/epic-omw-orgs.json";

const MIN_INTERVAL_MS = 1000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const DIR_PATH = path.join(process.cwd(), "src/data/clinics-us.json");
const CARE_WORD = /(urgent|care|clinic|medical|health|express|walk|immediate|physician|doctor|family|convenient)/i;

const ACRONYMS = /\b(Unc|Ahn|Uc|Er|Ed|Md|Llc|Rhc|Ii|Iii|Urmc|Osf|Mcw)\b/g;

function titleCase(s: string): string {
  const t = s.replace(/\s+/g, " ").trim();
  if (t !== t.toUpperCase()) return t.replace(ACRONYMS, (m) => m.toUpperCase());
  return t
    .toLowerCase()
    .replace(/\b([a-z])/g, (m) => m.toUpperCase())
    .replace(ACRONYMS, (m) => m.toUpperCase());
}

const streetKey = (a: string | null, zip: string | null) => {
  const m = (a ?? "").toLowerCase().match(/^\s*(\d+)\s+([a-z0-9]+)/);
  return m && zip ? `${m[1]}|${m[2]}|${zip.slice(0, 5)}` : null;
};

async function main() {
  const orgs = (orgsJson as { orgs: OmwOrg[] }).orgs;
  const prev = JSON.parse(fs.readFileSync(DIR_PATH, "utf8")) as DirectoryClinic[];
  const others = prev.filter((c) => c.source !== "epic");
  const prevEpic = new Map(prev.filter((c) => c.source === "epic").map((c) => [c.id, c]));

  const otherStreet = new Set(others.map((c) => streetKey(c.address, c.zip)).filter(Boolean) as string[]);
  const drop: Record<string, number> = {};
  const bump = (k: string) => (drop[k] = (drop[k] ?? 0) + 1);
  const dupes: string[] = [];
  const out: DirectoryClinic[] = [];
  const perOrg: { org: string; listed: number; added: number }[] = [];

  let last = 0;
  const paced = async <T>(fn: () => Promise<T>): Promise<T> => {
    const wait = last + MIN_INTERVAL_MS - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
    return fn();
  };

  for (const org of orgs) {
    if (!org.urgentRfvs.length) continue;
    let depts: Map<string, OmwDepartment>;
    try {
      const s = await paced(() => openOmw(org.base));
      const lists: Parameters<typeof collectDepartments>[1] = [];
      for (const r of org.urgentRfvs) {
        const rfv = s.rfvs.find((x) => x.categoryValue === r.categoryValue) ?? s.rfvs.find((x) => x.title === r.title);
        if (!rfv) {
          console.warn(`  ${org.name}: reason "${r.title}" no longer offered`);
          continue;
        }
        lists.push({ rfv: r, depts: await paced(() => fetchOmwDepartments(s, rfv.id, org.displayGroupIds)) });
      }
      depts = collectDepartments(org, lists);
    } catch (e) {
      const keep = [...prevEpic.values()].filter((c) => c.id.startsWith(`epic-${org.key}-`));
      console.warn(`  ${org.name}: ${(e as Error).message} — keeping ${keep.length} previous rows`);
      out.push(...keep);
      if (e instanceof OmwHttpError && (e.status === 403 || e.status === 429)) console.warn(`  (${e.status}: not retrying this org)`);
      continue;
    }

    let added = 0;
    for (const [key, d] of depts) {
      // Like the ClockwiseMD rule: wait display on and a wait posted now
      // (or closed right now, when no wait is expected).
      // Count orgs (metric "patients_in_line") publish format 3's head count instead.
      const isCount = org.metric === "patients_in_line";
      if (!d.CanShowWaitInfo || (!isCount && d.WaitTimeFormat === 3) || (isCount && d.WaitTimeFormat !== 3) || (d.IsOpenNow && !showsFigure(org, d))) {
        // Already listed: keep it. Clinics hide or pause their wait during the
        // day; dropping them on a rebuild would make live pages vanish. The
        // scrape shows them as "no wait posted" until the wait comes back.
        const prevRow = prevEpic.get(`epic-${org.key}-${key}`);
        if (prevRow) {
          out.push(prevRow);
          bump("kept: listed before, no wait posted right now");
          added++;
          continue;
        }
        bump("no wait displayed");
        continue;
      }
      const a = parseOmwAddress(d.Address);
      const state = a ? normalizeState(a.state) : null;
      if (!a || !state) {
        bump("no parseable US address");
        continue;
      }
      const lat = Number(d.Coordinates?.Latitude);
      const lng = Number(d.Coordinates?.Longitude);
      if (!d.Coordinates?.Latitude || !Number.isFinite(lat) || !Number.isFinite(lng) || lat < 17 || lat > 72 || lng > -64) {
        bump("no usable coordinates");
        continue;
      }
      const sk = streetKey(a.street, a.zip);
      const near = others.find((o) => haversineKm(lat, lng, o.lat, o.lng) < 0.075);
      if ((sk && otherStreet.has(sk)) || near) {
        bump("duplicate of a ClockwiseMD/CityMD clinic");
        dupes.push(`${d.Name} (${org.name}) ≈ ${near?.name ?? sk}`);
        continue;
      }
      const brand = omwBrand(org, d.Name);
      let name = titleCase(d.Name);
      if (!CARE_WORD.test(name)) name = `${brand} – ${name}`;
      const tzTitle = d.TimeZone?.CacheTimeZone?.Title ?? "";
      const city = titleCase(a.city);
      const id = `epic-${org.key}-${key}`;
      out.push({
        id,
        source: "epic",
        sourceId: `${org.key}:${key}`,
        gid: null,
        name,
        slug: prevEpic.get(id)?.slug ?? "",
        category: "urgent_care",
        brand: { name: brand, slug: slugify(brand) },
        address: a.street,
        city,
        citySlug: slugify(city),
        state,
        zip: a.zip,
        phone: omwPhone(d),
        lat,
        lng,
        tz: /^(America|Pacific)\//.test(tzTitle) ? tzTitle : clinicTz(state, lat, lng),
        checkinUrl: omwPageUrl(org.base),
        website: null,
        weeklyHours: null,
        ...(isCount ? { metric: "patients_in_line" as const } : {}),
      });
      added++;
    }
    // Previously listed departments MyChart no longer lists at all: dropped,
    // but named so a human can check whether the clinic really closed.
    const seenIds = new Set([...depts.keys()].map((k) => `epic-${org.key}-${k}`));
    for (const c of prevEpic.values()) {
      if (c.id.startsWith(`epic-${org.key}-`) && !seenIds.has(c.id)) {
        bump("no longer listed by MyChart");
        console.warn(`  ${org.name}: "${c.name}" is no longer on On My Way — dropped`);
      }
    }
    perOrg.push({ org: org.name, listed: depts.size, added });
    console.log(`  ${org.name}: ${depts.size} urgent-care departments → ${added} added`);
  }

  // Same department under two orgs (shared MyChart instances): keep the first.
  const seenAddr = new Set<string>();
  const epic = out.filter((c) => {
    const k = `${streetKey(c.address, c.zip) ?? c.id}|${slugify(c.name)}`;
    if (seenAddr.has(k)) {
      bump("listed twice (shared MyChart)");
      return false;
    }
    seenAddr.add(k);
    return true;
  });

  // Slugs: keep old ones, give new rows name + city + state, unique site-wide.
  const used = new Set(others.map((c) => c.slug));
  for (const c of epic) if (c.slug && !used.has(c.slug)) used.add(c.slug);
  else c.slug = "";
  for (const c of epic.filter((x) => !x.slug).sort((a, b) => a.state.localeCompare(b.state) || a.name.localeCompare(b.name))) {
    const n = slugify(c.name);
    const base = n.includes(c.citySlug) ? `${n}-${c.state.toLowerCase()}` : `${n}-${c.citySlug}-${c.state.toLowerCase()}`;
    let s = base;
    for (let i = 2; used.has(s); i++) s = `${base}-${i}`;
    used.add(s);
    c.slug = s;
  }

  const all = [...others, ...epic].sort((a, b) => a.slug.localeCompare(b.slug));
  fs.writeFileSync(DIR_PATH, JSON.stringify(all, null, 1) + "\n");

  const byState = new Map<string, number>();
  for (const c of epic) byState.set(c.state, (byState.get(c.state) ?? 0) + 1);
  console.log(`\nEpic On My Way urgent cares: ${epic.length} (was ${prevEpic.size}); directory now ${all.length} clinics`);
  console.log("By state:", [...byState.entries()].sort((a, b) => b[1] - a[1]).map(([s, n]) => `${s} ${n}`).join(", "));
  console.log("Dropped:", drop);
  if (dupes.length) console.log("Duplicates skipped:\n  " + dupes.join("\n  "));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
