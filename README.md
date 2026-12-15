# UrgentWaits

Live urgent care wait estimates for US clinics, taken from each clinic's own online check-in system, plus a separate emergency-vet section. Next.js 16 static export (`out/`), SQLite (`data/ucwaits.db`, not committed).

Site URL: `https://urgentwaits.com` (set in `src/lib/site.ts`). Not deployed; no git remote yet.

## Sources

| Source | What | Metric |
|---|---|---|
| ClockwiseMD (Experity) group pages `https://www.clockwisemd.com/groups/{gid}` | `var hsp_info = [...]` per group: each clinic's estimated wait range, patients in line, today's hours | `clockwise_range` — "Estimated wait to be seen" |
| CityMD `locations/resource?_format=json` + `locations/resource/wait-time?_format=json` | ~174 NY/NJ locations and a posted walk-in wait in minutes (CityMD shows values under 5 as "< 5 min") | `citymd_walkin` — "CityMD posted walk-in wait" |

The two metrics are never ranked together: tables split by metric and "shortest" lists are per metric.

## Scripts

- `npm run build-clinics -- <crawl-dir>` — rebuild the directory from a crawl of ClockwiseMD group pages (`{gid}.json` files, `{gid, title, hospitals}`) plus a live fetch of CityMD's location list. Writes `src/data/clinics-us.json` (published clinics: urgent care + vet) and `src/data/active-groups.json` (the smallest set of groups whose pages cover every published clinic), and `data/directory-all.json` (every classified clinic, for inspection; not committed). Prints counts by category and state.
- `npm run scrape` — syncs the directory into SQLite, then fetches every active group page sequentially (at most 1 request/second to clockwisemd.com) and CityMD's two JSON files. Records one reading per clinic, keeps 14 days of raw readings plus a permanent per-clinic hour-of-day average. `MAX_GROUPS=n` limits a local test run.
- `npm run build` — writes `public/search-index.json`, then `next build` → `out/`.
- `npm run dev` — dev server on port 5462.

## Directory rules (scripts/build-clinic-list.ts)

Kept: US state or DC, usable coordinates, wait display on, numeric wait at crawl time, not in demo/test/training groups, not named deactivated/demo/test, deduplicated by address and by name+location. Classified (`src/lib/categories.ts`) into urgent care, vet, ER, lab, occupational health, other — only urgent care and vet are published.

Re-crawling group IDs (~1..1600) is a manual, occasional job; the 30-minute scrape only touches the active groups.

## Deploy

`.github/workflows/scrape-and-deploy.yml`: every 30 minutes, restore the DB from the Actions cache, scrape, build, lftp SFTP mirror `out/` to cPanel. Needs secrets `CPANEL_HOST`, `CPANEL_USER`, `CPANEL_SSH_KEY`, `CPANEL_SSH_PORT`, optional `CPANEL_TARGET_DIR` (defaults to `urgentwaits.com`, i.e. `~/urgentwaits.com/`). It won't run until the repo has a GitHub remote.
