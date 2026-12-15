import type { Metadata } from "next";
import { Prose } from "@/components/Prose";
import { CONTACT_EMAIL, LAST_REVIEWED_DISPLAY, pageAlternates } from "@/lib/site";

export const metadata: Metadata = { title: "Privacy policy", alternates: pageAlternates("/privacy-policy/") };

export default function PrivacyPolicyPage() {
  return (
    <Prose title="Privacy policy" intro={`Last updated ${LAST_REVIEWED_DISPLAY}.`}>
      <p>We collect as little information as possible.</p>
      <h2>What we collect</h2>
      <ul>
        <li>
          <strong>No accounts, forms or analytics.</strong> The site has no sign-up and runs no analytics or advertising
          scripts.
        </li>
        <li>
          <strong>Your location (optional).</strong> The &quot;Near me&quot; feature asks your browser for your location to
          sort clinics by distance. This happens entirely in your browser; your location isn&apos;t sent to us or stored.
        </li>
        <li>
          <strong>Server logs.</strong> Like most websites, our hosting provider may keep standard logs (IP address, browser
          type, pages requested, time) for security and troubleshooting. We don&apos;t use them to identify you.
        </li>
        <li>
          <strong>Email.</strong> If you email us, we keep your message and address only to reply and fix the issue.
        </li>
      </ul>
      <h2>Health information</h2>
      <p>
        We don&apos;t ask for or collect health information. When you check in online, you do so on the clinic&apos;s own
        website, under that clinic&apos;s privacy policy.
      </p>
      <h2>Selling and sharing</h2>
      <p>We don&apos;t sell or share personal information, and we don&apos;t use it for targeted advertising.</p>
      <h2>Children</h2>
      <p>The site isn&apos;t directed to children under 13, and we don&apos;t knowingly collect information from them.</p>
      <h2>Your choices and questions</h2>
      <p>
        Depending on where you live, you may have rights to ask what information we hold about you and to have it deleted.
        Contact <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> with any request or question.
      </p>
    </Prose>
  );
}
