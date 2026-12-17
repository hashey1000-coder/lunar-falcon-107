import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { pageAlternates } from "@/lib/site";
import { stateBySlug } from "@/lib/states";
import { getBrands, getCitiesByState, getClinicsByState, hasWait, statesWithClinics } from "@/lib/data/clinics";
import { ClinicTable } from "@/components/ClinicTable";
import { Breadcrumbs, EmergencyNote } from "@/components/Breadcrumbs";
import { formatUsTime } from "@/lib/utils";
import { clinicMetric, isCountMetric } from "@/lib/metrics";
import { BestLines } from "@/components/BestLines";
import { QuietNote } from "@/components/LiveSummary";

export function generateStaticParams() {
  return statesWithClinics().map((s) => ({ state: s.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ state: string }> }): Promise<Metadata> {
  const { state } = await params;
  const s = stateBySlug(state);
  if (!s) return { title: "Not found" };
  const n = getClinicsByState(s.code).length;
  return {
    title: `${s.name} urgent care wait times right now`,
    description: `Live estimated wait times for ${n} urgent care clinic${n === 1 ? "" : "s"} in ${s.name}, by city, updated every 30 minutes from each clinic's own check-in system.`,
    alternates: pageAlternates(`/urgent-care/${s.slug}/`),
  };
}

export default async function StatePage({ params }: { params: Promise<{ state: string }> }) {
  const { state } = await params;
  const s = stateBySlug(state);
  if (!s) notFound();
  const clinics = getClinicsByState(s.code);
  // The state's most common clinic time zone, for the overnight note.
  const tzCount = new Map<string, number>();
  for (const x of clinics) tzCount.set(x.tz, (tzCount.get(x.tz) ?? 0) + 1);
  const stateTz = [...tzCount].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "America/New_York";
  if (!clinics.length) notFound();
  const posting = clinics.filter(hasWait);
  const cities = getCitiesByState(s.code);
  const brands = getBrands().filter((b) => b.states.includes(s.code) && b.category === "urgent_care");
  const latest = clinics.reduce<string | null>((m, c) => (c.scraped_at && (!m || c.scraped_at > m) ? c.scraped_at : m), null);
  // Top 15 per metric, picked in the browser from the live waits: each kind of
  // figure is ranked only against its own kind.
  const hasCount = clinics.some((c) => isCountMetric(clinicMetric(c)));
  const vets = getClinicsByState(s.code, "vet");

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      <div>
        <Breadcrumbs items={[{ name: "Urgent care", href: "/urgent-care/" }, { name: s.name }]} />
        <h1 className="mt-3 text-3xl md:text-4xl font-bold">{s.name} urgent care wait times</h1>
        <p className="mt-3 text-ink/70 max-w-3xl">
          We track <strong className="text-ink">{clinics.length}</strong> urgent care clinic{clinics.length === 1 ? "" : "s"} in{" "}
          {cities.length} {s.name} cit{cities.length === 1 ? "y" : "ies"} that publish a live wait estimate.{" "}
          <strong className="text-ink">{posting.length}</strong> {posting.length === 1 ? "was" : "were"} posting a wait when we
          last checked ({formatUsTime(latest, s.tz)}).
        </p>
        <BestLines clinics={clinics} showPlace />
      </div>

      <section>
        <h2 className="text-2xl font-bold">
          Shortest posted waits{hasCount ? " and fewest in line" : ""} in {s.name} right now
        </h2>
        <p className="mt-1 text-sm text-ink/60">
          Sorted by the clinic&apos;s own figure. Different kinds of figures are listed separately
          {hasCount ? "; patient counts are sorted by fewest in line" : ""}.
        </p>
        <div className="mt-4">
          <ClinicTable
            clinics={clinics}
            postingOnly
            limit={15}
            empty={<QuietNote place={s.name} tz={stateTz} />}
          />
        </div>
      </section>

      <section>
        <h2 className="text-2xl font-bold">Urgent care wait times by city</h2>
        <ul className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {cities.map((c) => (
            <li key={c.slug}>
              <Link href={`/urgent-care/${s.slug}/${c.slug}/`} className="flex justify-between gap-3 rounded-xl bg-white border border-line px-4 py-2.5 hover:border-brand">
                <span className="font-medium text-brand">{c.name}</span>
                <span className="text-xs text-ink/55 whitespace-nowrap self-center">
                  {c.count} clinic{c.count === 1 ? "" : "s"}
                  {c.withWait ? ` · ${c.withWait} posting` : ""}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {brands.length > 0 && (
        <section>
          <h2 className="text-2xl font-bold">Urgent care brands in {s.name}</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {brands.map((b) => (
              <li key={b.slug}>
                <Link href={`/brands/${b.slug}/`} className="inline-block rounded-full border border-line bg-white px-4 py-1.5 text-sm hover:border-brand">
                  {b.name} <span className="text-ink/50">({b.count})</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="text-2xl font-bold">All {s.name} clinics we track</h2>
        <div className="mt-4">
          <ClinicTable clinics={clinics} />
        </div>
      </section>

      {vets.length > 0 && (
        <p className="text-sm">
          Looking for an animal hospital?{" "}
          <Link href={`/emergency-vet/${s.slug}/`} className="link">
            Emergency vet wait times in {s.name} ({vets.length})
          </Link>
        </p>
      )}
      <EmergencyNote />
    </div>
  );
}
