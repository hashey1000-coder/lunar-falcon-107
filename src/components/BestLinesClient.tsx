"use client";

import Link from "next/link";
import { bestPerMetric, clinicWaitText, type LiveRow } from "@/lib/data/wait-logic";
import { METRICS, clinicMetric, isCountMetric } from "@/lib/metrics";
import { useLiveClinics } from "@/lib/live";

const lcFirst = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

/**
 * One line per metric: "Shortest estimated wait to be seen: 10–20 min at X",
 * "Fewest patients in line: No one in line at Y".
 */
export function BestLinesClient({ clinics, showPlace = false }: { clinics: LiveRow[]; showPlace?: boolean }) {
  const bests = bestPerMetric(useLiveClinics(clinics));
  if (!bests.length) return null;
  return (
    <ul className="mt-3 space-y-1 text-sm text-ink/75">
      {bests.map((b) => {
        const m = clinicMetric(b);
        return (
          <li key={m}>
            <span className="text-ink/60">{isCountMetric(m) ? "Fewest patients in line" : `Shortest ${lcFirst(METRICS[m].short)}`}:</span>{" "}
            <strong className="text-ink">{clinicWaitText(b)}</strong> at{" "}
            <Link href={`/clinics/${b.slug}/`} className="link">
              {b.name}
            </Link>
            {showPlace && <span className="text-ink/55"> ({b.city})</span>}
          </li>
        );
      })}
    </ul>
  );
}
