import Link from "next/link";
import { byWait, hasWait, type ClinicWithWait } from "@/lib/data/clinics";
import { METRICS, METRIC_ORDER, clinicMetric, isCountMetric } from "@/lib/metrics";
import { clinicWaitText } from "./WaitValue";

const lcFirst = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

/** The clinic posting the best figure for each metric (never ranked across metrics). */
export function bestPerMetric(clinics: ClinicWithWait[]): ClinicWithWait[] {
  const posting = clinics.filter(hasWait);
  return METRIC_ORDER.map((m) => posting.filter((c) => clinicMetric(c) === m).sort(byWait)[0]).filter(Boolean);
}

/**
 * One line per metric: "Shortest estimated wait to be seen: 10–20 min at X",
 * "Fewest patients in line: No one in line at Y".
 */
export function BestLines({ clinics, showPlace = false }: { clinics: ClinicWithWait[]; showPlace?: boolean }) {
  const bests = bestPerMetric(clinics);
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
