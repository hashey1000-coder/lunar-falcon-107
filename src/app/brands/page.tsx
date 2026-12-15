import Link from "next/link";
import type { Metadata } from "next";
import { pageAlternates } from "@/lib/site";
import { getBrands, type BrandInfo } from "@/lib/data/clinics";
import { Breadcrumbs } from "@/components/Breadcrumbs";

export const metadata: Metadata = {
  title: "Urgent care and emergency vet brands with live wait times",
  description: "Clinic groups whose locations publish live wait estimates, with every location's current wait.",
  alternates: pageAlternates("/brands/"),
};

function List({ list }: { list: BrandInfo[] }) {
  return (
    <ul className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
      {list.map((b) => (
        <li key={b.slug}>
          <Link href={`/brands/${b.slug}/`} className="block rounded-xl bg-white border border-line px-4 py-2.5 hover:border-brand">
            <span className="font-semibold text-brand">{b.name}</span>
            <span className="block text-xs text-ink/55">
              {b.count} locations · {b.states.join(", ")}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function BrandsPage() {
  const brands = getBrands();
  const uc = brands.filter((b) => b.category === "urgent_care").sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const vet = brands.filter((b) => b.category === "vet").sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      <div>
        <Breadcrumbs items={[{ name: "Brands" }]} />
        <h1 className="mt-3 text-3xl md:text-4xl font-bold">Clinic brands</h1>
        <p className="mt-3 text-ink/70 max-w-3xl">
          Clinic groups with two or more locations on this site. Brand names come from how each group labels itself in its
          check-in system; we aren&apos;t affiliated with any of them.
        </p>
      </div>
      <section>
        <h2 className="text-2xl font-bold">Urgent care ({uc.length})</h2>
        <List list={uc} />
      </section>
      {vet.length > 0 && (
        <section>
          <h2 className="text-2xl font-bold">Emergency vets and animal hospitals ({vet.length})</h2>
          <List list={vet} />
        </section>
      )}
    </div>
  );
}
