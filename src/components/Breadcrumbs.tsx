import Link from "next/link";
import { SITE_URL } from "@/lib/site";

export function Breadcrumbs({ items }: { items: { name: string; href?: string }[] }) {
  const all = [{ name: "Home", href: "/" }, ...items];
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: all.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      ...(it.href ? { item: `${SITE_URL}${it.href}` } : {}),
    })),
  };
  return (
    <nav aria-label="Breadcrumb" className="text-sm text-ink/55">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      {all.map((it, i) => (
        <span key={i}>
          {i > 0 && <span className="mx-1.5 text-ink/30">/</span>}
          {it.href && i < all.length - 1 ? (
            <Link href={it.href} className="hover:text-brand hover:underline">
              {it.name}
            </Link>
          ) : (
            <span>{it.name}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

export function EmergencyNote({ vet = false }: { vet?: boolean }) {
  return vet ? (
    <p className="rounded-2xl bg-rose-50 border border-rose-200 p-4 text-sm text-rose-900">
      If your pet is having trouble breathing, has collapsed, is having a seizure, may have eaten something poisonous or
      was hit by a car, <strong>call the nearest emergency vet and go now</strong>. For a human emergency, call{" "}
      <strong>911</strong>.
    </p>
  ) : (
    <p className="rounded-2xl bg-rose-50 border border-rose-200 p-4 text-sm text-rose-900">
      <strong>If this is an emergency, call 911.</strong> Chest pain, trouble breathing, stroke signs (face drooping, arm
      weakness, slurred speech), severe bleeding or a serious injury need an emergency room, not urgent care.
    </p>
  );
}
