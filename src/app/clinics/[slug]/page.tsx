import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { pageAlternates, SITE_URL } from "@/lib/site";
import { getAllClinics, getClinicBySlug, getClinicReadings, getHourly, getNearby, getCity, hasWait, clinicWaitText, toLiveRow, getBrandBySlug } from "@/lib/data/clinics";
import { STATE_BY_CODE } from "@/lib/states";
import { clinicMetric, isCountMetric, METRICS } from "@/lib/metrics";
import { CATEGORY_LABEL } from "@/lib/categories";
import { hostOf, telHref, formatUsTime, formatWaitTime, peopleInLine } from "@/lib/utils";
import { getDayOfWeek, compareWithArea, getWeekStats, MIN_DAYS, DAY_NAMES } from "@/lib/data/clinic-insights";
import { DayOfWeekChart } from "@/components/DayOfWeekChart";
import { FAQ } from "@/components/FAQ";
import type { FAQItem } from "@/lib/faq-data";
import { WaitValue } from "@/components/WaitValue";
import { ClinicLiveFacts, ClinicLiveStatus } from "@/components/ClinicLive";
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
  const liveC = toLiveRow(c);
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
    metrohealth: { label: "MetroHealth Express Care page", button: "Visit MetroHealth's page", link: "Location page", source: "MetroHealth website" },
  };
  const st = SOURCE_TEXT[c.source] ?? { label: `${brand} listing`, button: "Visit the clinic's page", link: "Clinic page", source: METRICS[metric].source };
  const sourceLabel = st.label;

  // ── Derived from our own readings ──────────────────────────────────────────
  const days = getDayOfWeek(c);
  const showDays = days.length >= MIN_DAYS;
  const usableHours = hourly.filter((h) => h.n >= 3);
  const showHours = usableHours.length >= 4;
  const quietHour = showHours ? [...usableHours].sort((a, b) => a.avg - b.avg)[0] : null;
  const busyHour = showHours ? [...usableHours].sort((a, b) => b.avg - a.avg)[0] : null;
  const area = compareWithArea(c);
  const week = getWeekStats().get(c.id) ?? null;
  const fig = (v: number) => (isCount ? peopleInLine(Math.round(v)).replace("No one in line", "nobody in line") : formatWaitTime(Math.round(v)));
  const hourName = (h: number) => (h === 0 ? "midnight" : h === 12 ? "noon" : h < 12 ? `${h} AM` : `${h - 12} PM`);
  const kind = vet ? "emergency animal hospital" : "urgent care clinic";
  const others = vet ? null : city ? city.count - 1 : null;
  const nearest = nearby[0] ?? null;
  const builtNow = hasWait(c);
  const checkedAt = c.scraped_at ? formatUsTime(c.scraped_at, c.tz) : null;
  const hoursAnswer = weekly
    ? `${c.name} publishes these hours: ${DAY_ORDER.map((d) => `${d[0].toUpperCase()}${d.slice(1)} ${weekly[d] || "not listed"}`).join("; ")}. Hours can change on holidays, so call ahead if you can.`
    : c.hours_text
      ? `When we last checked, ${c.name}'s listing gave today's hours as ${c.hours_text}. Hours can differ by day and on holidays, so call ahead${c.phone ? ` on ${c.phone}` : ""} if you can.`
      : `${c.name}'s ${sourceLabel} doesn't publish opening hours, so we can't show them. Call the clinic${c.phone ? ` on ${c.phone}` : ""} or check its own website before you go.`;
  const faq: FAQItem[] = [
    {
      question: `What is the ${isCount ? "line" : "wait"} at ${c.name} right now?`,
      answer: builtNow
        ? `When we last checked${checkedAt ? ` (${checkedAt})` : ""}, ${c.name} was posting ${clinicWaitText(c)}. This page updates about every 30 minutes, and the figure at the top is the latest one. ${isCount ? "It is a head count, not a time." : "It is the clinic's own estimate, not a promise."}`
        : c.fresh && c.status === "past_closing"
          ? `When we last checked${checkedAt ? ` (${checkedAt})` : ""}, the wait ${c.name} was posting would have ended after today's closing time, so we don't show it as a wait. The clinic may be very busy, or may have stopped taking patients for today: call before you go. The top of this page shows the latest reading, updated about every 30 minutes.`
        : `${c.name} wasn't posting a figure when we last checked${checkedAt ? ` (${checkedAt})` : ""}: it may have been closed, or not publishing at that moment. The top of this page shows the latest reading, updated about every 30 minutes.`,
    },
    { question: `What are ${c.name}'s hours?`, answer: hoursAnswer },
    ...(c.checkin_url
      ? [
          {
            question: `Can I check in online at ${c.name}?`,
            answer:
              c.source === "clockwise" || c.source === "epic"
                ? `Yes. ${c.name} takes online check-in through its ${c.source === "epic" ? "MyChart On My Way page" : "ClockwiseMD check-in page"} (the button at the top of this page). Checking in online tells the clinic you're coming; it doesn't guarantee a time, and patients with more serious symptoms may be seen first.`
                : `The button at the top of this page opens ${c.name}'s own page, where you can see its options for checking in or booking. Walk-ins are usually welcome at urgent care, but calling ahead is the safest way to check.`,
          },
        ]
      : []),
    ...(showHours && quietHour && busyHour
      ? [
          {
            question: `When is ${c.name} least busy?`,
            answer: `From the readings we've recorded, ${c.name}'s ${isCount ? "line is usually shortest" : "posted wait is usually shortest"} around ${hourName(quietHour.hour)} (about ${fig(quietHour.avg)}) and ${isCount ? "longest" : "longest"} around ${hourName(busyHour.hour)} (about ${fig(busyHour.avg)}), local time.${showDays ? ` By day of the week it has averaged ${isCount ? "busiest" : "longest"} on ${DAY_NAMES[[...days].sort((a, b) => b.avg - a.avg)[0].day]}s and ${isCount ? "quietest" : "shortest"} on ${DAY_NAMES[[...days].sort((a, b) => a.avg - b.avg)[0].day]}s.` : ""} These are averages: any given day can be different.`,
          },
        ]
      : []),
    {
      question: `What does the figure on this page mean?`,
      answer: `${METRICS[metric].long} It comes from the ${st.source}.`,
    },
    {
      question: vet ? `Is ${c.name} open for emergencies?` : `Is ${c.name} an emergency room?`,
      answer: vet
        ? `${c.name} is listed as an emergency or urgent-care animal hospital. If your pet is having trouble breathing, has collapsed, is bleeding heavily or may have eaten something poisonous, call the hospital on the way${c.phone ? ` (${c.phone})` : ""} so it can prepare.`
        : `No. ${c.name} is an urgent care clinic, for problems that need care today but aren't life-threatening. For chest pain, trouble breathing, stroke signs, severe bleeding or a serious injury, call 911 or go to an emergency room.`,
    },
    {
      question: `Where is ${c.name}?`,
      answer: `${c.name} is at ${[c.address, `${c.city}, ${c.state} ${c.zip ?? ""}`.trim()].filter(Boolean).join(", ")}.${nearest ? ` The nearest other ${vet ? "emergency vet" : "urgent care clinic"} we track is ${nearest.name}, about ${nearest.distance_mi.toFixed(1)} miles away.` : ""}`,
    },
  ];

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
    ...(c.brand_name && c.brand_name !== c.name ? { parentOrganization: { "@type": "Organization", name: c.brand_name } } : {}),
  };
  const faqLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faq.map((f) => ({ "@type": "Question", name: f.question, acceptedAnswer: { "@type": "Answer", text: f.answer } })),
  };

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqLd) }} />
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
          {c.brand_name && c.brand_slug && getBrandBySlug(c.brand_slug) && !c.name.toLowerCase().startsWith(c.brand_name.toLowerCase()) ? (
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
          <ClinicLiveStatus c={liveC} />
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
          <ClinicLiveFacts c={liveC} showQueue={isClockwise && !isCount} />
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

      <section className="card p-6">
        <h2 className="text-xl font-bold mb-3">About {c.name}</h2>
        <div className="space-y-3 text-ink/80 leading-relaxed">
          <p>
            {c.name} is {/^[aeiou]/i.test(kind) ? "an" : "a"} {kind} in {c.city}, {state.name}
            {c.brand_name && c.brand_name !== c.name ? <>, part of {c.brand_name}</> : null}. The figure on this page is{" "}
            {METRICS[metric].phrase.startsWith("the ") ? "" : "the "}
            {METRICS[metric].phrase}, read from the {st.source} about every 30 minutes
            {isCount ? ". It's a head count of patients waiting, not a time" : ""}.
          </p>
          <p>
            {weekly
              ? `It publishes opening hours for each day of the week (listed below). `
              : c.hours_text
                ? `When we last checked, its listing gave today's hours as ${c.hours_text}. `
                : `Its listing doesn't publish opening hours, so call ahead before you go. `}
            {others !== null && others > 0
              ? `We track ${others} other urgent care ${others === 1 ? "clinic" : "clinics"} in ${c.city}`
              : nearest
                ? `The nearest other ${vet ? "emergency vet" : "urgent care clinic"} we track is ${nearest.name}, ${nearest.distance_mi.toFixed(1)} miles away`
                : null}
            {others !== null && others > 0 && nearest ? `; the nearest is ${nearest.name}, ${nearest.distance_mi.toFixed(1)} miles away` : ""}
            {others !== null && others > 0 || nearest ? "." : ""}
          </p>
          {week && week.n >= 6 && (
            <p>
              Over the last 7 days, across {week.n} readings while it was posting, {c.name}&apos;s{" "}
              {isCount ? "line averaged about " : "posted wait averaged about "}
              {fig(week.avg)}
              {isCount ? "" : " (the middle of the posted range)"}, and the {isCount ? "count" : "posted figures"} ranged from {fig(week.min)} to{" "}
              {fig(week.max)}.
            </p>
          )}
        </div>
      </section>

      {(showHours || showDays) && (
        <section className="card p-6 space-y-8">
          <div>
            <h2 className="text-xl font-bold">When is {c.name} busiest?</h2>
            <p className="mt-1 text-sm text-ink/60">
              Averages from the readings we&apos;ve recorded, in the clinic&apos;s local time. Patterns are a guide only: if you need care now, go
              now.
            </p>
          </div>
          {showHours && (
            <div>
              <h3 className="font-semibold mb-2">{isCount ? "Typical number in line by time of day" : "Typical wait by time of day"}</h3>
              <HourlyChart stats={hourly} clinicName={c.name} unit={isCount ? "people" : "minutes"} />
            </div>
          )}
          {showDays && (
            <div>
              <h3 className="font-semibold mb-2">By day of the week</h3>
              <DayOfWeekChart stats={days} clinicName={c.name} unit={isCount ? "people" : "minutes"} />
            </div>
          )}
        </section>
      )}

      {area && (
        <section className="card p-6">
          <h2 className="text-xl font-bold mb-3">{c.name} compared with clinics nearby</h2>
          <p className="text-ink/80 leading-relaxed">
            Over the last 7 days, {c.name}&apos;s {isCount ? "line" : "posted wait"} averaged about {fig(area.avg)}. The {area.peers} other{" "}
            {vet ? "emergency vets" : "clinics"} within {area.miles} miles that publish the same kind of figure averaged about {fig(area.areaAvg)}{" "}
            (the middle of their averages). That makes {c.name}{" "}
            {area.verdict === "similar"
              ? "about typical for the area"
              : area.verdict === "shorter"
                ? isCount
                  ? "usually less busy than others nearby"
                  : "usually quicker than others nearby"
                : isCount
                  ? "usually busier than others nearby"
                  : "usually slower than others nearby"}
            . Clinics that publish a different kind of figure aren&apos;t included, because the figures don&apos;t measure the same thing.
            {area.verdict === "longer" ? " The nearby list below shows which are posting shorter figures right now." : ""}
          </p>
        </section>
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
          <p className="mt-4 text-sm space-x-3">
            {city && city.count > 1 && (
              <Link href={`/urgent-care/${state.slug}/${city.slug}/`} className="link">
                All {city.count} urgent care clinics in {city.name}
              </Link>
            )}
            <Link href={vet ? `/emergency-vet/${state.slug}/` : `/urgent-care/${state.slug}/`} className="link">
              All {vet ? "emergency vets" : "urgent care"} in {state.name}
            </Link>
            <Link href="/near-me/" className="link">
              Find by my location
            </Link>
          </p>
        </div>
      </section>

      <section>
        <h2 className="text-2xl font-bold mb-4">Common questions about {c.name}</h2>
        <FAQ items={faq} />
      </section>

      <section className="card p-6 text-sm text-ink/70 space-y-2">
        <h2 className="text-base font-bold text-ink">Where this information comes from</h2>
        <p>
          The {isCount ? "patient count" : "wait figure"} comes from the {st.source}
          {c.checkin_url ? (
            <>
              {" "}(
              <a href={c.checkin_url} rel="noopener nofollow" className="link">
                {hostOf(c.checkin_url)}
              </a>
              )
            </>
          ) : null}
          . The address, phone and hours are as published in the clinic&apos;s {sourceLabel}. The charts and averages are worked out from readings we
          recorded ourselves, about every 30 minutes; we keep 14 days of readings. Nothing is estimated or filled in.
        </p>
        <p>
          UrgentWaits is an independent site. It isn&apos;t run by, endorsed by or affiliated with {c.brand_name ?? c.name} or the companies whose
          systems publish these figures. See our{" "}
          <Link href="/methodology/" className="link">
            methodology
          </Link>
          ,{" "}
          <Link href="/data-sources/" className="link">
            data sources
          </Link>{" "}
          and{" "}
          <Link href="/medical-disclaimer/" className="link">
            medical disclaimer
          </Link>
          . Spotted something wrong?{" "}
          <Link href="/contact/" className="link">
            Tell us
          </Link>
          .
        </p>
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
          </Link>{" "}
          ·{" "}
          <Link href="/guides/how-urgent-care-wait-times-work/" className="link">
            How urgent care wait times work
          </Link>{" "}
          ·{" "}
          <Link href="/guides/urgent-care-costs-and-insurance/" className="link">
            Costs and insurance
          </Link>
        </p>
      )}
      {vet && (
        <p className="text-sm text-ink/65">
          Not sure whether to go now?{" "}
          <Link href="/guides/emergency-vet-or-wait/" className="link">
            Emergency vet or wait until morning
          </Link>
        </p>
      )}
    </div>
  );
}
