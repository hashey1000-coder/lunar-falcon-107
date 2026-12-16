import { type ClinicWithWait } from "@/lib/data/wait-logic";
import { WaitValueClient, type WaitValueProps } from "./WaitValueClient";

/**
 * The current published wait for a clinic, always with its metric label —
 * a ClockwiseMD estimate range and a CityMD posted wait are different things,
 * and a patients-in-line count is not a wait at all (no time-based color).
 * Rendered with the build's reading, then live-updated in the browser.
 */
export function WaitValue({ c, ...rest }: WaitValueProps & { c: ClinicWithWait }) {
  const { id, name, source, wait_metric, status, wait_low, wait_high, queue_length, hours_text, wait_text, scraped_at, fresh } = c;
  return (
    <WaitValueClient
      c={{ id, name, source, wait_metric, status, wait_low, wait_high, queue_length, hours_text, wait_text, scraped_at, fresh }}
      {...rest}
    />
  );
}
