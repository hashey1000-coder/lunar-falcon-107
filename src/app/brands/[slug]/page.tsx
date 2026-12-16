import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { pageAlternates } from "@/lib/site";
import { STATE_BY_CODE } from "@/lib/states";
import { byWait, getBrandBySlug, getBrands, getClinicsByBrand, hasWait } from "@/lib/data/clinics";
import { ClinicTable } from "@/components/ClinicTable";
import { Breadcrumbs, EmergencyNote } from "@/components/Breadcrumbs";
import { formatUsTime } from "@/lib/utils";
import { clinicMetric, isCountMetric } from "@/lib/metrics";
import { BestLines } from "@/components/BestLines";

export function generateStaticParams() {
  return getBrands().map((b) => ({ slug: b.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const b = getBrandBySlug(slug);
  if (!b) return { title: "Not found" };
  return {
    title: `${b.name} wait times at all ${b.count} locations`,
    description: `Live wait estimates for every ${b.name} location we track (${b.states.map((s) => STATE_BY_CODE[s].name).join(", ")}), updated every 30 minutes.`,
    alternates: pageAlternates(`/brands/${b.slug}/`),
  };
}

export default async function BrandPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const b = getBrandBySlug(slug);
  if (!b) notFound();
  const clinics = getClinicsByBrand(b.id);
  const posting = clinics.filter(hasWait).sort(byWait);
  const allCount = clinics.every((c) => isCountMetric(clinicMetric(c)));
  const latest = clinics.reduce<string | null>((m, c) => (c.scraped_at && (!m || c.scraped_at > m) ? c.scraped_at : m), null);
  const vet = b.category === "vet";
  const byState = b.states.map((code) => ({ code, list: clinics.filter((c) => c.state === code) }));

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      <div>
        <Breadcrumbs items={[{ name: "Brands", href: "/brands/" }, { name: b.name }]} />
        <h1 className="mt-3 text-3xl md:text-4xl font-bold">{b.name} wait times</h1>
        <p className="mt-3 text-ink/70 max-w-3xl">
          {clinics.length} {b.name} locations publish {allCount ? "how many patients are in line" : "a live wait estimate"}.{" "}
          {posting.length} {posting.length === 1 ? "was" : "were"} posting {allCount ? "a count" : "a wait"} when we last checked (
          {formatUsTime(latest, clinics[0].tz)}). This site is independent and not affiliated with {b.name}.
        </p>
        <BestLines clinics={clinics} showPlace />
      </div>
      {byState.map(({ code, list }) => (
        <section key={code}>
          <h2 className="text-2xl font-bold">
            {b.name} in{" "}
            <Link href={vet ? `/emergency-vet/${STATE_BY_CODE[code].slug}/` : `/urgent-care/${STATE_BY_CODE[code].slug}/`} className="hover:underline">
              {STATE_BY_CODE[code].name}
            </Link>{" "}
            <span className="text-ink/45 font-normal text-lg">({list.length})</span>
          </h2>
          <div className="mt-4">
            <ClinicTable clinics={list} />
          </div>
        </section>
      ))}
      <EmergencyNote vet={vet} />
    </div>
  );
}
