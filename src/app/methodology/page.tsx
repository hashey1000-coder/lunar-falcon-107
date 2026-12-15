import type { Metadata } from "next";
import Link from "next/link";
import { Prose } from "@/components/Prose";
import { METRICS } from "@/lib/metrics";
import { pageAlternates } from "@/lib/site";
import { PLAUSIBLE_MAX_MINUTES } from "@/lib/scrape/record";

export const metadata: Metadata = {
  title: "Methodology",
  description: "How we find urgent care clinics that publish live waits, collect their estimates, and label them.",
  alternates: pageAlternates("/methodology/"),
};

export default function MethodologyPage() {
  return (
    <Prose title="Methodology" intro="How the clinics on this site are chosen, and how their wait estimates are collected, checked and labeled.">
      <h2>Which clinics we list</h2>
      <p>
        We list clinics that publish a live wait estimate we can read. Most use ClockwiseMD, an online check-in system made by
        Experity. Clinics that use it can publish a public page per clinic group showing each location&apos;s estimated wait.
        We went through those public group pages and kept clinics that:
      </p>
      <ul>
        <li>are in one of the 50 states or the District of Columbia and have map coordinates;</li>
        <li>had wait display switched on and were posting a numeric estimate when we built the directory;</li>
        <li>are not marked as deactivated, demo, training or test locations, and are not duplicates of another listing.</li>
      </ul>
      <p>
        We classify each location from its name and group name. We publish urgent care clinics and, in a separate section,
        emergency and urgent-care animal hospitals. Walk-in labs, imaging centers, occupational health clinics and testing
        sites that also use the system are left out. We also list CityMD&apos;s urgent care locations in New York and New
        Jersey, which publish their own walk-in wait.
      </p>
      <p>
        We also list health-system urgent care and walk-in clinics whose hospital system shows waits on its public Epic
        MyChart &ldquo;On My Way&rdquo; page. We checked the On My Way pages of a long list of US health systems and kept
        those offering an urgent care or walk-in reason for visit. Within those, we keep clinics with a US address and map
        coordinates whose wait MyChart was actually displaying when we built the directory, and we leave out emergency
        departments, labs, imaging and virtual visits. A clinic that also appears in another source is listed once. The
        systems are credited on the <Link href="/data-sources/">data sources</Link> page.
      </p>
      <h2>How estimates are collected</h2>
      <p>
        About every 30 minutes a script requests each clinic group&apos;s public page in turn, no faster than one request per
        second, plus CityMD&apos;s two public location and wait-time files, plus each health system&apos;s On My Way page
        (one page load and one request per urgent care reason for visit, one at a time, no faster than one request per
        second). For each clinic it records the published wait,
        the number of patients in line where available, today&apos;s hours as published, and whether the clinic is open,
        closed or not posting a wait. Pages on this site are then rebuilt.
      </p>
      <h2>What each figure means</h2>
      <ul>
        {Object.entries(METRICS).map(([k, m]) => (
          <li key={k}>
            <strong>{m.short}:</strong> {m.long}
          </li>
        ))}
      </ul>
      <p>
        We show ranges as published. On My Way figures are shown in the health system&apos;s own words: &ldquo;20 minutes or
        less&rdquo; is shown as that, not as &ldquo;20 min&rdquo;. A few health systems send their On My Way wait as plain
        minutes (a lower and an upper figure) and let MyChart word it on screen; for those we write the same range out the
        way MyChart does, for example &ldquo;1h 15min - 1h 30min&rdquo;. For sorting only, we use the middle of a range (for
        &ldquo;20 minutes or less&rdquo;, the middle of 0 to 20). Clinics with different kinds of figures are always listed in
        separate tables, and &ldquo;shortest wait&rdquo; is worked out separately for each kind.
      </p>
      <h2>Checks</h2>
      <ul>
        <li>Waits below zero or above {PLAUSIBLE_MAX_MINUTES / 60} hours are rejected as source errors.</li>
        <li>A reading more than two hours old is not shown as current.</li>
        <li>When a clinic isn&apos;t posting an estimate, we say so instead of showing an old number.</li>
      </ul>
      <h2>History and time-of-day charts</h2>
      <p>
        We keep every reading for 14 days to draw the recent-history chart, and a running average for each local hour of
        the day for the &quot;typical wait by time of day&quot; chart. Hours with fewer than three readings aren&apos;t shown.
      </p>
      <h2>Limits</h2>
      <p>
        These are the clinics&apos; own estimates. They can&apos;t tell you exactly how long you will wait, because clinics may
        see people with appointments or more serious symptoms first. See the <Link href="/medical-disclaimer/">medical disclaimer</Link>.
      </p>
    </Prose>
  );
}
