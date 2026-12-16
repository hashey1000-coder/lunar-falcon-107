import type { ReactNode } from "react";
import { toLiveRow, type ClinicWithWait } from "@/lib/data/wait-logic";
import { ClinicTableClient } from "./ClinicTableClient";

/** Server wrapper: trims each clinic to what the live table needs in the browser. */
export function ClinicTable({
  clinics,
  ...rest
}: {
  clinics: (ClinicWithWait & { distance_mi?: number })[];
  showState?: boolean;
  showDistance?: boolean;
  sort?: boolean;
  postingOnly?: boolean;
  limit?: number;
  empty?: ReactNode;
  liveTop?: string;
}) {
  return <ClinicTableClient clinics={clinics.map(toLiveRow)} {...rest} />;
}
