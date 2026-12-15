import type { Metadata } from "next";
import Link from "next/link";
import { pageAlternates } from "@/lib/site";
import { NearMeClient } from "@/components/NearMeClient";
import { EmergencyNote } from "@/components/Breadcrumbs";

export const metadata: Metadata = {
  title: "Urgent care near me: live wait times",
  description: "Find the urgent care clinics closest to you that publish live wait estimates, and check in online.",
  alternates: pageAlternates("/near-me/"),
};

export default function NearMePage() {
  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <h1 className="text-4xl font-bold">Urgent care near me</h1>
      <p className="text-ink/70">
        Your location is used only inside your browser to sort clinics by distance. It is never sent to us. We only list
        clinics that publish a live wait, so there may be other urgent care clinics near you.
      </p>
      <EmergencyNote />
      <NearMeClient />
      <p className="text-sm text-ink/60">
        Prefer to browse? <Link href="/urgent-care/" className="link">Urgent care by state and city</Link> ·{" "}
        <Link href="/emergency-vet/" className="link">Emergency vets near me</Link>
      </p>
    </div>
  );
}
