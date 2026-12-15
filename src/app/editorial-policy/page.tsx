import type { Metadata } from "next";
import { Prose } from "@/components/Prose";
import { LAST_REVIEWED_DISPLAY, pageAlternates } from "@/lib/site";

export const metadata: Metadata = { title: "Editorial policy", alternates: pageAlternates("/editorial-policy/") };

export default function EditorialPolicyPage() {
  return (
    <Prose title="Editorial policy">
      <ul>
        <li>Wait figures are only ever copied from what clinics publish, and every clinic page names its source.</li>
        <li>Each figure is labeled with what it measures. We don&apos;t convert or merge different measures into one number or rank them together.</li>
        <li>Where a clinic isn&apos;t publishing a figure, we say so. We don&apos;t estimate one.</li>
        <li>Clinics can&apos;t pay to be listed or to rank higher. Lists are sorted by the published wait or by distance.</li>
        <li>Guides are general information written from public health guidance. They aren&apos;t reviewed by clinicians, and each guide says so.</li>
        <li>We correct errors as soon as we know about them. Tell us via the contact page.</li>
        <li>The site has no advertising or sponsorship at present. If that changes, ads will be clearly labeled and won&apos;t influence the data.</li>
      </ul>
      <p>Content last reviewed {LAST_REVIEWED_DISPLAY}.</p>
    </Prose>
  );
}
