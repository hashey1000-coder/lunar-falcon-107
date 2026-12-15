import type { Metadata } from "next";
import { Prose } from "@/components/Prose";
import { pageAlternates } from "@/lib/site";

export const metadata: Metadata = { title: "Medical disclaimer", alternates: pageAlternates("/medical-disclaimer/") };

export default function MedicalDisclaimerPage() {
  return (
    <Prose title="Medical disclaimer">
      <p>
        <strong>If you think you or someone else is having a medical emergency, call 911 immediately.</strong>
      </p>
      <p>
        This website gives general information only. It is not medical advice and doesn&apos;t replace advice from a doctor,
        nurse, pharmacist or other health professional. Nothing on this site should stop you from seeking care.
      </p>
      <p>
        Wait estimates are published by clinics, may be out of date or wrong, and describe the clinic&apos;s current queue,
        not your visit. Clinics may see patients out of order based on appointments or how sick they are. We make no
        promise about how long you will wait anywhere.
      </p>
      <p>
        For a possible poisoning, call Poison Help at <strong>1-800-222-1222</strong>. For a mental health crisis, call or
        text <strong>988</strong>. Information about animal hospitals is not veterinary advice.
      </p>
    </Prose>
  );
}
