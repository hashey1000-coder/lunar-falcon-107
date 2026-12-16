import type { Metadata } from "next";
import Link from "next/link";
import { Prose } from "@/components/Prose";
import { SITE_NAME, pageAlternates } from "@/lib/site";

export const metadata: Metadata = { title: "About", alternates: pageAlternates("/about/") };

export default function AboutPage() {
  return (
    <Prose title={`About ${SITE_NAME}`} intro="One place to check the wait estimates urgent care clinics publish themselves.">
      <p>
        Many urgent care clinics show an estimated wait on their own check-in page, but you&apos;d have to open each clinic&apos;s
        page to compare them. We collect those published estimates about every 30 minutes, put them on one page per clinic,
        city and state, and say plainly what each number measures and where it came from.
      </p>
      <h2>Who runs this site</h2>
      <p>
        {SITE_NAME} is an independent, automated project. It isn&apos;t affiliated with any clinic or health system, with
        Experity (the maker of ClockwiseMD), Epic (the maker of MyChart) or any chain whose website we read. No clinicians review the content, and nothing here is medical
        advice.
      </p>
      <h2>What we don&apos;t do</h2>
      <ul>
        <li>We don&apos;t invent or estimate waits for clinics that don&apos;t publish one.</li>
        <li>We don&apos;t rank different kinds of figures against each other.</li>
        <li>We don&apos;t take payment from clinics to be listed or to appear higher.</li>
        <li>We don&apos;t collect your personal or health information. Check-in happens on the clinic&apos;s own site.</li>
      </ul>
      <p>
        Read the <Link href="/methodology/">methodology</Link> and the <Link href="/data-sources/">data sources</Link>.
      </p>
    </Prose>
  );
}
