import Database from "better-sqlite3";
import path from "path";
import fs from "fs";

const DB_DIR = path.join(process.cwd(), "data");
export const DB_PATH = path.join(DB_DIR, "ucwaits.db");

let _db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (!_db) {
    if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });
    _db = new Database(DB_PATH);
    _db.pragma("journal_mode = WAL");
    _db.pragma("busy_timeout = 5000");
    initSchema(_db);
  }
  return _db;
}

/**
 * brands   — a clinic operator (derived from the ClockwiseMD group / CityMD).
 * clinics  — one row per location (directory, from src/data/clinics-us.json).
 * wait_readings — every reading we record (pruned to 14 days).
 * latest   — the most recent reading per clinic (fast reads at build time).
 * hourly_stats — running totals per clinic and local hour of day (kept forever).
 */
function initSchema(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS brands (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS clinics (
      id TEXT PRIMARY KEY,
      source TEXT NOT NULL,
      source_id TEXT NOT NULL,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL,
      brand_id TEXT REFERENCES brands(id),
      address TEXT,
      city TEXT NOT NULL,
      city_slug TEXT NOT NULL,
      state TEXT NOT NULL,
      zip TEXT,
      phone TEXT,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      tz TEXT NOT NULL,
      checkin_url TEXT,
      website TEXT,
      weekly_hours TEXT
    );

    CREATE TABLE IF NOT EXISTS wait_readings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      clinic_id TEXT NOT NULL,
      metric TEXT NOT NULL,
      status TEXT NOT NULL,
      wait_low INTEGER,
      wait_high INTEGER,
      queue_length INTEGER,
      hours_text TEXT,
      scraped_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS latest (
      clinic_id TEXT PRIMARY KEY,
      metric TEXT NOT NULL,
      status TEXT NOT NULL,
      wait_low INTEGER,
      wait_high INTEGER,
      queue_length INTEGER,
      hours_text TEXT,
      scraped_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hourly_stats (
      clinic_id TEXT NOT NULL,
      hour INTEGER NOT NULL,
      n INTEGER NOT NULL DEFAULT 0,
      sum_mid REAL NOT NULL DEFAULT 0,
      PRIMARY KEY (clinic_id, hour)
    );

    CREATE TABLE IF NOT EXISTS scrape_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source TEXT NOT NULL,
      ran_at TEXT NOT NULL DEFAULT (datetime('now')),
      ok INTEGER NOT NULL,
      readings INTEGER NOT NULL,
      message TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_clinics_state ON clinics(state, city_slug);
    CREATE INDEX IF NOT EXISTS idx_clinics_brand ON clinics(brand_id);
    CREATE INDEX IF NOT EXISTS idx_readings_clinic_time ON wait_readings(clinic_id, scraped_at);
    CREATE INDEX IF NOT EXISTS idx_readings_time ON wait_readings(scraped_at);
  `);
  // wait_text: the wait exactly as the source words it (Epic On My Way:
  // "20 minutes or less", "55min - 1h 25min"). Added after launch.
  for (const t of ["wait_readings", "latest"]) {
    const cols = db.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[];
    if (!cols.some((c) => c.name === "wait_text")) db.exec(`ALTER TABLE ${t} ADD COLUMN wait_text TEXT`);
  }
  // wait_metric: the metric this clinic's readings use (see metrics.ts
  // clinicMetric). Added when sources stopped mapping one-to-one to metrics.
  const ccols = db.prepare(`PRAGMA table_info(clinics)`).all() as { name: string }[];
  if (!ccols.some((c) => c.name === "wait_metric")) db.exec(`ALTER TABLE clinics ADD COLUMN wait_metric TEXT`);
}
