import Link from "next/link";
import type { Metadata } from "next";
import { pageAlternates, SITE_NAME, SITE_URL } from "@/lib/site";
import { byCategory, topPosting, longestPosting, longestKey, toLiveRow, getCities, getLatestScrapeTime, hasWait, statesWithClinics, getClinicsByState, getBrands } from "@/lib/data/clinics";
import { getNationalPattern } from "@/lib/data/clinic-insights";
import { HourlyChart } from "@/components/HourlyChart";
import { BusyHeatmap } from "@/components/BusyHeatmap";
import { STATE_BY_CODE } from "@/lib/states";
import { SearchBar } from "@/components/SearchBar";
import { LiveCheckedTime, LivePostingCount, LivePostingSentence, LiveSection, QuietNote } from "@/components/LiveSummary";
import { ClinicTable } from "@/components/ClinicTable";
import { FAQ } from "@/components/FAQ";
import { FAQ_ITEMS } from "@/lib/faq-data";

const HOME_FAQ = FAQ_ITEMS.slice(0, 6);
import { clinicMetric, type MetricType } from "@/lib/metrics";

export const metadata: Metadata = { alternates: pageAlternates("/") };

const SITE_JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "WebSite", "@id": `${SITE_URL}/#website`, url: `${SITE_URL}/`, name: SITE_NAME, inLanguage: "en-US" },
    { "@type": "Organization", "@id": `${SITE_URL}/#org`, name: SITE_NAME, url: `${SITE_URL}/`, logo: `${SITE_URL}/apple-icon.png` },
  ],
};

export default function HomePage() {
  const uc = byCategory("urgent_care");
  const vets = byCategory("vet");
  const posting = uc.filter(hasWait);
  const updated = getLatestScrapeTime();
  // One list per metric: different measures are never ranked together.
  // Each list renders the build's top clinics, then is replaced in the browser
  // by the same list from /live/top.json, rewritten every scrape (pages are
  // rebuilt only a few times a day). A section shows when any clinic uses
  // that kind of figure, even if none was posting at build time.
  const has = (m: MetricType) => uc.some((c) => clinicMetric(c) === m);
  const best = (m: MetricType) => (has(m) ? topPosting(uc, m) : []);
  const shortestCw = best("clockwise_range");
  const shortestCityMd = best("citymd_walkin");
  const shortestEpic = best("epic_omw");
  const shortestPmp = best("pmp_walkin");
  const shortestSite = best("website_posted");
  const fewestInLine = best("patients_in_line");
  const states = statesWithClinics().map((s) => ({ s, n: getClinicsByState(s.code).length, p: getClinicsByState(s.code).filter(hasWait).length }));
  const topCities = [...getCities()].sort((a, b) => b.count - a.count).slice(0, 18);
  const longestCw = has("clockwise_range") ? longestPosting(uc, "clockwise_range", 6) : [];
  const brands = getBrands().filter((b) => b.category === "urgent_care");
  const bigBrands = [...brands]
    .sort((a, b) => b.count - a.count)
    .slice(0, 12)
    .map((b) => ({ b }));
  const pattern = getNationalPattern();
  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: HOME_FAQ.map((f) => ({ "@type": "Question", name: f.question, acceptedAnswer: { "@type": "Answer", text: f.answer } })),
  };

  return (
    <div className="space-y-16 pb-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(SITE_JSON_LD) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }} />
      <section className="relative overflow-hidden border-b border-line bg-gradient-to-br from-brand-soft via-paper to-accent-soft/60">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-14 md:py-20 grid gap-10 lg:grid-cols-[1.3fr_1fr] items-center">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full bg-white/80 border border-line px-3 py-1 text-xs font-semibold text-brand">
              <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" /> Updated every 30 minutes
            </p>
            <h1 className="mt-4 text-4xl md:text-6xl font-extrabold leading-[1.05]">
              How long is the wait at urgent care <span className="text-brand">right now?</span>
            </h1>
            <p className="mt-5 text-lg text-ink/70 max-w-2xl">
              Live wait estimates from <strong className="text-ink">{uc.length.toLocaleString("en-US")}</strong> urgent care clinics
              that publish them through their own check-in systems or websites. <LivePostingSentence built={posting.length} />
            </p>
            <ul className="mt-5 flex flex-wrap gap-2 text-sm">
              <li className="inline-flex items-center gap-1.5 rounded-full bg-white/80 border border-line px-3 py-1 text-ink/75">
                <svg className="h-4 w-4 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                  <path d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                </svg>
                Straight from each clinic&apos;s own check-in system or website
              </li>
              <li className="inline-flex items-center gap-1.5 rounded-full bg-white/80 border border-line px-3 py-1 text-ink/75">
                <svg className="h-4 w-4 text-brand" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                  <path d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                </svg>
                Every figure labeled with what it measures
              </li>
            </ul>
            <div className="mt-6 max-w-xl">
              <SearchBar />
            </div>
            <p className="mt-4 text-sm text-ink/60">
              Last checked <LiveCheckedTime built={updated} tz="America/New_York" /> ·{" "}
              <Link href="/near-me/" className="link">
                Urgent care near me
              </Link>{" "}
              ·{" "}
              <a href="#approach" className="link">
                Where the numbers come from
              </a>
            </p>
          </div>
          <div className="card p-6 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-wider text-rose-700">Emergency?</p>
            <p className="mt-2 font-display text-2xl font-bold">If this is an emergency, call 911.</p>
            <p className="mt-2 text-sm text-ink/70">
              Chest pain, trouble breathing, signs of a stroke, severe bleeding, a seizure, or a serious injury need an
              emergency room or an ambulance. Urgent care is for problems that need care today but aren&apos;t life-threatening.
            </p>
            <Link href="/guides/urgent-care-vs-emergency-room/" className="mt-3 inline-block text-sm font-semibold link">
              Urgent care or ER? How to decide
            </Link>
          </div>
        </div>
      </section>

      <section aria-label="At a glance" className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 -mt-6">
        <dl className="grid grid-cols-2 md:grid-cols-5 gap-3 [&>div:last-child]:col-span-2 md:[&>div:last-child]:col-span-1">
          {[
            { k: "Clinics tracked", v: uc.length.toLocaleString("en-US"), note: "urgent care clinics" },
            { k: "Posting now", v: <LivePostingCount built={posting.length} />, note: "with a current figure" },
            { k: "States & DC", v: states.length, note: "with listed clinics" },
            { k: "Chains & systems", v: brands.length, note: "with 2+ locations" },
            { k: "Emergency vets", v: vets.length, note: "animal hospitals" },
          ].map((x) => (
            <div key={x.k} className="card px-4 py-4">
              <dt className="text-xs font-semibold uppercase tracking-wide text-ink/50">{x.k}</dt>
              <dd className="mt-1 font-display text-2xl font-bold text-ink">{x.v}</dd>
              <dd className="text-xs text-ink/50">{x.note}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 className="text-3xl font-bold">Shortest posted waits right now</h2>
        <p className="mt-1 text-ink/65 max-w-3xl">
          Clinics with the lowest estimated wait to be seen across the country, as published by their ClockwiseMD check-in
          system. A short wait far away won&apos;t help you: <Link href="/near-me/" className="link">check what&apos;s near you</Link>.
        </p>
        <div className="mt-6">
          <ClinicTable clinics={shortestCw} liveTop="clockwise_range" showState postingOnly limit={12} empty={<QuietNote />} />
        </div>
      </section>

      {has("clockwise_range") && (
        <LiveSection metric={longestKey("clockwise_range")} built={longestCw.map(toLiveRow)}>
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <h2 className="text-2xl font-bold">Longest posted waits right now</h2>
          <p className="mt-1 text-ink/65 max-w-3xl">
            The clinics posting the longest estimated waits at the moment, from the same ClockwiseMD estimates as the list
            above. If one of these is your nearest clinic, it may be worth looking at others nearby or checking in online
            to hold your place.
          </p>
          <div className="mt-6">
            <ClinicTable clinics={longestCw} liveTop={longestKey("clockwise_range")} sort={false} showState postingOnly limit={6} empty={<p className="text-ink/60">None posting right now.</p>} />
          </div>
        </section>
        </LiveSection>
      )}

      {has("citymd_walkin") && (
        <LiveSection metric="citymd_walkin" built={shortestCityMd.map(toLiveRow)}>
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <h2 className="text-2xl font-bold">CityMD (New York and New Jersey): shortest posted walk-in waits</h2>
          <p className="mt-1 text-ink/65 max-w-3xl">
            CityMD publishes its own single walk-in figure, which isn&apos;t the same measure as the estimates above, so we list
            it separately. <Link href="/brands/citymd/" className="link">All CityMD locations</Link>
          </p>
          <div className="mt-6">
            <ClinicTable clinics={shortestCityMd} liveTop="citymd_walkin" showState postingOnly limit={6} empty={<p className="text-ink/60">None posting right now.</p>} />
          </div>
        </section>
        </LiveSection>
      )}

      {has("epic_omw") && (
        <LiveSection metric="epic_omw" built={shortestEpic.map(toLiveRow)}>
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <h2 className="text-2xl font-bold">Health system urgent cares: shortest waits in MyChart On My Way</h2>
          <p className="mt-1 text-ink/65 max-w-3xl">
            Many hospital systems show their urgent care waits on Epic&apos;s MyChart &ldquo;On My Way&rdquo; page. Each system
            words its figure its own way (&ldquo;20 minutes or less&rdquo;, &ldquo;55min - 1h 25min&rdquo;), so we show it as
            published and list it separately from the estimates above.{" "}
            <Link href="/data-sources/" className="link">Which health systems</Link>
          </p>
          <div className="mt-6">
            <ClinicTable clinics={shortestEpic} liveTop="epic_omw" showState postingOnly limit={8} empty={<p className="text-ink/60">None posting right now.</p>} />
          </div>
        </section>
        </LiveSection>
      )}

      {has("pmp_walkin") && (
        <LiveSection metric="pmp_walkin" built={shortestPmp.map(toLiveRow)}>
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <h2 className="text-2xl font-bold">PM Pediatric Care: shortest estimated walk-in waits</h2>
          <p className="mt-1 text-ink/65 max-w-3xl">
            PM Pediatric Care, a pediatric urgent care chain, shows its own estimated walk-in wait on its website (rounded up to
            5 minutes, with &ldquo;No Wait&rdquo; and &ldquo;45 Min+&rdquo;). It&apos;s listed separately from the estimates
            above. <Link href="/brands/pm-pediatric-care/" className="link">All PM Pediatric Care locations</Link>
          </p>
          <div className="mt-6">
            <ClinicTable clinics={shortestPmp} liveTop="pmp_walkin" showState postingOnly limit={6} empty={<p className="text-ink/60">None posting right now.</p>} />
          </div>
        </section>
        </LiveSection>
      )}

      {has("website_posted") && (
        <LiveSection metric="website_posted" built={shortestSite.map(toLiveRow)}>
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <h2 className="text-2xl font-bold">Health system websites: shortest posted waits</h2>
          <p className="mt-1 text-ink/65 max-w-3xl">
            Some health systems post their urgent care waits on their own website rather than in a check-in system (in
            Columbus, Ohio State Wexner Medical Center and Nationwide Children&apos;s Hospital; in Cleveland, MetroHealth).
            We show each figure as
            posted and list it separately. <Link href="/data-sources/" className="link">Which health systems</Link>
          </p>
          <div className="mt-6">
            <ClinicTable clinics={shortestSite} liveTop="website_posted" showState postingOnly limit={6} empty={<p className="text-ink/60">None posting right now.</p>} />
          </div>
        </section>
        </LiveSection>
      )}

      {has("patients_in_line") && (
        <LiveSection metric="patients_in_line" built={fewestInLine.map(toLiveRow)}>
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <h2 className="text-2xl font-bold">Fewest patients in line right now</h2>
          <p className="mt-1 text-ink/65 max-w-3xl">
            Some clinics publish how many patients are waiting instead of a time (Exer Urgent Care in California, several health
            systems in MyChart, and ClockwiseMD chains such as MD Now, CareFirst, CareNow and Total Access). A head count isn&apos;t a wait time, so these clinics are ranked only against each
            other, by fewest in line. <Link href="/methodology/" className="link">What a patient count tells you</Link>
          </p>
          <div className="mt-6">
            <ClinicTable clinics={fewestInLine} liveTop="patients_in_line" showState postingOnly limit={8} empty={<p className="text-ink/60">None posting right now.</p>} />
          </div>
        </section>
        </LiveSection>
      )}

      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <p className="text-xs font-bold uppercase tracking-wider text-brand">How it works</p>
        <h2 className="mt-1 text-3xl font-bold">Find the shortest wait near you</h2>
        <ol className="mt-6 grid gap-4 md:grid-cols-3">
          {[
            {
              t: "Search your city or use your location",
              d: "Type a city or clinic name, or use your location on the near-me page. Your location stays in your browser; we don't store it.",
            },
            {
              t: "Compare clinics nearby",
              d: "Each clinic shows its latest posted wait and exactly what that figure means: a range, a single estimate or the number of patients in line.",
            },
            {
              t: "Check the clinic's page, then check in",
              d: "See its address, phone, hours where published and recent waits, then check in online on the clinic's own system, where it offers that, to hold your place.",
            },
          ].map((x, i) => (
            <li key={x.t} className="card p-5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-brand text-sm font-bold text-white">{i + 1}</span>
              <h3 className="mt-3 font-semibold text-lg">{x.t}</h3>
              <p className="mt-1 text-sm text-ink/65">{x.d}</p>
            </li>
          ))}
        </ol>
        <Link href="/near-me/" className="mt-5 inline-block rounded-full bg-ink px-6 py-3 font-semibold text-white hover:bg-brand-dark">
          Find urgent care near me
        </Link>
      </section>

      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-3xl font-bold">Biggest chains and health systems we track</h2>
            <p className="mt-1 text-ink/65 max-w-3xl">Every location of each, with its current posted wait.</p>
          </div>
          <Link href="/brands/" className="link text-sm font-semibold">
            All {brands.length} chains and systems
          </Link>
        </div>
        <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {bigBrands.map(({ b }) => (
            <Link key={b.id} href={`/brands/${b.slug}/`} className="card px-4 py-3 hover:border-brand">
              <span className="block font-semibold">{b.name}</span>
              <span className="block text-xs text-ink/55">
                {b.count} locations · {b.states.length === 1 ? b.states[0] : `${b.states.length} states`}
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 className="text-3xl font-bold">Browse by state</h2>
        <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {states.map(({ s, n, p }) => (
            <Link key={s.code} href={`/urgent-care/${s.slug}/`} className="card px-4 py-3 hover:border-brand">
              <span className="block font-semibold">{s.name}</span>
              <span className="block text-xs text-ink/55">
                {n} clinics · {p} posting now
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 className="text-3xl font-bold">Cities with the most clinics</h2>
        <ul className="mt-6 flex flex-wrap gap-2">
          {topCities.map((c) => (
            <li key={`${c.state}-${c.slug}`}>
              <Link
                href={`/urgent-care/${STATE_BY_CODE[c.state].slug}/${c.slug}/`}
                className="inline-block rounded-full border border-line bg-white px-4 py-1.5 text-sm hover:border-brand"
              >
                {c.name}, {c.state} <span className="text-ink/50">({c.count})</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {vets.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="card p-6 md:p-8 bg-accent-soft/50 flex flex-col md:flex-row md:items-center gap-4 justify-between">
            <div>
              <h2 className="text-2xl font-bold">Emergency vet wait times</h2>
              <p className="mt-1 text-ink/70">
                {vets.length} animal hospitals publish live waits too. See which are posting short waits right now.
              </p>
            </div>
            <Link href="/emergency-vet/" className="rounded-full bg-ink px-6 py-3 text-center font-semibold text-white hover:bg-brand-dark">
              Emergency vets
            </Link>
          </div>
        </section>
      )}

      {pattern.byHour.length >= 6 && (
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-bold uppercase tracking-wider text-brand">Timing matters</p>
          <h2 className="mt-1 text-3xl font-bold">When are urgent care waits shortest?</h2>
          <p className="mt-1 text-ink/65 max-w-3xl">
            Average posted wait across every ClockwiseMD clinic we track, by the clinic&apos;s local time, from{" "}
            {pattern.readings.toLocaleString("en-US")} readings at {pattern.clinics.toLocaleString("en-US")} clinics over the last{" "}
            {pattern.days} days. Every clinic is different: its own page shows its own pattern.
          </p>
          <div className="mt-6 card p-5">
            {pattern.grid && pattern.grid.length >= 20 ? <BusyHeatmap cells={pattern.grid} /> : <HourlyChart stats={pattern.byHour} minN={1} clinicName="urgent care clinics nationwide" />}
          </div>
          <p className="mt-3 text-sm">
            <Link href="/guides/how-urgent-care-wait-times-work/" className="link">
              How urgent care wait times work
            </Link>
          </p>
        </section>
      )}

      <section id="approach" className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 scroll-mt-28">
        <p className="text-xs font-bold uppercase tracking-wider text-brand">Our approach</p>
        <h2 className="mt-1 text-3xl font-bold">Where the numbers come from</h2>
        <p className="mt-1 text-ink/65 max-w-3xl">Every figure is the clinic&apos;s own, timestamped and labeled so you can judge it yourself.</p>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          <div className="card p-5">
            <h3 className="font-semibold text-lg">Straight from the clinic</h3>
            <p className="mt-1 text-sm text-ink/65">
              We read the waits clinics already publish for their patients: ClockwiseMD check-in pages, health systems&apos;
              MyChart On My Way pages, and the wait boards on chain and hospital websites. We never estimate or fill in a
              figure a clinic didn&apos;t post.
            </p>
          </div>
          <div className="card p-5">
            <h3 className="font-semibold text-lg">Labeled and timestamped</h3>
            <p className="mt-1 text-sm text-ink/65">
              A range, a single estimate and a head count aren&apos;t the same thing, so each kind is labeled and ranked only
              against its own kind. Every reading shows when we took it, and anything over two hours old isn&apos;t shown as
              current.
            </p>
          </div>
          <div className="card p-5">
            <h3 className="font-semibold text-lg">Independent</h3>
            <p className="mt-1 text-sm text-ink/65">
              {SITE_NAME} isn&apos;t affiliated with any clinic, health system or software company, and nobody pays to be
              listed or ranked. Clinics are listed because they publish a wait, not because of who they are.
            </p>
          </div>
        </div>
        <p className="mt-4 rounded-xl border border-line bg-white px-4 py-3 text-sm text-ink/70">
          <strong className="text-ink">Check it yourself:</strong> every clinic page links to the clinic&apos;s own check-in page or
          website, where the figure comes from. See the <Link href="/methodology/" className="link">methodology</Link> and{" "}
          <Link href="/data-sources/" className="link">data sources</Link>.
        </p>
      </section>

      <section className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
        <h2 className="text-3xl font-bold mb-4">Common questions</h2>
        <FAQ items={HOME_FAQ} />
        <p className="mt-4 text-sm">
          <Link href="/faq/" className="link">
            More questions
          </Link>
        </p>
      </section>
    </div>
  );
}
