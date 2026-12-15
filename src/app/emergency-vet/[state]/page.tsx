import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { pageAlternates } from "@/lib/site";
import { stateBySlug } from "@/lib/states";
import { getClinicsByState, hasWait, statesWithClinics } from "@/lib/data/clinics";
import { ClinicTable } from "@/components/ClinicTable";
import { Breadcrumbs, EmergencyNote } from "@/components/Breadcrumbs";

export function generateStaticParams() {
  return statesWithClinics("vet").map((s) => ({ state: s.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ state: string }> }): Promise<Metadata> {
  const { state } = await params;
  const s = stateBySlug(state);
  if (!s) return { title: "Not found" };
  return {
    title: `${s.name} emergency vet wait times`,
    description: `Live wait estimates from emergency vets and animal hospitals in ${s.name} that publish them, updated every 30 minutes.`,
    alternates: pageAlternates(`/emergency-vet/${s.slug}/`),
  };
}

export default async function VetStatePage({ params }: { params: Promise<{ state: string }> }) {
  const { state } = await params;
  const s = stateBySlug(state);
  if (!s) notFound();
  const vets = getClinicsByState(s.code, "vet");
  if (!vets.length) notFound();
  const posting = vets.filter(hasWait).length;
  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div>
        <Breadcrumbs items={[{ name: "Emergency vets", href: "/emergency-vet/" }, { name: s.name }]} />
        <h1 className="mt-3 text-3xl md:text-4xl font-bold">{s.name} emergency vet wait times</h1>
        <p className="mt-3 text-ink/70 max-w-3xl">
          {vets.length} animal hospital{vets.length === 1 ? "" : "s"} in {s.name} publish{vets.length === 1 ? "es" : ""} a live wait
          estimate; {posting} {posting === 1 ? "was" : "were"} posting one when we last checked.
        </p>
      </div>
      <EmergencyNote vet />
      <ClinicTable clinics={vets} />
      {getClinicsByState(s.code).length > 0 && (
        <p className="text-sm">
          <Link href={`/urgent-care/${s.slug}/`} className="link">
            Urgent care (for people) in {s.name}
          </Link>
        </p>
      )}
    </div>
  );
}
