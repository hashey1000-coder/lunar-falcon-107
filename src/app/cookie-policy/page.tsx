import type { Metadata } from "next";
import { Prose } from "@/components/Prose";
import { pageAlternates } from "@/lib/site";

export const metadata: Metadata = { title: "Cookie policy", alternates: pageAlternates("/cookie-policy/") };

export default function CookiePolicyPage() {
  return (
    <Prose title="Cookie policy">
      <p>
        This site doesn&apos;t set cookies and doesn&apos;t run analytics or advertising trackers. If we add analytics or
        advertising in the future, we&apos;ll update this page and our privacy policy first and explain how to opt out.
      </p>
      <p>
        The search box and &quot;Near me&quot; feature download a small list of clinics from our own site. They don&apos;t store
        anything about you. Clinic check-in pages we link to are run by the clinics and may use their own cookies.
      </p>
    </Prose>
  );
}
