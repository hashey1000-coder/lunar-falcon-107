# UrgentWaits

Live urgent care wait estimates for US clinics, taken from each clinic's own online check-in system or its health system's MyChart On My Way page, plus a separate emergency-vet section. Next.js 16 static export (`out/`), SQLite (`data/ucwaits.db`, not committed).

Site URL: `https://urgentwaits.com` (set in `src/lib/site.ts`). Not deployed; no git remote yet.

## Sources

| Source | What | Metric |
|---|---|---|
| ClockwiseMD (Experity) group pages `https://www.clockwisemd.com/groups/{gid}` | `var hsp_info = [...]` per group: each clinic's estimated wait range, patients in line, today's hours | `clockwise_range` — "Estimated wait to be seen" |
| CityMD `locations/resource?_format=json` + `locations/resource/wait-time?_format=json` | ~174 NY/NJ locations and a posted walk-in wait in minutes (CityMD shows values under 5 as "< 5 min") | `citymd_walkin` — "CityMD posted walk-in wait" |
| Epic MyChart "On My Way" per health system (`src/data/epic-omw-orgs.json`): GET `{base}/scheduling/onmyway` (cookies, `__RequestVerificationToken`, reasons for visit) then POST `{base}/Scheduling/OnMyWay/GetOnMyWayDepartmentData` per urgent-care reason | Health-system urgent cares with address, coords, phone, today's hours and the wait MyChart displays (`WaitTimeDisplayString`, only when `CanShowWaitInfo`) | `epic_omw` — "Wait shown in MyChart On My Way", stored as minutes (`wait_low`/`wait_high`) plus the display string (`wait_text`) which is what we show ("20 minutes or less", "55min - 1h 25min") |

| ClockwiseMD API for chain-site clinics (`src/data/clockwise-chains.json`): ids from the chain's own location finder (Fast Pace Health: `theme_args.locationList[].clockwise_id`, 1–6 digit ids only), metadata from `api.clockwisemd.com/v1/hospitals/{id}` at directory build, waits from `/v1/hospitals/{id}/waits` each round | ~300 Fast Pace Health urgent cares (TN, KY, MS, IN, LA, AL, NC, AR) whose group pages (gids 830, 844, 845, 885, 967, 1286) list no clinics. Rows are `source: "clockwise"` with `gid: null`. The scrape skips them in the chain's `quietHours` (22:00–06:00 local; Fast Pace's per-location finder hours disagree with ClockwiseMD's for ~1 in 6 clinics, so they aren't used for skipping) and records them closed | `clockwise_range` (same field as the group pages: `hospital_waits.current_wait`, `queue_length`) |
| PM Pediatric Care `pmpediatriccare.com/find-care/` → `window.pmpLocations` | ~80 pediatric urgent cares with `displayWaitTime` on; street address from each location page's JSON-LD (once, at directory build) | `pmp_walkin` — "PM Pediatric Care est. walk-in wait", shown as the site renders it: ceil to 5 min, "No Wait", "45 Min+", only when open by its hours |
| Exer Urgent Care `exerurgentcare.com/exer-locations/` → `WP_vars.solv` (keyed by Solv id: `post_id`, `waitlist_length`, Pacific `timestamp`) + `.location-card` data attributes | 67 California locations | `patients_in_line` (a count; stale >90 min or outside today's hours → not used) |
| Ohio State Wexner `wexnermedical.osu.edu/urgent-care` → `new kendo.data.DataSource({ data: [...] })` (`WaitTimeMessage`, `WaitTimeLastUpdated`; same text as each location page's `#waitTime .waitTime__text`) | ~10 urgent / advanced urgent cares (behavioral-health and orthopedic left out) | `website_posted` — the text as posted ("4 – 24 mins"), minutes parsed for sorting |
| Nationwide Children's `nationwidechildrens.org/urgent-care` → each card's `<h5>Urgent Care Wait Time</h5><p>…</p>` | 8 pediatric urgent cares | `website_posted` |

Epic orgs with `"metric": "patients_in_line"` (WaitTimeFormat 3, "N patients currently waiting") publish that count as `patients_in_line` (count parsed from `WaitTimeDisplayString`, only when `CanShowWaitInfo`); their rows carry `metric` in the directory, stored as `clinics.wait_metric`.

The metrics are never ranked together: tables split by metric and "shortest" lists are per metric. `patients_in_line` is a head count stored in `queue_length` (no minutes): shown as "3 people in line" / "No one in line", sorted by fewest, with its own "fewest in line" lines; its hour-of-day chart averages the count. Each clinic's metric is `clinicMetric(c)` (`clinics.wait_metric`, else the source default in `src/lib/metrics.ts`).

### Epic On My Way notes

- `src/data/epic-omw-orgs.json` is the discovery result: `orgs` (scraped; urgent-care reasons by stable `CategoryValue`, ED reasons recorded but never published), `noTimeWait` (urgent care listed but only "N patients currently waiting" or nothing), `noPublicWait` (urgent care reason but `CanShowWaitInfo` off, or no urgent reason), `edOnly`, `error15` (On My Way not enabled: redirects to `/Home/Error?code=15`), `needsPost` (urgent reason seen on the GET but departments not probed yet — next discovery run starts here), `noOmw` (not MyChart, MyChart host not found, or the On My Way page errors), `unreachable` (TCP connect timeout), `sharedWithExisting` (same instance as a listed org), `blocked` (403/406/429 — not retried). Reason-for-visit `Id`s are per-session, so they are looked up on every GET.
- Shared MyChart instances that list another system's clinics set `brands` (department-name regex → brand), e.g. Hendricks' instance also lists St. Elizabeth Physicians (SEP) urgent cares.
- Department `ID`s are encrypted per session too; clinics are keyed by org key + slugified department name.
- EDs (`IsEDDep`), labs, imaging and virtual queues are dropped; `WaitTimeFormat` 3 ("patients currently waiting") is not a time: it is published only for orgs marked `"metric": "patients_in_line"`, as a count.
- Discovery was a polite probe (at most 2 requests per host, ≥3 s apart, stop on 403/429). Many large systems were not found at guessed MyChart hostnames, so the list is not exhaustive.

## Scripts

- `npm run build-clinics -- <crawl-dir>` — rebuild the directory from a crawl of ClockwiseMD group pages (`{gid}.json` files, `{gid, title, hospitals}`) plus a live fetch of CityMD's location list. Writes `src/data/clinics-us.json` (published clinics: urgent care + vet) and `src/data/active-groups.json` (the smallest set of groups whose pages cover every published clinic), and `data/directory-all.json` (every classified clinic, for inspection; not committed). Prints counts by category and state.
- `npm run build-epic-clinics` — reads each org in `src/data/epic-omw-orgs.json` once (sequential, ≥1 s between requests) and replaces the `source: "epic"` rows in `src/data/clinics-us.json`: US address + coordinates + a wait displayed now (or closed now), deduplicated against ClockwiseMD/CityMD (same street number + zip, or within 75 m). Existing slugs are kept. `build-clinics` keeps Epic rows untouched; re-run this after it.
- `npm run build-site-clinics` — rebuilds the rows that come from chain and health-system websites: chain-site ClockwiseMD ids (`src/data/clockwise-chains.json`, writes the ids found back to `hospitalIds`), PM Pediatric Care, Exer, Ohio State, Nationwide Children's. Dedupes against every other row (same street number + zip, or within 75 m), keeps slugs, keeps a source's previous rows if it can't be read or yields under half of them (a truncated page once gave Exer 31 of 67). Requests per host are sequential (≥1 s for the API, ≥3 s for websites); hosts run side by side. Run it after `build-clinics` and `build-epic-clinics` (both keep its rows).
- `npm run scrape` — syncs the directory into SQLite, then reads every source side by side (each a different host; per host sequential): active group pages (≥1 s apart, www.clockwisemd.com), chain-site clinics' `/waits` (≥1 s apart, api.clockwisemd.com), CityMD's two JSON files, every Epic On My Way org (one GET + one POST per urgent-care reason, sequential, ≥1 s apart), and one page each for PM Pediatric Care, Exer, Ohio State and Nationwide Children's. Prints the time each source took. Records one reading per clinic, keeps 14 days of raw readings plus a permanent per-clinic hour-of-day average. `MAX_GROUPS=n` limits a local test run.
- `npm run build` — writes `public/search-index.json`, then `next build` → `out/`.
- `npm run dev` — dev server on port 5462.

## Directory rules (scripts/build-clinic-list.ts)

Kept: US state or DC, usable coordinates, wait display on and numeric wait at crawl time (or already listed: a listed clinic is kept even if it had its wait display off at crawl time), not in demo/test/training groups, not named deactivated/demo/test, deduplicated by address and by name+location. Classified (`src/lib/categories.ts`) into urgent care, vet, ER, lab, occupational health, other — only urgent care and vet are published.

Re-crawling group IDs (1 up to 150 past the highest live group: ~6,500 pages as of Dec 2026) runs weekly in `.github/workflows/refresh-directory.yml` (Wednesdays 20:00 UTC, US afternoon, so clinics are open and posting waits): `npm run crawl-clockwise -- <dir>` (one page every 2 s, ~230 min; a page that fails with a network error is retried once after 15 s; `--from N` / `--max N` crawl a sub-range), then `build-clinics`, then `build-epic-clinics`, then `build-site-clinics`, committing the directory if it changed. It can also be run by hand the same way. The 30-minute scrape only touches the active groups.

Rebuilds never drop a clinic that is already listed just because it isn't posting a wait at that moment; only clinics their source no longer lists are dropped, and each one is named in the log.

## Deploy

`.github/workflows/scrape-and-deploy.yml`: every 30 minutes, restore the DB from the Actions cache, scrape, build, lftp SFTP mirror `out/` to cPanel. Needs secrets `CPANEL_HOST`, `CPANEL_USER`, `CPANEL_SSH_KEY`, `CPANEL_SSH_PORT`, optional `CPANEL_TARGET_DIR` (defaults to `urgentwaits.com`, i.e. `~/urgentwaits.com/`). It won't run until the repo has a GitHub remote.
