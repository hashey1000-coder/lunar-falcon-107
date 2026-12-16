import Link from "next/link";
import type { Metadata } from "next";
import { pageAlternates } from "@/lib/site";
import { STATES } from "@/lib/states";
import { getCitiesByState, getClinicsByState, hasWait } from "@/lib/data/clinics";
import { Breadcrumbs, EmergencyNote } from "@/components/Breadcrumbs";

export const metadata: Metadata = {
  title: "Urgent care wait times by state",
  description: "Browse live urgent care wait estimates by state and city across the US, updated every 30 minutes.",
  alternates: pageAlternates("/urgent-care/"),
};

export default function UrgentCareIndex() {
  const rows = STATES.map((s) => {
    const clinics = getClinicsByState(s.code);
    return { s, n: clinics.length, posting: clinics.filter(hasWait).length, cities: getCitiesByState(s.code) };
  });
  const covered = rows.filter((r) => r.n > 0).sort((a, b) => b.n - a.n);
  const none = rows.filter((r) => r.n === 0);
  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      <div>
        <Breadcrumbs items={[{ name: "Urgent care" }]} />
        <h1 className="mt-3 text-3xl md:text-4xl font-bold">Urgent care wait times by state</h1>
        <p className="mt-3 text-ink/70 max-w-3xl">
          We list urgent care clinics that publish a live wait estimate (or how many patients are in line) through their
          online check-in system or their own website. Coverage depends on which clinics publish one, so some states have
          many clinics and others none yet.
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {covered.map(({ s, n, posting, cities }) => (
          <div key={s.code} className="card p-5">
            <Link href={`/urgent-care/${s.slug}/`} className="font-display text-xl font-bold text-brand hover:underline">
              {s.name}
            </Link>
            <p className="text-sm text-ink/60">
              {n} clinic{n === 1 ? "" : "s"} · {posting} posting now
            </p>
            <p className="mt-2 text-sm text-ink/70">
              {cities
                .slice()
                .sort((a, b) => b.count - a.count)
                .slice(0, 6)
                .map((c, i) => (
                  <span key={c.slug}>
                    {i > 0 && ", "}
                    <Link href={`/urgent-care/${s.slug}/${c.slug}/`} className="hover:text-brand hover:underline">
                      {c.name}
                    </Link>
                  </span>
                ))}
              {cities.length > 6 && <span className="text-ink/50"> + {cities.length - 6} more</span>}
            </p>
          </div>
        ))}
      </div>
      {none.length > 0 && (
        <p className="text-sm text-ink/60">
          No clinics with a published live wait yet in: {none.map((r) => r.s.name).join(", ")}.
        </p>
      )}
      <EmergencyNote />
    </div>
  );
}
