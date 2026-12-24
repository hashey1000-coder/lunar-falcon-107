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
        <li>
          show patients a figure, on the group&apos;s public locations page or on the clinic&apos;s own online check-in
          page. Group pages don&apos;t always print the figure their data carries (some print the number in line, a
          &ldquo;Next available&rdquo; time or nothing), so we read what each page actually shows: we publish the wait if
          either page shows it, the number in line if either shows that instead, and leave the clinic out if neither
          shows a figure. Both are re-checked about every four weeks;
        </li>
        <li>are not marked as deactivated, demo, training or test locations, and are not duplicates of another listing.</li>
      </ul>
      <p>
        Many ClockwiseMD clinic groups (large health systems among them) don&apos;t list their clinics on their public group
        page, but ClockwiseMD also publishes a public wait feed for each group, which lists every clinic in it. That feed
        includes clinics that have chosen not to show patients their wait, so for those clinics we go by the clinic&apos;s own
        public online check-in page: we list a clinic from a group&apos;s feed only if its check-in page shows patients the
        current walk-in wait (&ldquo;Current walk-in wait time is 15 - 30 minutes&rdquo;) or the number of patients in line
        (&ldquo;Currently 4 in line.&rdquo;), it was posting a numeric estimate
        when we built the directory, and it meets the same location, classification and duplicate rules as above. We look at
        each listed clinic&apos;s check-in page again about every four weeks; if it has stopped showing the wait, we stop
        publishing that clinic&apos;s figure (its page says the wait is not published) until it shows it again. These
        clinics&apos; feeds don&apos;t include opening hours, so we don&apos;t show hours for them.
      </p>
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
      <p>
        A few chains and health systems publish waits on their own websites, and we list those too: Fast Pace Health (whose
        ClockwiseMD clinics don&apos;t appear on ClockwiseMD&apos;s group pages, so we take each clinic&apos;s ClockwiseMD id from
        Fast Pace&apos;s location finder and read the same estimate ClockwiseMD publishes), PM Pediatric Care, Exer Urgent Care
        in California, in central Ohio Ohio State Wexner Medical Center and Nationwide Children&apos;s Hospital, and
        MetroHealth&apos;s Express Care locations in the Cleveland area. We list
        the locations those sites show a wait or patient count for; behavioral-health, orthopedic, primary-care-only and
        virtual locations are left out. A location already listed from another source is listed once.
      </p>
      <h2>How estimates are collected</h2>
      <p>
        About every 30 minutes a script requests each clinic group&apos;s public page in turn, no faster than one request per
        second, plus CityMD&apos;s two public location and wait-time files, plus each health system&apos;s On My Way page
        (one page load and one request per urgent care reason for visit, one at a time, no faster than one request per
        second). Clinics from groups whose page doesn&apos;t list them, and Fast Pace Health&apos;s clinics, are read from
        ClockwiseMD&apos;s public per-group wait feed (one request per group, one at a time, no faster than one request per
        second; a Fast Pace clinic no feed carries is read from ClockwiseMD&apos;s per-clinic feed instead). Fast Pace clinics
        are shown as closed between 10 pm and 6 am local time, when none of them is open. PM Pediatric Care, Exer Urgent
        Care, Ohio State, Nationwide Children&apos;s and MetroHealth each take one page request per round; MetroHealth
        locations are shown as closed outside the Express Care hours its page lists.
        Requests to any one website are made one at a time; different websites are read side by side so a round stays
        short. For each clinic it records the published wait (or patient count), the number of patients in line where
        available, today&apos;s hours as published, and whether the clinic is open, closed or not posting a figure. The
        latest figures are then published as one file that every page loads, so the waits you see are from the latest
        round even though the pages themselves (history charts, typical-wait charts and city summaries) are rebuilt every
        three hours.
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
        separate tables, and &ldquo;shortest wait&rdquo; is worked out separately for each kind. PM Pediatric Care&apos;s
        figure is shown as its website shows it (&ldquo;No Wait&rdquo;, &ldquo;15 Min&rdquo;, &ldquo;45 Min+&rdquo;), and the
        Ohio State, Nationwide Children&apos;s and MetroHealth figures as their websites word them (&ldquo;4 &ndash; 24
        mins&rdquo;, &ldquo;1 hr 11 min&rdquo;); a posted
        text we can&apos;t read as a time is left out rather than guessed.
      </p>
      <h2>Patients in line</h2>
      <p>
        Some clinics publish how many patients are waiting instead of a time: Exer Urgent Care&apos;s website, several
        health systems whose MyChart On My Way page says &ldquo;3 patients currently waiting&rdquo;, and ClockwiseMD
        clinics whose locations page says &ldquo;3 in line.&rdquo; or whose check-in page says &ldquo;Currently 3 in
        line.&rdquo; and neither shows a wait. For those ClockwiseMD clinics
        we publish only the number in line their page shows, not the time range ClockwiseMD&apos;s feed also carries. We show this as
        &ldquo;3 people in line&rdquo; or &ldquo;No one in line&rdquo;, in its own table. A head count is not a wait: three
        people ahead of you could mean ten minutes or an hour, depending on why they came and how many clinicians are
        working, and patients with appointments or more serious symptoms may be seen first. So patient counts are never
        converted to minutes, never mixed into wait-time rankings, and get their own &ldquo;fewest in line&rdquo; line. Their
        time-of-day chart shows the average number in line by hour. ClockwiseMD clinics also publish a patients-in-line
        figure next to their estimated wait; there it is shown alongside the wait, not instead of it.
      </p>
      <h2>Checks</h2>
      <ul>
        <li>Waits below zero or above {PLAUSIBLE_MAX_MINUTES / 60} hours are rejected as source errors.</li>
        <li>
          Check-in systems work a wait out from the number of people in line and can keep counting past closing time. When
          even the low end of a posted wait would end after the clinic&apos;s published closing time today, we say so
          instead of showing the minutes, and leave it out of rankings and averages. We can only check this where the
          clinic&apos;s hours are published.
        </li>
        <li>A reading more than two hours old is not shown as current.</li>
        <li>When a clinic isn&apos;t posting an estimate, we say so instead of showing an old number.</li>
        <li>An Exer patient count whose own timestamp is more than 90 minutes old is not used.</li>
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
