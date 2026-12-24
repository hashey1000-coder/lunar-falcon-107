import test from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { minutesToClose, runsPastClosing } from "./closing";
import { makeRecorder, relabelPastClosing, type Reading } from "./record";

const LA = "America/Los_Angeles";
/** 10:07 AM in Los Angeles. */
const at = new Date("2026-12-24T18:07:28Z");

test("minutes to close, in each source's way of writing hours", () => {
  for (const h of ["09:00 am - 05:00 pm", "9:00 AM - 5:00 PM", "9:00AM - 5:00PM", "9 a.m. - 5:00 p.m.", "9:00 am – 5:00 pm"])
    assert.equal(minutesToClose(h, LA, at), 413, h);
});

test("no closing time is guessed", () => {
  for (const h of [null, "", "Closed", "Open 24 hours", "12:00 am - 11:59 pm", "12:00 am - 12:00 am", "06:00 pm - 11:59 pm", "call us"])
    assert.equal(minutesToClose(h, LA, at), null, String(h));
});

test("hours that run past midnight", () => {
  assert.equal(minutesToClose("06:00 pm - 02:00 am", LA, new Date("2026-12-25T07:00:00Z")), 180); // 11 PM
  assert.equal(minutesToClose("06:00 pm - 02:00 am", LA, new Date("2026-12-25T09:00:00Z")), 60); // 1 AM
});

test("a wait runs past closing only when its low end does", () => {
  const h = "09:00 am - 05:00 pm";
  assert.equal(runsPastClosing(504, h, LA, at), true);
  assert.equal(runsPastClosing(413, h, LA, at), false);
  assert.equal(runsPastClosing(504, null, LA, at), false);
  // Still seeing patients just after closing: "0 - 15" is not past anything.
  assert.equal(runsPastClosing(0, h, LA, new Date("2026-12-25T01:10:00Z")), false);
});

function testDb() {
  const db = new Database(":memory:");
  const cols = "clinic_id TEXT, metric TEXT, status TEXT, wait_low INTEGER, wait_high INTEGER, queue_length INTEGER, hours_text TEXT, wait_text TEXT, scraped_at TEXT";
  db.exec(`CREATE TABLE clinics (id TEXT PRIMARY KEY, tz TEXT);
    CREATE TABLE wait_readings (id INTEGER PRIMARY KEY, ${cols});
    CREATE TABLE latest (${cols}, PRIMARY KEY (clinic_id));
    CREATE TABLE hourly_stats (clinic_id TEXT, hour INTEGER, n INTEGER, sum_mid REAL, PRIMARY KEY (clinic_id, hour));`);
  db.prepare("INSERT INTO clinics VALUES ('a', ?)").run(LA);
  return db;
}
const reading = (o: Partial<Reading>): Reading => ({
  clinicId: "a", metric: "clockwise_range", status: "open", waitLow: 504, waitHigh: 519, queueLength: 31, hoursText: "09:00 am - 05:00 pm", ...o,
});
const latest = (db: Database.Database) => db.prepare("SELECT status, wait_low, wait_high, queue_length FROM latest").get();
const hours = (db: Database.Database) => (db.prepare("SELECT COALESCE(SUM(n), 0) n FROM hourly_stats").get() as { n: number }).n;

test("recording: no minutes, and nothing added to the averages", () => {
  const db = testDb();
  makeRecorder(db).record(reading({}), LA, at);
  assert.deepEqual(latest(db), { status: "past_closing", wait_low: null, wait_high: null, queue_length: 31 });
  assert.equal(hours(db), 0);
});

test("recording: over 12 hours and past closing replaces the old figure", () => {
  const db = testDb();
  const rec = makeRecorder(db);
  rec.record(reading({ waitLow: 30, waitHigh: 45 }), LA, at);
  assert.equal(rec.record(reading({ waitLow: 730, waitHigh: 745 }), LA, at).inserted, true);
  assert.equal((latest(db) as { status: string }).status, "past_closing");
});

test("recording: a wait that fits, and a head count, are untouched", () => {
  const db = testDb();
  const rec = makeRecorder(db);
  rec.record(reading({ waitLow: 146, waitHigh: 161 }), LA, at);
  assert.deepEqual(latest(db), { status: "open", wait_low: 146, wait_high: 161, queue_length: 31 });
  rec.record(reading({ metric: "patients_in_line" }), LA, at);
  assert.deepEqual(latest(db), { status: "open", wait_low: null, wait_high: null, queue_length: 31 });
});

test("old readings are relabelled once and taken out of the averages", () => {
  const db = testDb();
  const ins = db.prepare("INSERT INTO wait_readings (clinic_id, metric, status, wait_low, wait_high, hours_text, scraped_at) VALUES ('a', 'clockwise_range', 'open', ?, ?, '09:00 am - 05:00 pm', '2026-12-24 18:07:28')");
  ins.run(504, 520);
  ins.run(20, 40);
  db.prepare("INSERT INTO hourly_stats VALUES ('a', 10, 2, 542)").run();
  assert.equal(relabelPastClosing(db), 1);
  assert.equal(relabelPastClosing(db), 0);
  assert.deepEqual(db.prepare("SELECT n, sum_mid FROM hourly_stats").get(), { n: 1, sum_mid: 30 });
  assert.deepEqual(db.prepare("SELECT status, wait_low FROM wait_readings ORDER BY id").all(), [{ status: "past_closing", wait_low: null }, { status: "open", wait_low: 20 }]);
});
