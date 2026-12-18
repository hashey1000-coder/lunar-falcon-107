/**
 * Syncs the brands and clinics tables with src/data/clinics-us.json. Readings
 * and hourly stats are kept; clinics no longer in the directory are removed
 * along with their history. Safe to re-run (the scraper runs it every time).
 */
import { getDb } from "../src/lib/db";
import clinicsJson from "../src/data/clinics-us.json";
import type { DirectoryClinic } from "./build-clinic-list";
import { metricForSource } from "../src/lib/metrics";

export function seed(): { clinics: number; brands: number; removed: number; metricChanged: number } {
  const db = getDb();
  const list = clinicsJson as unknown as DirectoryClinic[];
  const upsertBrand = db.prepare(
    `INSERT INTO brands (id, name, slug) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, slug = excluded.slug`
  );
  const upsertClinic = db.prepare(
    `INSERT INTO clinics (id, source, source_id, name, slug, category, brand_id, address, city, city_slug, state, zip, phone, lat, lng, tz, checkin_url, website, weekly_hours, wait_metric)
     VALUES (@id, @source, @source_id, @name, @slug, @category, @brand_id, @address, @city, @city_slug, @state, @zip, @phone, @lat, @lng, @tz, @checkin_url, @website, @weekly_hours, @wait_metric)
     ON CONFLICT(id) DO UPDATE SET source = excluded.source, source_id = excluded.source_id, name = excluded.name, slug = excluded.slug,
       category = excluded.category, brand_id = excluded.brand_id, address = excluded.address, city = excluded.city, city_slug = excluded.city_slug,
       state = excluded.state, zip = excluded.zip, phone = excluded.phone, lat = excluded.lat, lng = excluded.lng, tz = excluded.tz,
       checkin_url = excluded.checkin_url, website = excluded.website, weekly_hours = excluded.weekly_hours, wait_metric = excluded.wait_metric`
  );
  let removed = 0;
  let metricChanged = 0;
  const tx = db.transaction(() => {
    const keep = new Set(list.map((c) => c.id));
    const existing = db.prepare("SELECT id FROM clinics").all() as { id: string }[];
    for (const { id } of existing) {
      if (keep.has(id)) continue;
      db.prepare("DELETE FROM wait_readings WHERE clinic_id = ?").run(id);
      db.prepare("DELETE FROM latest WHERE clinic_id = ?").run(id);
      db.prepare("DELETE FROM hourly_stats WHERE clinic_id = ?").run(id);
      db.prepare("DELETE FROM clinics WHERE id = ?").run(id);
      removed++;
    }
    // A clinic whose kind of figure changed (minutes ↔ patients in line): its
    // history is in the old kind, so drop it rather than mix the two.
    const prevMetric = new Map((db.prepare("SELECT id, wait_metric FROM clinics").all() as { id: string; wait_metric: string | null }[]).map((r) => [r.id, r.wait_metric]));
    for (const c of list) {
      const m = c.metric ?? metricForSource(c.source);
      const was = prevMetric.get(c.id);
      if (!was || was === m) continue;
      db.prepare("DELETE FROM wait_readings WHERE clinic_id = ? AND metric != ?").run(c.id, m);
      db.prepare("DELETE FROM latest WHERE clinic_id = ?").run(c.id);
      db.prepare("DELETE FROM hourly_stats WHERE clinic_id = ?").run(c.id);
      metricChanged++;
    }
    // Slugs are unique: clear them first so renames between rows can't collide.
    db.prepare("UPDATE clinics SET slug = 'tmp-' || id").run();
    for (const c of list) {
      if (c.brand) upsertBrand.run(`b-${c.brand.slug}`, c.brand.name, c.brand.slug);
      upsertClinic.run({
        id: c.id,
        source: c.source,
        source_id: c.sourceId,
        name: c.name,
        slug: c.slug,
        category: c.category,
        brand_id: c.brand ? `b-${c.brand.slug}` : null,
        address: c.address,
        city: c.city,
        city_slug: c.citySlug,
        state: c.state,
        zip: c.zip,
        phone: c.phone,
        lat: c.lat,
        lng: c.lng,
        tz: c.tz,
        checkin_url: c.checkinUrl,
        website: c.website,
        weekly_hours: c.weeklyHours ? JSON.stringify(c.weeklyHours) : null,
        wait_metric: c.metric ?? metricForSource(c.source),
      });
    }
    db.prepare("DELETE FROM brands WHERE id NOT IN (SELECT DISTINCT brand_id FROM clinics WHERE brand_id IS NOT NULL)").run();
  });
  tx();
  const brands = (db.prepare("SELECT COUNT(*) c FROM brands").get() as { c: number }).c;
  return { clinics: list.length, brands, removed, metricChanged };
}

if (process.argv[1]?.endsWith("seed.ts")) {
  const r = seed();
  console.log(`Seeded ${r.clinics} clinics, ${r.brands} brands (removed ${r.removed}; ${r.metricChanged} changed kind of figure, history cleared)`);
}
