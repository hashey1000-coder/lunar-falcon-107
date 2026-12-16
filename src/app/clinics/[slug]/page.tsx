import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import type { Metadata } from "next";
import { pageAlternates, SITE_URL } from "@/lib/site";
import { getAllClinics, getClinicBySlug, getClinicReadings, getHourly, getNearby, getCity, hasWait } from "@/lib/data/clinics";
import { STATE_BY_CODE } from "@/lib/states";
import { clinicMetric, isCountMetric, metricLong, METRICS } from "@/lib/metrics";
import { CATEGORY_LABEL } from "@/lib/categories";
import { formatUsTime, hostOf, telHref } from "@/lib/utils";
import { WaitValue, statusText, clinicWaitText } from "@/components/WaitValue";
import { WaitTrendChart } from "@/components/WaitTrendChart";
import { HourlyChart } from "@/components/HourlyChart";
import { ClinicHistory } from "@/components/ClinicHistory";
import { Breadcrumbs, EmergencyNote } from "@/components/Breadcrumbs";

export function generateStaticParams() {
  return getAllClinics().map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const c = getClinicBySlug(slug);
  if (!c) return { title: "Clinic not found" };
  const vet = c.category === "vet";
  const now = hasWait(c) ? ` Latest: ${clinicWaitText(c)}.` : "";
  return {
    title: `${c.name} wait time (${c.city}, ${c.state})`,
    description: `Live ${vet ? "emergency vet" : "urgent care"} wait estimate for ${c.name} in ${c.city}, ${c.state}, updated every 30 minutes, with hours, address, phone and online check-in.${now}`,
    alternates: pageAlternates(`/clinics/${slug}/`),
  };
}

const DAY_ORDER = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

export default async function ClinicPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const c = getClinicBySlug(slug);
  if (!c) notFound();
  const state = STATE_BY_CODE[c.state];
  const vet = c.category === "vet";
  const metric = clinicMetric(c);
  const isCount = isCountMetric(metric);
  const readings24 = getClinicReadings(c.id, 24);
  const readings7d = getClinicReadings(c.id, 168);
  const hourly = getHourly(c.id);
  const nearby = getNearby(c, 6);
  const city = vet ? null : getCity(c.state, c.city_slug);
  const weekly = c.weekly_hours ? (JSON.parse(c.weekly_hours) as Record<string, string>) : null;
  const live = hasWait(c);
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([c.name, c.address, c.city, c.state, c.zip].filter(Boolean).join(", "))}`;
  const isClockwise = c.source === "clockwise";
  const brand = c.brand_name ?? "the clinic";
  const SOURCE_TEXT: Record<string, { label: string; button: string; link: string; source: string }> = {
    clockwise: { label: "ClockwiseMD check-in listing", button: "Check in online", link: "Online check-in", source: METRICS.clockwise_range.source },
    citymd: { label: "CityMD location listing", button: "Visit CityMD's page", link: "Clinic page", source: "CityMD website" },
    epic: {
      label: `${c.brand_name ?? "health system"}'s MyChart On My Way listing`,
      button: "Open On My Way (MyChart)",
      link: "MyChart On My Way",
      source: `${c.brand_name ?? "Health system"} MyChart On My Way (Epic)`,
    },
    pmp: { label: "PM Pediatric Care location finder", button: "Visit PM Pediatric Care's page", link: "Clinic page", source: "PM Pediatric Care website" },
    exer: { label: "Exer Urgent Care locations page", button: "Visit Exer's page", link: "Clinic page", source: "Exer Urgent Care website" },
    osu: { label: "Ohio State Wexner Medical Center website", button: "Visit Ohio State's page", link: "Location page", source: "Ohio State Wexner Medical Center website" },
    nationwide: { label: "Nationwide Children's Hospital website", button: "Visit Nationwide Children's page", link: "Location page", source: "Nationwide Children's Hospital website" },
  };
  const st = SOURCE_TEXT[c.source] ?? { label: `${brand} listing`, button: "Visit the clinic's page", link: "Clinic page", source: METRICS[metric].source };
  const sourceLabel = st.label;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": vet ? "VeterinaryCare" : "MedicalClinic",
    name: c.name,
    url: `${SITE_URL}/clinics/${c.slug}/`,
    ...(c.phone ? { telephone: c.phone } : {}),
    address: {
      "@type": "PostalAddress",
      ...(c.address ? { streetAddress: c.address } : {}),
      addressLocality: c.city,
      addressRegion: c.state,
      ...(c.zip ? { postalCode: c.zip } : {}),
      addressCountry: "US",
    },
    geo: { "@type": "GeoCoordinates", latitude: c.lat, longitude: c.lng },
  };

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div>
        <Breadcrumbs
          items={
            vet
              ? [
                  { name: "Emergency vets", href: "/emergency-vet/" },
                  { name: state.name, href: `/emergency-vet/${state.slug}/` },
                  { name: c.name },
                ]
              : [
                  { name: "Urgent care", href: "/urgent-care/" },
                  { name: state.name, href: `/urgent-care/${state.slug}/` },
                  ...(city ? [{ name: city.name, href: `/urgent-care/${state.slug}/${city.slug}/` }] : []),
                  { name: c.name },
                ]
          }
        />
        <h1 className="mt-3 text-3xl md:text-4xl font-bold">{c.name}</h1>
        <p className="mt-1 text-ink/65">
          {CATEGORY_LABEL[c.category]} · {c.city}, {state.name}
          {c.brand_name && c.brand_slug && !c.name.toLowerCase().startsWith(c.brand_name.toLowerCase()) ? (
            <>
              {" "}· Part of{" "}
              <Link href={`/brands/${c.brand_slug}/`} className="link">
                {c.brand_name}
              </Link>
            </>
          ) : null}
        </p>
      </div>

      <section className="card p-6 md:p-8">
        <div className="grid gap-6 md:grid-cols-[1fr_auto] md:items-start">
          <div className="space-y-3">
            <p className="text-xs font-bold uppercase tracking-wider text-brand">{live ? (isCount ? "In line right now" : "Wait right now") : "Current status"}</p>
            <WaitValue c={c} size="lg" />
            {live && <p className="text-sm text-ink/70 max-w-2xl">{metricLong(metric)}</p>}
            {!live && (
              <p className="text-sm text-ink/70 max-w-2xl">
                {c.fresh && c.status === "closed"
                  ? "The clinic's own system or website shows it as closed right now."
                  : c.fresh
                    ? `${statusText(c)}: the clinic isn't publishing an estimate at the moment (it may be closed, at capacity, or have online check-in switched off).`
                    : "We don't have a recent reading for this clinic. Call the clinic or check its own website."}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-2 md:w-60">
            {c.checkin_url && (
              <a href={c.checkin_url} rel="noopener nofollow" className="rounded-full bg-brand px-5 py-3 text-center font-semibold text-white hover:bg-brand-dark">
                {st.button}
              </a>
            )}
            {c.phone && (
              <a href={telHref(c.phone)} className="rounded-full border border-line bg-white px-5 py-3 text-center font-semibold text-ink hover:border-brand">
                Call {c.phone}
              </a>
            )}
            <a href={mapsUrl} rel="noopener nofollow" className="rounded-full border border-line bg-white px-5 py-3 text-center font-semibold text-ink hover:border-brand">
              Directions
            </a>
          </div>
        </div>
        <dl className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm border-t border-line pt-5">
          {isClockwise && !isCount && (
            <div>
              <dt className="text-ink/55">Patients in line</dt>
              <dd className="font-semibold">{c.fresh && c.status === "open" && c.queue_length !== null ? c.queue_length : "—"}</dd>
            </div>
          )}
          <div>
            <dt className="text-ink/55">Today&apos;s hours</dt>
            <dd className="font-semibold">{c.fresh && c.hours_text ? c.hours_text : "—"}</dd>
          </div>
          <div>
            <dt className="text-ink/55">We checked</dt>
            <dd className="font-semibold">{formatUsTime(c.scraped_at, c.tz)}</dd>
          </div>
          <div>
            <dt className="text-ink/55">Source</dt>
            <dd className="font-semibold">{st.source}</dd>
          </div>
        </dl>
        <p className="mt-5 text-xs text-ink/55">
          {isCount
            ? "A head count published by the clinic, not a wait time: visits take different lengths of time, and patients with appointments or more serious symptoms may be seen first. The line can change quickly. "
            : "An estimate published by the clinic, not a promise. Clinics can see patients out of order (for example people with appointments or more serious symptoms), and the wait can change quickly. "}
          We update this page about every 30 minutes.
        </p>
      </section>

      {hourly.filter((h) => h.n >= 3).length >= 4 && (
        <HourlyBlock title={isCount ? "Typical number in line by time of day" : undefined}>
          <HourlyChart stats={hourly} clinicName={c.name} unit={isCount ? "people" : "minutes"} />
        </HourlyBlock>
      )}

      {!isCount && readings7d.filter((r) => r.status === "open" && r.wait_low !== null).length >= 3 && (
        <section className="card p-6">
          <h2 className="text-xl font-bold mb-3">Posted waits, last 7 days</h2>
          <WaitTrendChart readings={readings7d} clinicName={c.name} tz={c.tz} />
        </section>
      )}

      {readings24.length > 1 && (
        <section className="card p-6">
          <h2 className="text-xl font-bold mb-3">Readings in the last 24 hours</h2>
          <ClinicHistory readings={readings24} tz={c.tz} showQueue={isClockwise && !isCount} countMetric={isCount} />
        </section>
      )}

      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="card p-6">
          <h2 className="text-xl font-bold mb-3">Clinic details</h2>
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-ink/55">Address</dt>
              <dd>
                {[c.address, `${c.city}, ${c.state} ${c.zip ?? ""}`.trim()].filter(Boolean).join(", ")}{" "}
                <a href={mapsUrl} rel="noopener nofollow" className="link whitespace-nowrap">
                  Open in Google Maps
                </a>
              </dd>
            </div>
            {c.phone && (
              <div>
                <dt className="text-ink/55">Phone</dt>
                <dd>
                  <a href={telHref(c.phone)} className="link">
                    {c.phone}
                  </a>
                </dd>
              </div>
            )}
            {weekly && (
              <div>
                <dt className="text-ink/55">Hours (as published by {c.source === "citymd" ? "CityMD" : brand})</dt>
                <dd>
                  <table className="mt-1 text-sm">
                    <tbody>
                      {DAY_ORDER.map((d) => (
                        <tr key={d}>
                          <td className="pr-4 capitalize text-ink/65">{d}</td>
                          <td>{weekly[d] || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </dd>
              </div>
            )}
            {c.checkin_url && (
              <div>
                <dt className="text-ink/55">{st.link}</dt>
                <dd>
                  <a href={c.checkin_url} rel="noopener nofollow" className="link">
                    {hostOf(c.checkin_url)}
                  </a>
                </dd>
              </div>
            )}
            <p className="text-xs text-ink/55">
              Details as published in the clinic&apos;s {sourceLabel}. Call ahead to
              confirm hours and services.
            </p>
          </dl>
        </div>
        <div className="card p-6">
          <h2 className="text-xl font-bold mb-3">{vet ? "Other emergency vets nearby" : "Other urgent care nearby"}</h2>
          <ul className="space-y-3 text-sm">
            {nearby.map((n) => (
              <li key={n.id} className="flex justify-between gap-3">
                <span>
                  <Link href={`/clinics/${n.slug}/`} className="font-semibold text-brand hover:underline">
                    {n.name}
                  </Link>
                  <span className="block text-xs text-ink/55">
                    {n.city}, {n.state} · {n.distance_mi.toFixed(1)} mi
                  </span>
                </span>
                <span className="text-right whitespace-nowrap">
                  <WaitValue c={n} label={false} />
                  {hasWait(n) && clinicMetric(n) !== metric && <span className="block text-[11px] text-ink/50">{METRICS[clinicMetric(n)].short}</span>}
                </span>
              </li>
            ))}
          </ul>
          {city && city.count > 1 && (
            <p className="mt-4 text-sm">
              <Link href={`/urgent-care/${state.slug}/${city.slug}/`} className="link">
                All {city.count} urgent care clinics in {city.name}
              </Link>
            </p>
          )}
        </div>
      </section>

      <EmergencyNote vet={vet} />
      {!vet && (
        <p className="text-sm text-ink/65">
          Not sure where to go?{" "}
          <Link href="/guides/urgent-care-vs-emergency-room/" className="link">
            Urgent care or the ER
          </Link>{" "}
          ·{" "}
          <Link href="/guides/what-urgent-care-treats/" className="link">
            What urgent care treats
          </Link>
        </p>
      )}
    </div>
  );
}

function HourlyBlock({ children, title = "Typical wait by time of day" }: { children: ReactNode; title?: string }) {
  return (
    <section className="card p-6">
      <h2 className="text-xl font-bold mb-3">{title}</h2>
      {children}
    </section>
  );
}
