import { toLiveRow, type ClinicWithWait } from "@/lib/data/wait-logic";
import { BestLinesClient } from "./BestLinesClient";

export { bestPerMetric } from "@/lib/data/wait-logic";

/** Server wrapper for the live "shortest wait per metric" lines. */
export function BestLines({ clinics, showPlace }: { clinics: ClinicWithWait[]; showPlace?: boolean }) {
  return <BestLinesClient clinics={clinics.map(toLiveRow)} showPlace={showPlace} />;
}
