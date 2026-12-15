import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import type { Metadata } from "next";
import { pageAlternates, SITE_URL } from "@/lib/site";
import { getAllClinics, getClinicBySlug, getClinicReadings, getHourly, getNearby, getCity, hasWait } from "@/lib/data/clinics";
import { STATE_BY_CODE } from "@/lib/states";
import { metricForSource, metricLong, METRICS, type MetricType } from "@/lib/metrics";
import { CATEGORY_LABEL } from "@/lib/categories";
import { formatUsTime, hostOf, waitText, telHref } from "@/lib/utils";
import { WaitValue, statusText } from "@/components/WaitValue";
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
  const now = hasWait(c) ? ` Latest: ${waitText(c.metric, c.wait_low, c.wait_high, c.wait_text)}.` : "";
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
  const metric = (c.metric ?? metricForSource(c.source)) as MetricType;
  const readings24 = getClinicReadings(c.id, 24);
  const readings7d = getClinicReadings(c.id, 168);
  const hourly = getHourly(c.id);
  const nearby = getNearby(c, 6);
  const city = vet ? null : getCity(c.state, c.city_slug);
  const weekly = c.weekly_hours ? (JSON.parse(c.weekly_hours) as Record<string, string>) : null;
  const live = hasWait(c);
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([c.name, c.address, c.city, c.state, c.zip].filter(Boolean).join(", "))}`;
  const isClockwise = c.source === "clockwise";
  const isEpic = c.source === "epic";
  const sourceLabel = isClockwise
    ? "ClockwiseMD check-in listing"
    : isEpic
      ? `${c.brand_name ?? "health system"}'s MyChart On My Way listing`
      : "CityMD location listing";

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
            <p className="text-xs font-bold uppercase tracking-wider text-brand">{live ? "Wait right now" : "Current status"}</p>
            <WaitValue c={c} size="lg" />
            {live && <p className="text-sm text-ink/70 max-w-2xl">{metricLong(metric)}</p>}
            {!live && (
              <p className="text-sm text-ink/70 max-w-2xl">
                {c.fresh && c.status === "closed"
                  ? "The clinic's check-in system shows it as closed right now."
                  : c.fresh
                    ? `${statusText(c)}: the clinic isn't publishing an estimate at the moment (it may be closed, at capacity, or have online check-in switched off).`
                    : "We don't have a recent reading for this clinic. Call the clinic or check its own website."}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-2 md:w-60">
            {c.checkin_url && (
              <a href={c.checkin_url} rel="noopener nofollow" className="rounded-full bg-brand px-5 py-3 text-center font-semibold text-white hover:bg-brand-dark">
                {isClockwise ? "Check in online" : isEpic ? "Open On My Way (MyChart)" : "Visit CityMD's page"}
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
          {isClockwise && (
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
            <dd className="font-semibold">{isEpic && c.brand_name ? `${c.brand_name} MyChart On My Way (Epic)` : METRICS[metric].source}</dd>
          </div>
        </dl>
        <p className="mt-5 text-xs text-ink/55">
          An estimate published by the clinic, not a promise. Clinics can see patients out of order (for example people with
          appointments or more serious symptoms), and the wait can change quickly. We update this page about every 30 minutes.
        </p>
      </section>

      {hourly.filter((h) => h.n >= 3).length >= 4 && (
        <HourlyBlock>
          <HourlyChart stats={hourly} clinicName={c.name} />
        </HourlyBlock>
      )}

      {readings7d.filter((r) => r.status === "open").length >= 3 && (
        <section className="card p-6">
          <h2 className="text-xl font-bold mb-3">Posted waits, last 7 days</h2>
          <WaitTrendChart readings={readings7d} clinicName={c.name} tz={c.tz} />
        </section>
      )}

      {readings24.length > 1 && (
        <section className="card p-6">
          <h2 className="text-xl font-bold mb-3">Readings in the last 24 hours</h2>
          <ClinicHistory readings={readings24} tz={c.tz} showQueue={isClockwise} />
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
                <dt className="text-ink/55">Hours (as published by CityMD)</dt>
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
                <dt className="text-ink/55">{isClockwise ? "Online check-in" : isEpic ? "MyChart On My Way" : "Clinic page"}</dt>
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
                  {hasWait(n) && n.metric !== c.metric && <span className="block text-[11px] text-ink/50">{METRICS[n.metric as MetricType].short}</span>}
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

function HourlyBlock({ children }: { children: ReactNode }) {
  return (
    <section className="card p-6">
      <h2 className="text-xl font-bold mb-3">Typical wait by time of day</h2>
      {children}
    </section>
  );
}
