import type { Metadata } from "next";
import { Prose } from "@/components/Prose";
import { pageAlternates, CONTACT_EMAIL, LAST_REVIEWED_DISPLAY } from "@/lib/site";

export const metadata: Metadata = { title: "Terms of use", alternates: pageAlternates("/terms/") };

export default function TermsPage() {
  return (
    <Prose title="Terms of use">
      <p>Last updated {LAST_REVIEWED_DISPLAY}.</p>
      <p>By using this website you agree to these terms.</p>
      <h2>Information only</h2>
      <p>
        The site provides general information collected from public sources. It is not medical advice. See the medical
        disclaimer. Don&apos;t rely on it to decide whether you need emergency care.
      </p>
      <h2>Accuracy</h2>
      <p>
        We try to keep figures accurate and current but can&apos;t guarantee it. Sources may be delayed, change format or be
        wrong, and clinics may change their hours or stop accepting patients without notice. The site is provided &quot;as is&quot;, and to the fullest extent permitted by law we disclaim liability for any loss arising from its use.
      </p>
      <h2>Third-party sites</h2>
      <p>
        Wait information belongs to the clinics that publish it. Links to clinic check-in pages and other websites are
        provided for convenience; we aren&apos;t responsible for their content, availability or privacy practices.
      </p>
      <h2>Changes</h2>
      <p>We may update these terms. The current version is always on this page.</p>
      <h2>Contact</h2>
      <p>
        Questions about these terms, or a request to correct or remove a listing: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
      </p>
    </Prose>
  );
}
