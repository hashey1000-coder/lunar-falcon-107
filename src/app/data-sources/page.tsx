import type { Metadata } from "next";
import { Prose } from "@/components/Prose";
import { pageAlternates } from "@/lib/site";
import { getSourceStatuses, getAllClinics } from "@/lib/data/clinics";
import { formatUsTime } from "@/lib/utils";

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
];

export default function DataSourcesPage() {
  const status = new Map(getSourceStatuses().map((s) => [s.source, s]));
  const counts = new Map<string, number>();
  for (const c of getAllClinics()) counts.set(c.source, (counts.get(c.source) ?? 0) + 1);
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
      <h2>Credit and ownership</h2>
      <p>
        Wait estimates, clinic names, addresses, phone numbers and hours belong to the clinics and are published by them
        through ClockwiseMD (Experity) or, for CityMD, on CityMD&apos;s website. We are not affiliated with Experity, CityMD or
        any clinic. Trademarks belong to their owners.
      </p>
      <h2>Corrections</h2>
      <p>
        If you run a clinic and something here is wrong, or you&apos;d like your listing removed, please contact us and
        we&apos;ll act on it promptly.
      </p>
    </Prose>
  );
}
