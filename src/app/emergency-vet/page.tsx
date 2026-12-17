import Link from "next/link";
import type { Metadata } from "next";
import { pageAlternates } from "@/lib/site";
import { byCategory, getClinicsByState, statesWithClinics } from "@/lib/data/clinics";
import { ClinicTable } from "@/components/ClinicTable";
import { Breadcrumbs, EmergencyNote } from "@/components/Breadcrumbs";
import { QuietNote } from "@/components/LiveSummary";
import { NearMeClient } from "@/components/NearMeClient";

export const metadata: Metadata = {
  title: "Emergency vet wait times right now",
  description:
    "Live wait estimates from emergency vets and animal hospitals that publish them through their online check-in system, updated every 30 minutes.",
  alternates: pageAlternates("/emergency-vet/"),
};

export default function VetIndex() {
  const vets = byCategory("vet");
  const states = statesWithClinics("vet");
  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      <div>
        <Breadcrumbs items={[{ name: "Emergency vets" }]} />
        <h1 className="mt-3 text-3xl md:text-4xl font-bold">Emergency vet wait times</h1>
        <p className="mt-3 text-ink/70 max-w-3xl">
          Some emergency and urgent-care animal hospitals publish a live wait estimate through the same online check-in
          systems urgent care clinics use. We list the {vets.length} we&apos;ve found. Emergency vets see the most critical
          animals first, so a posted wait applies to stable pets.
        </p>
      </div>
      <EmergencyNote vet />
      <section>
        <h2 className="text-2xl font-bold">Find an emergency vet near me</h2>
        <div className="mt-4">
          <NearMeClient kind="v" />
        </div>
      </section>
      <section>
        <h2 className="text-2xl font-bold">Posting a wait right now</h2>
        <div className="mt-4">
          <ClinicTable clinics={vets} showState postingOnly limit={20} empty={<QuietNote what="No emergency vet" overnight={false} />} />
        </div>
      </section>
      <section>
        <h2 className="text-2xl font-bold">By state</h2>
        <ul className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {states.map((s) => {
            const n = getClinicsByState(s.code, "vet").length;
            return (
              <li key={s.code}>
                <Link href={`/emergency-vet/${s.slug}/`} className="flex justify-between rounded-xl bg-white border border-line px-4 py-2.5 hover:border-brand">
                  <span className="font-medium text-brand">{s.name}</span>
                  <span className="text-xs text-ink/55 self-center">{n}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
