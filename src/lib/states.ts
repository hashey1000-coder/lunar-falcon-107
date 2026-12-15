/** US states + DC, keyed by USPS abbreviation. tz is the zone most of the state uses. */
export interface StateInfo {
  code: string;
  name: string;
  slug: string;
  tz: string;
}

const RAW: [string, string, string][] = [
  ["AL", "Alabama", "America/Chicago"],
  ["AK", "Alaska", "America/Anchorage"],
  ["AZ", "Arizona", "America/Phoenix"],
  ["AR", "Arkansas", "America/Chicago"],
  ["CA", "California", "America/Los_Angeles"],
  ["CO", "Colorado", "America/Denver"],
  ["CT", "Connecticut", "America/New_York"],
  ["DE", "Delaware", "America/New_York"],
  ["DC", "District of Columbia", "America/New_York"],
  ["FL", "Florida", "America/New_York"],
  ["GA", "Georgia", "America/New_York"],
  ["HI", "Hawaii", "Pacific/Honolulu"],
  ["ID", "Idaho", "America/Boise"],
  ["IL", "Illinois", "America/Chicago"],
  ["IN", "Indiana", "America/Indiana/Indianapolis"],
  ["IA", "Iowa", "America/Chicago"],
  ["KS", "Kansas", "America/Chicago"],
  ["KY", "Kentucky", "America/New_York"],
  ["LA", "Louisiana", "America/Chicago"],
  ["ME", "Maine", "America/New_York"],
  ["MD", "Maryland", "America/New_York"],
  ["MA", "Massachusetts", "America/New_York"],
  ["MI", "Michigan", "America/Detroit"],
  ["MN", "Minnesota", "America/Chicago"],
  ["MS", "Mississippi", "America/Chicago"],
  ["MO", "Missouri", "America/Chicago"],
  ["MT", "Montana", "America/Denver"],
  ["NE", "Nebraska", "America/Chicago"],
  ["NV", "Nevada", "America/Los_Angeles"],
  ["NH", "New Hampshire", "America/New_York"],
  ["NJ", "New Jersey", "America/New_York"],
  ["NM", "New Mexico", "America/Denver"],
  ["NY", "New York", "America/New_York"],
  ["NC", "North Carolina", "America/New_York"],
  ["ND", "North Dakota", "America/Chicago"],
  ["OH", "Ohio", "America/New_York"],
  ["OK", "Oklahoma", "America/Chicago"],
  ["OR", "Oregon", "America/Los_Angeles"],
  ["PA", "Pennsylvania", "America/New_York"],
  ["RI", "Rhode Island", "America/New_York"],
  ["SC", "South Carolina", "America/New_York"],
  ["SD", "South Dakota", "America/Chicago"],
  ["TN", "Tennessee", "America/Chicago"],
  ["TX", "Texas", "America/Chicago"],
  ["UT", "Utah", "America/Denver"],
  ["VT", "Vermont", "America/New_York"],
  ["VA", "Virginia", "America/New_York"],
  ["WA", "Washington", "America/Los_Angeles"],
  ["WV", "West Virginia", "America/New_York"],
  ["WI", "Wisconsin", "America/Chicago"],
  ["WY", "Wyoming", "America/Denver"],
];

function slugOf(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export const STATES: StateInfo[] = RAW.map(([code, name, tz]) => ({ code, name, slug: slugOf(name), tz }));

export const STATE_BY_CODE: Record<string, StateInfo> = Object.fromEntries(STATES.map((s) => [s.code, s]));

const BY_NAME: Record<string, string> = Object.fromEntries(STATES.map((s) => [s.name.toLowerCase(), s.code]));

/** Normalize "tx", "Texas", " TX " → "TX"; anything else → null. */
export function normalizeState(v: string | null | undefined): string | null {
  if (!v) return null;
  const t = v.trim();
  const up = t.toUpperCase();
  if (STATE_BY_CODE[up]) return up;
  return BY_NAME[t.toLowerCase()] ?? null;
}

export function stateBySlug(slug: string): StateInfo | undefined {
  return STATES.find((s) => s.slug === slug);
}

/**
 * Time zone for a clinic: the state's main zone, corrected by longitude for the
 * states that straddle a zone line. Approximate at the edges, which only
 * affects how clock times are printed.
 */
export function clinicTz(state: string, lat: number | null, lng: number | null): string {
  const base = STATE_BY_CODE[state]?.tz ?? "America/New_York";
  if (lat === null || lng === null) return base;
  switch (state) {
    case "TX":
      return lng < -104.9 ? "America/Denver" : base; // El Paso, Hudspeth
    case "FL":
      return lng < -85.1 && lat > 29.6 ? "America/Chicago" : base; // western Panhandle
    case "TN":
      return lng > -85.2 ? "America/New_York" : base; // East Tennessee
    case "KY":
      return lng < -85.9 ? "America/Chicago" : base; // western Kentucky
    case "IN":
      return (lng < -86.9 && lat > 41.0) || (lng < -86.6 && lat < 38.3) ? "America/Chicago" : base;
    case "MI":
      return lng < -87.6 && lat > 45.0 ? "America/Chicago" : base;
    case "ID":
      return lat > 45.6 ? "America/Los_Angeles" : base;
    case "OR":
      return lng > -117.6 && lat < 44.5 ? "America/Boise" : base;
    case "ND":
    case "SD":
      return lng < -100.6 ? "America/Denver" : base;
    case "NE":
    case "KS":
      return lng < -101.4 ? "America/Denver" : base;
    default:
      return base;
  }
}
