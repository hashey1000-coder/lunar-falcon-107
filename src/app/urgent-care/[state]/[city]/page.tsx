import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { pageAlternates } from "@/lib/site";
import { STATE_BY_CODE, stateBySlug } from "@/lib/states";
import { byCategory, getCities, getCity, getClinicsInCity, hasWait, nearestTo, MIN_INDEXED_CITY_CLINICS } from "@/lib/data/clinics";
import { ClinicTable } from "@/components/ClinicTable";
import { Breadcrumbs, EmergencyNote } from "@/components/Breadcrumbs";
import { formatUsTime } from "@/lib/utils";
import { METRICS, clinicMetric, isCountMetric } from "@/lib/metrics";
import { bestPerMetric } from "@/components/BestLines";
import { clinicWaitText } from "@/lib/data/clinics";

export function generateStaticParams() {
  return getCities().map((c) => ({ state: STATE_BY_CODE[c.state].slug, city: c.slug }));
}

type Params = Promise<{ state: string; city: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { state, city } = await params;
  const s = stateBySlug(state);
  const c = s ? getCity(s.code, city) : null;
  if (!s || !c) return { title: "Not found" };
  return {
    title: `${c.name}, ${s.code} urgent care wait times (live)`,
    description: `Current wait estimates for ${c.count === 1 ? "the urgent care clinic" : `${c.count} urgent care clinics`} in ${c.name}, ${s.name}, plus nearby options, updated every 30 minutes from each clinic's own check-in system.`,
    alternates: pageAlternates(`/urgent-care/${s.slug}/${c.slug}/`),
    // A one-clinic town's page mostly repeats that clinic's page: kept for
    // visitors (and linked), but not offered to search engines (see sitemap.ts).
    ...(c.count < MIN_INDEXED_CITY_CLINICS ? { robots: { index: false, follow: true } } : {}),
  };
}

const NEARBY_MILES = 15;

export default async function CityPage({ params }: { params: Params }) {
  const { state, city } = await params;
  const s = stateBySlug(state);
  const c = s ? getCity(s.code, city) : null;
  if (!s || !c) notFound();
  const clinics = getClinicsInCity(s.code, c.slug);
  const ids = new Set(clinics.map((x) => x.id));
  const nearby = nearestTo(
    c.lat,
    c.lng,
    byCategory("urgent_care").filter((x) => !ids.has(x.id)),
    12,
    NEARBY_MILES
  );
  const posting = clinics.filter(hasWait);
  // Best per metric: different measures are never ranked against each other.
  const bests = bestPerMetric(clinics);
  const timeBests = bests.filter((b) => !isCountMetric(clinicMetric(b)));
  const countBest = bests.find((b) => isCountMetric(clinicMetric(b)));
  const latest = clinics.reduce<string | null>((m, x) => (x.scraped_at && (!m || x.scraped_at > m) ? x.scraped_at : m), null);
  const tz = clinics[0].tz;
  const otherCities = getCities()
    .filter((x) => x.state === s.code && x.slug !== c.slug)
    .map((x) => ({ ...x, d: Math.hypot(x.lat - c.lat, (x.lng - c.lng) * Math.cos((c.lat * Math.PI) / 180)) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 10);

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      <div>
        <Breadcrumbs items={[{ name: "Urgent care", href: "/urgent-care/" }, { name: s.name, href: `/urgent-care/${s.slug}/` }, { name: c.name }]} />
        <h1 className="mt-3 text-3xl md:text-4xl font-bold">
          {c.name}, {s.code} urgent care wait times
        </h1>
        <p className="mt-3 text-ink/70 max-w-3xl">
          {clinics.length === 1 ? "One urgent care clinic" : `${clinics.length} urgent care clinics`} in {c.name} publish
          {clinics.length === 1 ? "es" : ""} a live wait estimate (or how many patients are in line) through{" "}
          {clinics.length === 1 ? "its" : "their"} check-in system or website. When we last checked ({formatUsTime(latest, tz)}),{" "}
          {posting.length === 0 ? (
            <>
              none {clinics.length === 1 ? "was" : "were"} posting a{" "}
              {clinics.every((x) => isCountMetric(clinicMetric(x))) ? "patient count" : "wait"} (they may be closed).
            </>
          ) : (
            <>
              {posting.length} {posting.length === 1 ? "was" : "were"} posting{" "}
              {timeBests.length && countBest ? "a wait or a patient count" : timeBests.length ? "a wait" : "a patient count"}
              {timeBests.map((b, i) => (
                <span key={clinicMetric(b)}>
                  {i === 0 ? "; the shortest was " : "; the shortest "}
                  {i > 0 && <>{METRICS[clinicMetric(b)].phrase} was </>}
                  <strong className="text-ink">{clinicWaitText(b)}</strong> at{" "}
                  <Link href={`/clinics/${b.slug}/`} className="link">
                    {b.name}
                  </Link>
                  {i === 0 && <> ({METRICS[clinicMetric(b)].phrase})</>}
                </span>
              ))}
              {countBest && (
                <span>
                  ; fewest patients in line: <strong className="text-ink">{clinicWaitText(countBest)}</strong> at{" "}
                  <Link href={`/clinics/${countBest.slug}/`} className="link">
                    {countBest.name}
                  </Link>{" "}
                  (a head count, not a wait time)
                </span>
              )}
              .
            </>
          )}
        </p>
      </div>

      <section>
        <h2 className="text-2xl font-bold">Urgent care in {c.name}</h2>
        <div className="mt-4">
          <ClinicTable clinics={clinics} />
        </div>
      </section>

      {nearby.length > 0 && (
        <section>
          <h2 className="text-2xl font-bold">Nearby urgent care (within {NEARBY_MILES} miles)</h2>
          <p className="mt-1 text-sm text-ink/60">Straight-line distance from the middle of {c.name}&apos;s listed clinics.</p>
          <div className="mt-4">
            <ClinicTable clinics={nearby} showDistance />
          </div>
        </section>
      )}

      <section className="card p-6 text-sm text-ink/75 space-y-2">
        <h2 className="text-xl font-bold text-ink">About these wait times</h2>
        <p>
          Each figure comes from the clinic&apos;s own online check-in system or its own website and is refreshed on this
          page about every 30 minutes. A wait is the clinic&apos;s guess for someone checking in now, not a guaranteed time:
          patients with appointments or more serious symptoms can be seen first. Where a clinic publishes how many patients
          are in line rather than a time, that head count is listed separately and isn&apos;t a wait estimate. Checking in
          online, where the clinic offers it, usually holds your place in line.
        </p>
        <p>
          <Link href="/guides/urgent-care-vs-emergency-room/" className="link">
            Urgent care or the emergency room?
          </Link>{" "}
          ·{" "}
          <Link href="/guides/urgent-care-costs-and-insurance/" className="link">
            Urgent care costs and insurance
          </Link>
        </p>
      </section>

      {otherCities.length > 0 && (
        <section>
          <h2 className="text-xl font-bold">Other {s.name} cities nearby</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {otherCities.map((x) => (
              <li key={x.slug}>
                <Link href={`/urgent-care/${s.slug}/${x.slug}/`} className="inline-block rounded-full border border-line bg-white px-4 py-1.5 text-sm hover:border-brand">
                  {x.name} <span className="text-ink/50">({x.count})</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <EmergencyNote />
    </div>
  );
}
