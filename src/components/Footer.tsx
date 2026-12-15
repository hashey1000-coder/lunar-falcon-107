import Link from "next/link";
import { SITE_NAME, LAST_REVIEWED_DISPLAY } from "@/lib/site";

const TOP_STATES = [
  ["Texas", "texas"],
  ["Illinois", "illinois"],
  ["New York", "new-york"],
  ["California", "california"],
  ["Florida", "florida"],
  ["New Jersey", "new-jersey"],
];

export function Footer() {
  return (
    <footer className="bg-ink text-white/70 mt-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-2 md:grid-cols-4 gap-8 text-sm">
        <div className="col-span-2 md:col-span-1">
          <p className="font-display text-lg font-bold text-white">{SITE_NAME}</p>
          <p className="mt-2 text-white/60">
            An independent site that collects the wait estimates urgent care clinics publish through their own online
            check-in systems. Not affiliated with any clinic or software company. Not medical advice.
          </p>
        </div>
        <div>
          <p className="font-semibold text-white mb-2">Browse</p>
          <ul className="space-y-1">
            <li><Link href="/urgent-care/" className="hover:text-white">All states</Link></li>
            {TOP_STATES.map(([name, slug]) => (
              <li key={slug}>
                <Link href={`/urgent-care/${slug}/`} className="hover:text-white">{name}</Link>
              </li>
            ))}
            <li><Link href="/emergency-vet/" className="hover:text-white">Emergency vets</Link></li>
          </ul>
        </div>
        <div>
          <p className="font-semibold text-white mb-2">About the data</p>
          <ul className="space-y-1">
            <li><Link href="/methodology/" className="hover:text-white">Methodology</Link></li>
            <li><Link href="/data-sources/" className="hover:text-white">Data sources</Link></li>
            <li><Link href="/about/" className="hover:text-white">About</Link></li>
            <li><Link href="/editorial-policy/" className="hover:text-white">Editorial policy</Link></li>
            <li><Link href="/contact/" className="hover:text-white">Contact</Link></li>
          </ul>
        </div>
        <div>
          <p className="font-semibold text-white mb-2">Legal</p>
          <ul className="space-y-1">
            <li><Link href="/medical-disclaimer/" className="hover:text-white">Medical disclaimer</Link></li>
            <li><Link href="/privacy-policy/" className="hover:text-white">Privacy policy</Link></li>
            <li><Link href="/cookie-policy/" className="hover:text-white">Cookie policy</Link></li>
            <li><Link href="/terms/" className="hover:text-white">Terms of use</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6 text-xs text-white/50 space-y-2">
          <p>
            If this is an emergency, call <strong className="text-white">911</strong>. For poisoning, call Poison Help at{" "}
            <strong className="text-white">1-800-222-1222</strong>. For a mental health crisis, call or text{" "}
            <strong className="text-white">988</strong>. Wait estimates are a guide only; clinics may see patients out of
            order based on how sick they are.
          </p>
          <p>Content last reviewed {LAST_REVIEWED_DISPLAY}.</p>
        </div>
      </div>
    </footer>
  );
}
