/**
 * Does a posted wait still fit in the clinic's day? Check-in systems work the
 * wait out from the number of people in line and keep counting past closing
 * time ("504 - 519" minutes at 10 AM at a clinic that closes at 5 PM), so a
 * figure can be exactly what the clinic posts and still be impossible.
 */

/** "5:00 PM", "05:00 pm", "8 a.m." → minutes after midnight. */
function clock(t: string): number | null {
  const m = t.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?$/i);
  if (!m) return null;
  return ((Number(m[1]) % 12) + (m[3].toLowerCase() === "p" ? 12 : 0)) * 60 + Number(m[2] ?? 0);
}

/**
 * Minutes from `at` until today's published closing time (negative once it has
 * passed). Null when there is no closing time to go by: no hours, hours we
 * can't read, open 24 hours, or hours that end at midnight, which is how
 * 24-hour clinics are often written ("06:00 pm - 11:59 pm", then on into the
 * next day).
 */
export function minutesToClose(hours: string | null, tz: string, at = new Date()): number | null {
  const [a, b, extra] = (hours ?? "").split(/\s*[-–—]\s*/);
  const open = a ? clock(a) : null;
  const close = b ? clock(b) : null;
  if (open === null || close === null || extra !== undefined) return null;
  if (close === 0 || close === 23 * 60 + 59 || close === open) return null;
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const part = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  const now = (part("hour") % 24) * 60 + part("minute");
  // Open past midnight: before closing time it is still last night's session.
  const overnight = close < open && now >= close;
  return close + (overnight ? 24 * 60 : 0) - now;
}

/** True when even the low end of the posted wait is later than closing time. */
export function runsPastClosing(low: number | null, hours: string | null, tz: string, at = new Date()): boolean {
  if (low === null || low <= 0) return false;
  const left = minutesToClose(hours, tz, at);
  return left !== null && low > left;
}
