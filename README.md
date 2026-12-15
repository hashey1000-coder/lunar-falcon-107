# UrgentWaits

Live urgent care wait estimates for US clinics, taken from each clinic's own online check-in system or its health system's MyChart On My Way page, plus a separate emergency-vet section. Next.js 16 static export (`out/`), SQLite (`data/ucwaits.db`, not committed).

Site URL: `https://urgentwaits.com` (set in `src/lib/site.ts`). Not deployed; no git remote yet.

## Sources

| Source | What | Metric |
|---|---|---|
| ClockwiseMD (Experity) group pages `https://www.clockwisemd.com/groups/{gid}` | `var hsp_info = [...]` per group: each clinic's estimated wait range, patients in line, today's hours | `clockwise_range` — "Estimated wait to be seen" |
| CityMD `locations/resource?_format=json` + `locations/resource/wait-time?_format=json` | ~174 NY/NJ locations and a posted walk-in wait in minutes (CityMD shows values under 5 as "< 5 min") | `citymd_walkin` — "CityMD posted walk-in wait" |
| Epic MyChart "On My Way" per health system (`src/data/epic-omw-orgs.json`): GET `{base}/scheduling/onmyway` (cookies, `__RequestVerificationToken`, reasons for visit) then POST `{base}/Scheduling/OnMyWay/GetOnMyWayDepartmentData` per urgent-care reason | Health-system urgent cares with address, coords, phone, today's hours and the wait MyChart displays (`WaitTimeDisplayString`, only when `CanShowWaitInfo`) | `epic_omw` — "Wait shown in MyChart On My Way", stored as minutes (`wait_low`/`wait_high`) plus the display string (`wait_text`) which is what we show ("20 minutes or less", "55min - 1h 25min") |

The metrics are never ranked together: tables split by metric and "shortest" lists are per metric.

### Epic On My Way notes

- `src/data/epic-omw-orgs.json` is the discovery result: `orgs` (scraped; urgent-care reasons by stable `CategoryValue`, ED reasons recorded but never published), `noTimeWait` (urgent care listed but only "N patients currently waiting" or nothing), `noPublicWait` (urgent care reason but `CanShowWaitInfo` off, or no urgent reason), `edOnly`, `error15` (On My Way not enabled: redirects to `/Home/Error?code=15`), `needsPost` (urgent reason seen on the GET but departments not probed yet — next discovery run starts here), `noOmw` (not MyChart, MyChart host not found, or the On My Way page errors), `unreachable` (TCP connect timeout), `sharedWithExisting` (same instance as a listed org), `blocked` (403/406/429 — not retried). Reason-for-visit `Id`s are per-session, so they are looked up on every GET.
- Shared MyChart instances that list another system's clinics set `brands` (department-name regex → brand), e.g. Hendricks' instance also lists St. Elizabeth Physicians (SEP) urgent cares.
- Department `ID`s are encrypted per session too; clinics are keyed by org key + slugified department name.
- EDs (`IsEDDep`), labs, imaging and virtual queues are dropped; `WaitTimeFormat` 3 ("patients currently waiting") is not a time and isn't published.
- Discovery was a polite probe (at most 2 requests per host, ≥3 s apart, stop on 403/429). Many large systems were not found at guessed MyChart hostnames, so the list is not exhaustive.

## Scripts

- `npm run build-clinics -- <crawl-dir>` — rebuild the directory from a crawl of ClockwiseMD group pages (`{gid}.json` files, `{gid, title, hospitals}`) plus a live fetch of CityMD's location list. Writes `src/data/clinics-us.json` (published clinics: urgent care + vet) and `src/data/active-groups.json` (the smallest set of groups whose pages cover every published clinic), and `data/directory-all.json` (every classified clinic, for inspection; not committed). Prints counts by category and state.
- `npm run build-epic-clinics` — reads each org in `src/data/epic-omw-orgs.json` once (sequential, ≥1 s between requests) and replaces the `source: "epic"` rows in `src/data/clinics-us.json`: US address + coordinates + a wait displayed now (or closed now), deduplicated against ClockwiseMD/CityMD (same street number + zip, or within 75 m). Existing slugs are kept. `build-clinics` keeps Epic rows untouched; re-run this after it.
- `npm run scrape` — syncs the directory into SQLite, then fetches every active group page sequentially (at most 1 request/second to clockwisemd.com), CityMD's two JSON files, and every Epic On My Way org (one GET + one POST per urgent-care reason, sequential, ≥1 s apart). Records one reading per clinic, keeps 14 days of raw readings plus a permanent per-clinic hour-of-day average. `MAX_GROUPS=n` limits a local test run.
- `npm run build` — writes `public/search-index.json`, then `next build` → `out/`.
- `npm run dev` — dev server on port 5462.

## Directory rules (scripts/build-clinic-list.ts)

Kept: US state or DC, usable coordinates, wait display on, numeric wait at crawl time, not in demo/test/training groups, not named deactivated/demo/test, deduplicated by address and by name+location. Classified (`src/lib/categories.ts`) into urgent care, vet, ER, lab, occupational health, other — only urgent care and vet are published.

Re-crawling group IDs (~1..1600) is a manual, occasional job; the 30-minute scrape only touches the active groups.

## Deploy

`.github/workflows/scrape-and-deploy.yml`: every 30 minutes, restore the DB from the Actions cache, scrape, build, lftp SFTP mirror `out/` to cPanel. Needs secrets `CPANEL_HOST`, `CPANEL_USER`, `CPANEL_SSH_KEY`, `CPANEL_SSH_PORT`, optional `CPANEL_TARGET_DIR` (defaults to `urgentwaits.com`, i.e. `~/urgentwaits.com/`). It won't run until the repo has a GitHub remote.
