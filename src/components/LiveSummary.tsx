"use client";

import { useLiveData } from "@/lib/live";
import { formatUsTime } from "@/lib/utils";

/** "Last checked …" for the whole site: the build's time, then the live file's. */
export function LiveCheckedTime({ built, tz }: { built: string | null; tz: string }) {
  const d = useLiveData();
  return <>{formatUsTime(d?.t ?? built, tz)}</>;
}

/** Urgent care clinics posting a figure: the build's count, then the live file's. */
export function LivePostingCount({ built }: { built: number }) {
  const d = useLiveData();
  return <>{(d?.posting ?? built).toLocaleString("en-US")}</>;
}
