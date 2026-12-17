/**
 * Adds clinics whose waits come from chain and health-system websites to the
 * clinic directory (src/data/clinics-us.json):
 *
 *   - ClockwiseMD clinics listed on chain websites (src/data/clockwise-chains.json,
 *     e.g. Fast Pace Health): ids from the chain's location finder, metadata
 *     from api.clockwisemd.com/v1/hospitals/{id}; source "clockwise", gid null.
 *   - PM Pediatric Care (source "pmp"): pmpediatriccare.com/find-care/, plus each
 *     new location's own page once for its street address.
 *   - Exer Urgent Care (source "exer"): exerurgentcare.com/exer-locations/.
 *   - Ohio State Wexner (source "osu") and Nationwide Children's (source
 *     "nationwide"): their urgent care pages.
 *   - MetroHealth Express Care (source "metrohealth"): its Express Care page,
 *     plus each new location's own page once for coordinates and phone.
 *
 * Polite: requests to any one host are sequential, ≥1 s apart (≥3 s for the
 * chain and health-system websites); different hosts run side by side.
 * Clinics that duplicate an existing listing (same street number + zip, or
 * within 75 m) are skipped. Earlier slugs are kept. If a source can't be read,
 * its previous rows are kept.
 *
 *   npm run build-site-clinics
 *
 * Run it after build-clinics and build-epic-clinics.
 */
import fs from "fs";
import path from "path";
import { slugify, haversineKm } from "../src/lib/utils";
import { normalizeState, clinicTz } from "../src/lib/states";
import { checkinUrl, BROWSER_UA, decodeEntities } from "../src/lib/scrape/clockwise";
import { makePacer } from "../src/lib/scrape/pace";
import {
  extractChainLocations,
  fetchHospital,
  parseFullAddress,
  ClockwiseApiError,
  type ClockwiseChain,
} from "../src/lib/scrape/clockwise-api";
import { fetchPmpLocations, pmpCityState, pmpWeeklyHours, type PmpLocation } from "../src/lib/scrape/pmp";
import { fetchExerPage, parseExerAddress, exerName, EXER_TZ } from "../src/lib/scrape/exer";
import {
  fetchOsuLocations,
  fetchNchLocations,
  fetchMetroLocations,
  fetchMetroLocationDetails,
  nchName,
  metroName,
  COLUMBUS_TZ,
  CLEVELAND_TZ,
  type SiteLocation,
} from "../src/lib/scrape/health-sites";
import type { DirectoryClinic } from "./build-clinic-list";

const DIR_PATH = path.join(process.cwd(), "src/data/clinics-us.json");
const CHAINS_PATH = path.join(process.cwd(), "src/data/clockwise-chains.json");
const SITE_SOURCES = new Set(["pmp", "exer", "osu", "nationwide", "metrohealth"]);

/** Rows this script builds. */
const builtHere = (c: Pick<DirectoryClinic, "source" | "gid">) => SITE_SOURCES.has(c.source) || (c.source === "clockwise" && c.gid === null);

const streetKey = (a: string | null, zip: string | null) => {
  const m = (a ?? "").toLowerCase().match(/^\s*(\d+)\s+([a-z0-9]+)/);
  return m && zip ? `${m[1]}|${m[2]}|${zip.slice(0, 5)}` : null;
};

function formatPhone(raw: string | null | undefined): string | null {
  const d = (raw ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  if (d.length !== 10) return (raw ?? "").trim() || null;
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

function titleCase(s: string): string {
  const t = s.replace(/\s+/g, " ").trim();
  if (t !== t.toUpperCase()) return t;
  return t.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

async function getHtml(url: string): Promise<string> {
  const res = await fetch(url, { headers: { "User-Agent": BROWSER_UA, Accept: "text/html,*/*" }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

type Row = DirectoryClinic;
interface Result {
  source: string;
  rows: Row[];
  ok: boolean;
  note: string[];
}

async function main() {
  const t0 = Date.now();
  const prev = JSON.parse(fs.readFileSync(DIR_PATH, "utf8")) as Row[];
  const others = prev.filter((c) => !builtHere(c));
  const prevMine = new Map(prev.filter(builtHere).map((c) => [c.id, c]));
  const otherIds = new Set(others.map((c) => c.id));
  const otherStreet = new Map(others.map((c) => [streetKey(c.address, c.zip), c] as const).filter(([k]) => k) as [string, Row][]);
  const dupes: string[] = [];
  /** A clinic already listed by another source, by street number + zip or within 75 m. */
  const duplicateOf = (r: Pick<Row, "address" | "zip" | "lat" | "lng">): Row | null =>
    otherStreet.get(streetKey(r.address, r.zip) ?? "") ?? others.find((o) => haversineKm(r.lat, r.lng, o.lat, o.lng) < 0.075) ?? null;

  const keepPrev = (pred: (c: Row) => boolean) => [...prevMine.values()].filter(pred);

  // ── ClockwiseMD chain sites ────────────────────────────────────────────────
  const chainsCfg = JSON.parse(fs.readFileSync(CHAINS_PATH, "utf8")) as { about: string; chains: (ClockwiseChain & { hospitalIds: number[] })[] };
  const apiPace = makePacer(1000);
  const sitePace = makePacer(3000); // one pacer per chain/health-system host below

  async function chains(): Promise<Result> {
    const rows: Row[] = [];
    const note: string[] = [];
    let ok = true;
    for (const chain of chainsCfg.chains) {
      const tc = Date.now();
      let locs;
      try {
        locs = extractChainLocations(chain, await sitePace(() => getHtml(chain.finderUrl)));
      } catch (e) {
        ok = false;
        const keep = keepPrev((c) => c.source === "clockwise" && c.brand?.name === chain.brand);
        note.push(`${chain.brand}: ${(e as Error).message} — keeping ${keep.length} previous rows`);
        rows.push(...keep);
        continue;
      }
      const urgent = locs.filter((l) => l.urgentCare);
      note.push(`${chain.brand}: ${locs.length} locations with a ClockwiseMD id, ${urgent.length} offer urgent care`);
      const ids: number[] = [];
      let hoursMismatch = 0;
      let hoursCompared = 0;
      for (const l of urgent) {
        const id = `cw-${l.hospitalId}`;
        if (otherIds.has(id)) {
          dupes.push(`${chain.brand} ${l.title}: already listed from its group page (${id})`);
          continue;
        }
        let h;
        try {
          h = await apiPace(() => fetchHospital(l.hospitalId));
        } catch (e) {
          const p = prevMine.get(id);
          if (p && !(e instanceof ClockwiseApiError && e.status === 404)) rows.push(p);
          note.push(`${chain.brand} ${l.hospitalId}: ${(e as Error).message}${p ? " — kept previous row" : ""}`);
          continue;
        }
        const a = parseFullAddress(h.full_address);
        const state = normalizeState(a?.state ?? l.state ?? "");
        const lat = Number(h.latitude ?? l.lat);
        const lng = Number(h.longitude ?? l.lng);
        if (!state || !Number.isFinite(lat) || !Number.isFinite(lng) || lat < 17 || lat > 72 || lng > -64) {
          note.push(`${chain.brand} ${l.hospitalId} (${h.name}): no usable US address/coordinates`);
          continue;
        }
        const city = titleCase(a?.city ?? l.city ?? "");
        const place = /,\s*[A-Z]{2}$/.test(h.name.trim()) ? h.name.trim() : `${city}, ${state}`;
        const tz = h.time_zone && /^(America|Pacific)\//.test(h.time_zone) ? h.time_zone : clinicTz(state, lat, lng);
        const row: Row = {
          id,
          source: "clockwise",
          sourceId: l.hospitalId,
          gid: null,
          name: `${chain.brand} – ${place}`,
          slug: prevMine.get(id)?.slug ?? "",
          category: "urgent_care",
          brand: { name: chain.brand, slug: slugify(chain.brand) },
          address: a?.street ?? l.street,
          city,
          citySlug: slugify(city),
          state,
          zip: a?.zip ?? l.zip,
          phone: formatPhone(h.phone_number ?? l.phone),
          lat,
          lng,
          tz,
          checkinUrl: checkinUrl(l.hospitalId),
          website: l.url,
          weeklyHours: l.weeklyHours,
        };
        // The scrape skips clinics outside their published hours; check the
        // published hours agree with what ClockwiseMD says for today.
        if (h.todays_business_hours && l.weeklyHours) {
          const day = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long" }).format(new Date()).toLowerCase();
          const norm = (s: string) => s.toLowerCase().replace(/\b0(\d)/g, "$1").replace(/\s+/g, " ").trim();
          hoursCompared++;
          if (norm(h.todays_business_hours) !== norm(l.weeklyHours[day] ?? "")) hoursMismatch++;
        }
        const dup = duplicateOf(row);
        if (dup) {
          dupes.push(`${row.name} ≈ ${dup.name}`);
          continue;
        }
        rows.push(row);
        ids.push(Number(l.hospitalId));
      }
      chain.hospitalIds = ids.sort((x, y) => x - y);
      note.push(
        `${chain.brand}: ${ids.length} listed; today's hours differ between the chain site and ClockwiseMD for ${hoursMismatch} of ${hoursCompared} (${Math.round((Date.now() - tc) / 1000)}s)`,
      );
    }
    fs.writeFileSync(CHAINS_PATH, JSON.stringify(chainsCfg, null, 2) + "\n");
    return { source: "ClockwiseMD chain sites", rows, ok, note };
  }

  // ── PM Pediatric Care ──────────────────────────────────────────────────────
  async function pmp(): Promise<Result> {
    const pace = makePacer(3000);
    let list: PmpLocation[];
    try {
      list = await pace(() => fetchPmpLocations());
    } catch (e) {
      const keep = keepPrev((c) => c.source === "pmp");
      return { source: "PM Pediatric Care", rows: keep, ok: false, note: [`${(e as Error).message} — keeping ${keep.length} previous rows`] };
    }
    const rows: Row[] = [];
    const note: string[] = [`${list.length} locations, ${list.filter((l) => l.displayWaitTime).length} with wait display on`];
    for (const l of list) {
      if (!l.displayWaitTime) continue;
      const id = `pmp-${l.locationId}`;
      const p = prevMine.get(id);
      let addr: { street: string | null; city: string; state: string; zip: string | null } | null = p
        ? { street: p.address, city: p.city, state: p.state, zip: p.zip }
        : null;
      let phone = p?.phone ?? null;
      if (!addr) {
        try {
          const html = await pace(() => getHtml(l.permalink));
          const pa = html.match(/"address":\{"@type":"PostalAddress","streetAddress":"([^"]*)","addressLocality":"([^"]*)","addressRegion":"([^"]*)","postalCode":"([^"]*)"/);
          if (pa) addr = { street: JSON.parse(`"${pa[1]}"`), city: JSON.parse(`"${pa[2]}"`), state: pa[3], zip: pa[4] || null };
          phone = html.match(/Phone:\s*<a[^>]*href="tel:([^"]+)"/)?.[1] ?? null;
        } catch (e) {
          note.push(`${l.title}: ${(e as Error).message}`);
        }
      }
      const cs = pmpCityState(l.title);
      const state = normalizeState(addr?.state ?? cs?.state ?? "");
      const lat = Number(l.lat);
      const lng = Number(l.long);
      if (!addr || !state || !Number.isFinite(lat) || !Number.isFinite(lng) || lat < 17 || lng > -64) {
        note.push(`${l.title}: no usable address/coordinates`);
        continue;
      }
      const city = titleCase(addr.city);
      const row: Row = {
        id,
        source: "pmp",
        sourceId: l.locationId,
        gid: null,
        name: `PM Pediatric Care – ${decodeEntities(l.title).trim()}`,
        slug: p?.slug ?? "",
        category: "urgent_care",
        brand: { name: "PM Pediatric Care", slug: "pm-pediatric-care" },
        address: addr.street,
        city,
        citySlug: slugify(city),
        state,
        zip: addr.zip,
        phone: formatPhone(phone),
        lat,
        lng,
        tz: l.timezone && /^America\//.test(l.timezone) ? l.timezone : clinicTz(state, lat, lng),
        checkinUrl: l.permalink,
        website: l.permalink,
        weeklyHours: pmpWeeklyHours(l),
      };
      const dup = duplicateOf(row);
      if (dup) {
        dupes.push(`${row.name} ≈ ${dup.name}`);
        continue;
      }
      rows.push(row);
    }
    return { source: "PM Pediatric Care", rows, ok: true, note };
  }

  // ── Exer Urgent Care ───────────────────────────────────────────────────────
  async function exer(): Promise<Result> {
    const pace = makePacer(3000);
    let page;
    try {
      page = await pace(() => fetchExerPage());
    } catch (e) {
      const keep = keepPrev((c) => c.source === "exer");
      return { source: "Exer Urgent Care", rows: keep, ok: false, note: [`${(e as Error).message} — keeping ${keep.length} previous rows`] };
    }
    const rows: Row[] = [];
    const note: string[] = [`${Object.keys(page.solv).length} locations with a line count, ${page.cards.size} location cards`];
    for (const s of Object.values(page.solv)) {
      const card = page.cards.get(String(s.post_id));
      const a = parseExerAddress(card?.address ?? null, card?.zip ?? null);
      if (!card || !a || !card.lat || !card.lng) {
        note.push(`${s.location_name}: no usable card/address`);
        continue;
      }
      const id = `exer-${s.post_id}`;
      const city = titleCase(a.city);
      const row: Row = {
        id,
        source: "exer",
        sourceId: String(s.post_id),
        gid: null,
        name: exerName(s.location_name),
        slug: prevMine.get(id)?.slug ?? "",
        category: "urgent_care",
        brand: { name: "Exer Urgent Care", slug: "exer-urgent-care" },
        address: a.street,
        city,
        citySlug: slugify(city),
        state: "CA",
        zip: a.zip,
        phone: formatPhone(card.phone),
        lat: card.lat,
        lng: card.lng,
        tz: EXER_TZ,
        checkinUrl: card.url,
        website: card.url,
        weeklyHours: null,
      };
      const dup = duplicateOf(row);
      if (dup) {
        dupes.push(`${row.name} ≈ ${dup.name}`);
        continue;
      }
      rows.push(row);
    }
    return { source: "Exer Urgent Care", rows, ok: true, note };
  }

  // ── Health-system websites ─────────────────────────────────────────────────
  async function site(
    source: "osu" | "nationwide" | "metrohealth",
    label: string,
    brand: string,
    fetcher: () => Promise<SiteLocation[]>,
    name: (l: SiteLocation) => string,
    opts: { tz?: string; details?: (url: string) => Promise<{ lat: number | null; lng: number | null; phone: string | null }> } = {},
  ): Promise<Result> {
    const pace = makePacer(3000);
    let list: SiteLocation[];
    try {
      list = await pace(fetcher);
    } catch (e) {
      const keep = keepPrev((c) => c.source === source);
      return { source: label, rows: keep, ok: false, note: [`${(e as Error).message} — keeping ${keep.length} previous rows`] };
    }
    const rows: Row[] = [];
    const note: string[] = [`${list.length} urgent care locations, ${list.filter((l) => l.posted).length} posting a wait message`];
    for (const l of list) {
      if (!l.posted && !prevMine.has(`${source}-${slugify(l.key)}`)) continue;
      // Coordinates/phone from the location's own page (once: reuse the previous row's).
      if (opts.details && (!l.lat || !l.lng)) {
        const p = prevMine.get(`${source}-${slugify(l.key)}`);
        if (p) Object.assign(l, { lat: p.lat, lng: p.lng, phone: p.phone });
        else if (l.url) {
          try {
            Object.assign(l, await pace(() => opts.details!(l.url!)));
          } catch (e) {
            note.push(`${l.name}: ${(e as Error).message}`);
          }
        }
      }
      const state = normalizeState(l.state);
      if (!state || !l.lat || !l.lng) {
        note.push(`${l.name}: no usable address/coordinates`);
        continue;
      }
      const id = `${source}-${slugify(l.key)}`;
      const city = titleCase(l.city);
      const row: Row = {
        id,
        source,
        sourceId: l.key,
        gid: null,
        name: name(l),
        slug: prevMine.get(id)?.slug ?? "",
        category: "urgent_care",
        brand: { name: brand, slug: slugify(brand) },
        address: l.street,
        city,
        citySlug: slugify(city),
        state,
        zip: l.zip,
        phone: formatPhone(l.phone),
        lat: l.lat,
        lng: l.lng,
        tz: opts.tz ?? COLUMBUS_TZ,
        checkinUrl: l.url,
        website: l.url,
        weeklyHours: l.weeklyHours ?? null,
      };
      const dup = duplicateOf(row);
      if (dup) {
        dupes.push(`${row.name} ≈ ${dup.name}`);
        continue;
      }
      rows.push(row);
    }
    return { source: label, rows, ok: true, note };
  }

  /** A page that comes back truncated (seen once on Exer: 31 of 67) must not
   *  unlist half a chain: if a source now yields under half its previous rows,
   *  keep the previous rows and say so. */
  const guardShrink = async (p: Promise<Result>, pred: (c: Row) => boolean): Promise<Result> => {
    const r = await p;
    const prevRows = keepPrev(pred);
    if (r.ok && prevRows.length >= 6 && r.rows.length < prevRows.length / 2) {
      return { ...r, rows: prevRows, ok: false, note: [...r.note, `only ${r.rows.length} rows read (had ${prevRows.length}): keeping the previous rows`] };
    }
    return r;
  };
  const results = await Promise.all([
    chains(),
    guardShrink(pmp(), (c) => c.source === "pmp"),
    guardShrink(exer(), (c) => c.source === "exer"),
    guardShrink(
      site("osu", "Ohio State Wexner Medical Center", "Ohio State Wexner Medical Center", fetchOsuLocations, (l) => l.name),
      (c) => c.source === "osu",
    ),
    guardShrink(
      site("nationwide", "Nationwide Children's Hospital", "Nationwide Children's Hospital", fetchNchLocations, (l) => nchName(l.name)),
      (c) => c.source === "nationwide",
    ),
    guardShrink(
      site("metrohealth", "MetroHealth Express Care", "MetroHealth", fetchMetroLocations, (l) => metroName(l.name), { tz: CLEVELAND_TZ, details: fetchMetroLocationDetails }),
      (c) => c.source === "metrohealth",
    ),
  ]);

  // Previously listed rows a source no longer lists: dropped, but named.
  const mine = results.flatMap((r) => r.rows);
  const nowIds = new Set(mine.map((c) => c.id));
  for (const c of prevMine.values()) if (!nowIds.has(c.id)) console.warn(`  previously listed ${c.id} (${c.name}) not kept`);

  // Same name twice (Fast Pace calls three Knoxville clinics "Fast Pace
  // Health – Knoxville, TN"): add the street so a list can tell them apart.
  const nameCount = new Map<string, number>();
  for (const c of [...others, ...mine]) nameCount.set(c.name, (nameCount.get(c.name) ?? 0) + 1);
  for (const c of mine) {
    if ((nameCount.get(c.name) ?? 0) < 2 || !c.address) continue;
    const street = streetName(c.address);
    if (street) c.name = `${c.name} (${street})`;
  }

  // Slugs: keep old ones, give new rows name + city + state, unique site-wide.
  const used = new Set(others.map((c) => c.slug));
  for (const c of mine) if (c.slug && !used.has(c.slug)) used.add(c.slug);
  else c.slug = "";
  for (const c of mine.filter((x) => !x.slug).sort((a, b) => a.state.localeCompare(b.state) || a.name.localeCompare(b.name))) {
    const n = slugify(c.name);
    const st = c.state.toLowerCase();
    // "Fast Pace Health – Columbia, TN" already ends in the city and state;
    // "Fast Pace Health – Jackson North, TN" ends in the state alone.
    const base = n.endsWith(`-${c.citySlug}-${st}`) ? n : n.endsWith(`-${st}`) ? n : n.includes(c.citySlug) ? `${n}-${st}` : `${n}-${c.citySlug}-${st}`;
    let s = base;
    for (let i = 2; used.has(s); i++) s = `${base}-${i}`;
    used.add(s);
    c.slug = s;
  }

  const all = [...others, ...mine].sort((a, b) => a.slug.localeCompare(b.slug));
  fs.writeFileSync(DIR_PATH, JSON.stringify(all, null, 1) + "\n");

  for (const r of results) {
    const byState = new Map<string, number>();
    for (const c of r.rows) byState.set(c.state, (byState.get(c.state) ?? 0) + 1);
    console.log(`\n[${r.source}] ${r.rows.length} clinics${r.ok ? "" : " (source failed; previous rows kept)"}`);
    console.log("  By state:", [...byState.entries()].sort((a, b) => b[1] - a[1]).map(([s, n]) => `${s} ${n}`).join(", ") || "—");
    for (const n of r.note.slice(0, 12)) console.log(`  ${n}`);
  }
  if (dupes.length) console.log(`\nDuplicates skipped (${dupes.length}):\n  ` + dupes.join("\n  "));
  console.log(`\nSite-sourced clinics: ${mine.length} (was ${prevMine.size}); directory now ${all.length} clinics (${Math.round((Date.now() - t0) / 1000)}s)`);
}

/** "7403 Middlebrook Pike, Suite 3" → "7403 Middlebrook Pike"; null when there's nothing to show. */
export function streetName(address: string): string | null {
  return address.split(",")[0].replace(/\s*\b(suite|ste|unit|bldg|building)\b.*$/i, "").trim() || null;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
