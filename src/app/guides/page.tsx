import Link from "next/link";
import type { Metadata } from "next";
import { pageAlternates } from "@/lib/site";
import { GUIDES } from "@/lib/guides";
import { EmergencyNote } from "@/components/Breadcrumbs";

export const metadata: Metadata = {
  title: "Guides to urgent care",
  description: "Plain-English guides: urgent care or the ER, when to call 911, what urgent care treats, costs and insurance, and how wait estimates work.",
  alternates: pageAlternates("/guides/"),
};

export default function GuidesPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-10">
      <h1 className="text-4xl font-bold">Guides</h1>
      <p className="mt-2 text-ink/70 max-w-2xl">
        General information about using urgent care in the US. These guides are not medical advice and haven&apos;t been
        reviewed by a clinician.
      </p>
      <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-4">
        {GUIDES.map((g) => (
          <Link key={g.slug} href={`/guides/${g.slug}/`} className="card p-6 hover:border-brand">
            <p className="text-xs font-bold uppercase tracking-wider text-brand">{g.category}</p>
            <h2 className="mt-1 text-xl font-bold">{g.title}</h2>
            <p className="mt-2 text-sm text-ink/70">{g.description}</p>
            <p className="mt-3 text-xs text-ink/50">{g.readTime}</p>
          </Link>
        ))}
      </div>
      <div className="mt-10">
        <EmergencyNote />
      </div>
    </div>
  );
}
