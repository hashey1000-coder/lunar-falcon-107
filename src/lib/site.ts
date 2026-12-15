/**
 * Central site identity. Live Urgent Care Waits is an independent, automated
 * aggregator. It is not affiliated with any clinic, ClockwiseMD/Experity or
 * CityMD, and it gives no medical advice.
 */
export const SITE_NAME = "Live Urgent Care Waits";
export const SITE_URL = "https://liveurgentcarewaits.com";

/** Contact address: the mailbox must be created before launch. */
export const CONTACT_EMAIL = "contact@liveurgentcarewaits.com";

/** ISO date the editorial/policy content was last reviewed. */
export const LAST_REVIEWED_ISO = "2026-12-15";
export const LAST_REVIEWED_DISPLAY = "December 15, 2026";

/** Canonical for a page path (trailing slash, matching trailingSlash: true). */
export function pageAlternates(path: string) {
  return { canonical: path };
}
