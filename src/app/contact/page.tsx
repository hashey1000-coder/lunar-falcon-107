import type { Metadata } from "next";
import { Prose } from "@/components/Prose";
import { CONTACT_EMAIL, pageAlternates } from "@/lib/site";

export const metadata: Metadata = { title: "Contact", alternates: pageAlternates("/contact/") };

export default function ContactPage() {
  return (
    <Prose title="Contact us">
      <p className="rounded-2xl bg-rose-50 border border-rose-200 p-4 text-rose-900">
        We can&apos;t give medical advice, book visits or contact clinics for you. If this is an emergency, call <strong>911</strong>.
      </p>
      <p>
        To report a wrong figure, a closed clinic, a missing clinic or a broken link, email{" "}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. Please include the clinic name and what you saw.
      </p>
      <p>Clinic operators can use the same address to correct or remove a listing.</p>
    </Prose>
  );
}
