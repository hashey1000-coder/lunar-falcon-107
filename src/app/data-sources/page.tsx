import type { Metadata } from "next";
import { Prose } from "@/components/Prose";
import { pageAlternates } from "@/lib/site";
import { getSourceStatuses, getAllClinics } from "@/lib/data/clinics";
import { formatUsTime, hostOf } from "@/lib/utils";
import epicOrgs from "@/data/epic-omw-orgs.json";
import type { OmwOrg } from "@/lib/scrape/epic";

export const metadata: Metadata = {
  title: "Data sources",
  description: "Who publishes the urgent care wait estimates shown on this site, and when we last read each source.",
  alternates: pageAlternates("/data-sources/"),
};

const SOURCES = [
  {
    key: "clockwise",
    name: "ClockwiseMD by Experity",
    url: "https://www.clockwisemd.com/",
    what: "Online check-in and queue management software used by urgent care clinics. Each clinic group's public page lists its locations with an estimated wait range, patients in line and today's hours. The estimates are produced by the clinics' own check-in systems.",
  },
  {
    key: "citymd",
    name: "CityMD",
    url: "https://www.citymd.com/urgent-care-locations",
    what: "CityMD's website publishes its locations (addresses, hours, coordinates) and a walk-in wait time in minutes for each location in New York and New Jersey.",
  },
  {
    key: "epic",
    name: "Health systems' MyChart \u201cOn My Way\u201d (Epic)",
    url: "https://www.mychart.org/",
    what: "Many hospital systems run Epic's MyChart patient portal and switch on its public \u201cOn My Way\u201d page, which lists their urgent care and walk-in clinics with an address, today's hours and the wait the system chooses to display. Each health system decides whether a wait is shown and how it is worded. The health systems we read are listed below.",
  },
];

export default function DataSourcesPage() {
  const status = new Map(getSourceStatuses().map((s) => [s.source, s]));
  const counts = new Map<string, number>();
  const perBrand = new Map<string, number>();
  for (const c of getAllClinics()) {
    counts.set(c.source, (counts.get(c.source) ?? 0) + 1);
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
          <div key={s.key} className="card p-5">
            <h2>{s.name}</h2>
            <p>{s.what}</p>
            <p className="text-sm">
              Clinics on this site from this source: <strong>{counts.get(s.key) ?? 0}</strong>. Last read:{" "}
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
            <strong>{o.name}</strong>: {o.n} {o.n === 1 ? "clinic" : "clinics"} on this site ·{" "}
            <a href={`${o.base}/scheduling/onmyway`} rel="noopener nofollow">
              {hostOf(o.base)}
            </a>
          </li>
        ))}
      </ul>
      <h2>Credit and ownership</h2>
      <p>
        Wait estimates, clinic names, addresses, phone numbers and hours belong to the clinics and are published by them
        through ClockwiseMD (Experity), on CityMD&apos;s website, or through each health system&apos;s MyChart On My Way page.
        We are not affiliated with Experity, CityMD, Epic Systems or any clinic or health system. MyChart and On My Way are
        Epic&apos;s; other trademarks belong to their owners.
      </p>
      <h2>Corrections</h2>
      <p>
        If you run a clinic and something here is wrong, or you&apos;d like your listing removed, please contact us and
        we&apos;ll act on it promptly.
      </p>
    </Prose>
  );
}
