import type { Metadata } from "next";
import { Prose } from "@/components/Prose";
import { pageAlternates } from "@/lib/site";
import { getSourceStatuses, getAllClinics, type ClinicWithWait } from "@/lib/data/clinics";
import { formatUsTime, hostOf } from "@/lib/utils";
import epicOrgs from "@/data/epic-omw-orgs.json";
import type { OmwOrg } from "@/lib/scrape/epic";
import chains from "@/data/clockwise-chains.json";
import hidden from "@/data/clockwise-hidden.json";

const chainIds = new Set(chains.chains.flatMap((c) => c.hospitalIds.map(String)));
/** Clinics listed from a group's wait feed (their group page doesn't list them). */
const hiddenIds = new Set(
  Object.entries(hidden.checks as unknown as Record<string, [string, string, number]>)
    .filter(([, v]) => v[0].startsWith("listed"))
    .map(([id]) => id),
);

export const metadata: Metadata = {
  title: "Data sources",
  description: "Who publishes the urgent care wait estimates shown on this site, and when we last read each source.",
  alternates: pageAlternates("/data-sources/"),
};

const SOURCES: { key: string; count: (c: ClinicWithWait) => boolean; name: string; url: string; what: string }[] = [
  {
    key: "clockwise",
    count: (c) => c.source === "clockwise" && !chainIds.has(c.source_id) && !hiddenIds.has(c.source_id),
    name: "ClockwiseMD by Experity",
    url: "https://www.clockwisemd.com/",
    what: "Online check-in and queue management software used by urgent care clinics. Each clinic group's public page lists its locations with an estimated wait range, patients in line and today's hours. The estimates are produced by the clinics' own check-in systems.",
  },
  {
    key: "clockwise_api",
    count: (c) => c.source === "clockwise" && hiddenIds.has(c.source_id),
    name: "ClockwiseMD group wait feeds",
    url: "https://www.clockwisemd.com/",
    what: "Many ClockwiseMD clinic groups, including large health systems, don't list their clinics on their public group page. ClockwiseMD also publishes a public wait feed for each group, with the same estimated wait range for every clinic in it. Because that feed also covers clinics that have chosen not to show patients a wait, we list a clinic from it only if the clinic's own public online check-in page shows the current walk-in wait or the number of patients in line, we publish only the figure that page shows (for a clinic whose page shows the number in line, that count, under \u201cpatients in line\u201d, and never the feed's minutes), and we stop showing its figure if the check-in page stops showing it. The feed has no opening hours, so none are shown for these clinics.",
  },
  {
    key: "clockwise_api",
    count: (c) => c.source === "clockwise" && chainIds.has(c.source_id),
    name: "Fast Pace Health (through ClockwiseMD)",
    url: "https://fastpacehealth.com/location-finder/",
    what: "Fast Pace Health's urgent care clinics (Tennessee, Kentucky, Mississippi, Indiana, Louisiana, Alabama, North Carolina and Arkansas) use ClockwiseMD too, but their ClockwiseMD group pages don't list them. We take each clinic's ClockwiseMD id from Fast Pace Health's own location finder and read the same estimated wait range from ClockwiseMD's public per-group wait feeds (or its per-clinic feed for a clinic no group feed carries), so these figures are the same kind as other ClockwiseMD clinics'. Between 10 pm and 6 am local time, when none of them is open, we show them as closed.",
  },
  {
    key: "citymd",
    count: (c) => c.source === "citymd",
    name: "CityMD",
    url: "https://www.citymd.com/urgent-care-locations",
    what: "CityMD's website publishes its locations (addresses, hours, coordinates) and a walk-in wait time in minutes for each location in New York and New Jersey.",
  },
  {
    key: "pmp",
    count: (c) => c.source === "pmp",
    name: "PM Pediatric Care",
    url: "https://pmpediatriccare.com/find-care/",
    what: "A pediatric urgent care chain. Its location finder shows each location's hours and an estimated walk-in wait (rounded up to the next 5 minutes, \u201cNo Wait\u201d, or \u201c45 Min+\u201d). We list the locations where it displays that wait and show it exactly as worded.",
  },
  {
    key: "exer",
    count: (c) => c.source === "exer",
    name: "Exer Urgent Care",
    url: "https://exerurgentcare.com/exer-locations/",
    what: "A California urgent care chain. Its locations page shows how many patients are in line at each location, from its online check-in, and today's hours. That is a count of people, not a wait time, so it is published under \u201cpatients in line\u201d and never mixed into wait-time rankings.",
  },
  {
    key: "osu",
    count: (c) => c.source === "osu",
    name: "Ohio State Wexner Medical Center",
    url: "https://wexnermedical.osu.edu/urgent-care",
    what: "Ohio State's urgent care page lists its urgent care and advanced urgent care locations in central Ohio with an estimated wait (for example \u201c4 \u2013 24 mins\u201d) or \u201cClosed \u2013 Opens 9 a.m. today\u201d. We show the wait as posted. Behavioral-health and orthopedic urgent care are left out.",
  },
  {
    key: "nationwide",
    count: (c) => c.source === "nationwide",
    name: "Nationwide Children's Hospital",
    url: "https://www.nationwidechildrens.org/urgent-care",
    what: "Nationwide Children's urgent care page lists its pediatric urgent care locations in central Ohio, each with an \u201cUrgent Care Wait Time\u201d box. We show the wait as posted.",
  },
  {
    key: "metrohealth",
    count: (c) => c.source === "metrohealth",
    name: "MetroHealth Express Care",
    url: "https://www.metrohealth.org/en/medical-services/express-care/",
    what: "MetroHealth's Express Care page lists its walk-in Express Care locations in the Cleveland area with the week's hours and an \u201cEstimated wait time\u201d for each (for example \u201c38 min\u201d). We show the wait as posted, and show a location as closed outside the hours the page lists.",
  },
  {
    key: "epic",
    count: (c) => c.source === "epic",
    name: "Health systems' MyChart \u201cOn My Way\u201d (Epic)",
    url: "https://www.mychart.org/",
    what: "Many hospital systems run Epic's MyChart patient portal and switch on its public \u201cOn My Way\u201d page, which lists their urgent care and walk-in clinics with an address, today's hours and the wait the system chooses to display. Each health system decides whether a wait is shown and how it is worded; a few show the number of patients currently waiting instead of a time, which we publish as a patient count. The health systems we read are listed below.",
  },
];

export default function DataSourcesPage() {
  const status = new Map(getSourceStatuses().map((s) => [s.source, s]));
  const all = getAllClinics();
  const perBrand = new Map<string, number>();
  for (const c of all) {
    if (c.source === "epic") {
      const k = c.source_id.split(":")[0];
      perBrand.set(k, (perBrand.get(k) ?? 0) + 1);
    }
  }
  const epicSystems = (epicOrgs as { orgs: OmwOrg[] }).orgs
    .map((o) => ({ ...o, n: perBrand.get(o.key) ?? 0 }))
    .filter((o) => o.n > 0)
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Prose title="Data sources" intro="The wait estimates on this site are published by clinics and their check-in systems. We collect and label them; we don't create them.">
      {SOURCES.map((s) => {
        const st = status.get(s.key);
        return (
          <div key={s.name} className="card p-5">
            <h2>{s.name}</h2>
            <p>{s.what}</p>
            <p className="text-sm">
              Clinics on this site from this source: <strong>{all.filter(s.count).length}</strong>. Last read:{" "}
              {st ? `${formatUsTime(st.ran_at, "America/New_York")} (${st.ok ? `OK, ${st.readings} readings` : "failed"})` : "not yet"}.
            </p>
            <p className="text-sm">
              Website: <a href={s.url} rel="noopener">{s.url.replace(/^https:\/\//, "")}</a>
            </p>
          </div>
        );
      })}
      <h2>Health systems publishing urgent care waits in MyChart On My Way</h2>
      <p>
        These health systems show urgent care or walk-in clinic waits on their public MyChart On My Way page. We read
        only their urgent care and walk-in listings; emergency departments that some of them also list are not shown on
        this site.
      </p>
      <ul>
        {epicSystems.map((o) => (
          <li key={o.key}>
            <strong>{o.name}</strong>: {o.n} {o.n === 1 ? "clinic" : "clinics"} on this site
            {o.metric === "patients_in_line" ? " (shows patients currently waiting, not a time)" : ""} ·{" "}
            <a href={`${o.base}/scheduling/onmyway`} rel="noopener nofollow">
              {hostOf(o.base)}
            </a>
          </li>
        ))}
      </ul>
      <h2>Credit and ownership</h2>
      <p>
        Wait estimates, patient counts, clinic names, addresses, phone numbers and hours belong to the clinics and are
        published by them through ClockwiseMD (Experity), on CityMD&apos;s, Fast Pace Health&apos;s, PM Pediatric Care&apos;s
        and Exer Urgent Care&apos;s websites, on Ohio State Wexner Medical Center&apos;s, Nationwide Children&apos;s
        Hospital&apos;s and MetroHealth&apos;s websites, or through each health system&apos;s MyChart On My Way page. We are not
        affiliated with Experity, CityMD, Fast Pace Health, PM Pediatric Care, Exer Urgent Care, Ohio State, Nationwide
        Children&apos;s, MetroHealth, Epic Systems or any clinic or health system. MyChart and On My Way are Epic&apos;s; other trademarks belong to their owners.
      </p>
      <h2>Corrections</h2>
      <p>
        If you run a clinic and something here is wrong, or you&apos;d like your listing removed, please contact us and
        we&apos;ll act on it promptly.
      </p>
    </Prose>
  );
}
