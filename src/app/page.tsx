import Link from "next/link";
import type { Metadata } from "next";
import { pageAlternates, SITE_NAME, SITE_URL } from "@/lib/site";
import { byCategory, topPosting, toLiveRow, getCities, getLatestScrapeTime, hasWait, statesWithClinics, getClinicsByState } from "@/lib/data/clinics";
import { STATE_BY_CODE } from "@/lib/states";
import { SearchBar } from "@/components/SearchBar";
import { LiveCheckedTime, LivePostingSentence, LiveSection, QuietNote } from "@/components/LiveSummary";
import { ClinicTable } from "@/components/ClinicTable";
import { FAQ } from "@/components/FAQ";
import { FAQ_ITEMS } from "@/lib/faq-data";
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

  return (
    <div className="space-y-16 pb-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(SITE_JSON_LD) }} />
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
            <div className="mt-7 max-w-xl">
              <SearchBar />
            </div>
            <p className="mt-4 text-sm text-ink/60">
              Last checked <LiveCheckedTime built={updated} tz="America/New_York" /> ·{" "}
              <Link href="/near-me/" className="link">
                Urgent care near me
              </Link>{" "}
              ·{" "}
              <Link href="/methodology/" className="link">
                Where the numbers come from
              </Link>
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
            systems in MyChart, and ClockwiseMD clinics such as Total Access and GoHealth). A head count isn&apos;t a wait time, so these clinics are ranked only against each
            other, by fewest in line. <Link href="/methodology/" className="link">What a patient count tells you</Link>
          </p>
          <div className="mt-6">
            <ClinicTable clinics={fewestInLine} liveTop="patients_in_line" showState postingOnly limit={8} empty={<p className="text-ink/60">None posting right now.</p>} />
          </div>
        </section>
        </LiveSection>
      )}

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

      <section className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
        <h2 className="text-3xl font-bold mb-4">Common questions</h2>
        <FAQ items={FAQ_ITEMS.slice(0, 5)} />
        <p className="mt-4 text-sm">
          <Link href="/faq/" className="link">
            More questions
          </Link>
        </p>
      </section>
    </div>
  );
}
