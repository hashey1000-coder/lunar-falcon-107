/**
 * Junk filters, naming and branding for ClockwiseMD clinics, shared by the
 * group-page directory build (scripts/build-clinic-list.ts) and the hidden-group
 * build (scripts/build-hidden-list.ts) so both name and classify clinics the
 * same way.
 */
import { classify, type Category } from "../categories";
import { decodeEntities, stripTags } from "./clockwise";

/** Clinic names that mark test, demo, training or switched-off entries. */
export const JUNK = /\b(demo|test|testing facility|sandbox|training|dummy|fake|deactivated|inactive|do not use|template|copy of|copy|not currently in use|not in use|do not book|permanently closed)\b|[-–(]\s*closed\s*\)?\s*$/i;
/** Group titles of vendor demo/test/training accounts. */
export const JUNK_GROUP = /(\b(demo|sandbox|test|training|template)\b|boot ?camp|imaad's group|jordan's scheduled care)/i;
/**
 * Groups that are vendor demo accounts despite a normal-looking title
 * (gid 5 "Atlanta Area Locations" holds "Millennium Lab Demo" and unrelated sites),
 * or that can't be verified as the business they appear to be (gid 65 "Houston
 * Area Locations": unbranded "Urgent care – Baybrook" etc. whose check-in pages
 * carry a "20/20 Express" logo; no such business, address or phone could be
 * found, Dec 2026), or that aren't urgent care despite a walk-in name (gid 262
 * "MedStar Walk-in Wednesdays": a once-a-week walk-in session at rehab and
 * family practice offices).
 */
export const EXCLUDED_GROUPS = new Set([5, 65, 262]);
/** Placeholder addresses/cities used by vendor training accounts. */
export const JUNK_PLACE = /(\btest\b|snowman|memory ln|immediateville|north pole|yellow (dr|ln)|tencare ave|^1234 st\b)/i;
/** A placeholder phone number such as 555-555-5555 or 888-888-8888. */
export const junkPhone = (raw: string | null | undefined) => /^\D*(\d)\1{2}\D*\1{3}\D*\1{4}\D*$/.test(stripTags(raw));
export const GENERIC_GROUP = /(area locations|all locations|^locations?$|clockwise|^group\b|^\s*$|^urgent care$|^home$)/i;
export const CARE_WORD =
  /(urgent|care|clinic|medical|\bmed\b|health|express|doctor|immediate|hospital|\bvet|animal|\bpets?\b|\blab|physician|\bmd\b|afc|\ber\b|emergency|\bwalk)/i;

/** A real (not demo/test/excluded) group. */
export const realGroup = (g: { gid: number; title: string }) => !JUNK_GROUP.test(g.title) && !EXCLUDED_GROUPS.has(g.gid);

export function cleanName(s: string): string {
  return decodeEntities(s)
    .replace(/\(?\bDEACTIVATED\b\)?/gi, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([,)])/g, "$1")
    .replace(/^[\s\-–—]+|[\s\-–—]+$/g, "")
    .trim();
}

export function cleanBrand(title: string): string {
  return cleanName(title)
    .replace(/\s*[-–—]\s*[A-Z]{2}$/, "") // "NextCare - NC"
    .replace(/\s*[-–—]\s*(demo|old|new)$/i, "")
    .replace(/\s*[-–—]\s*DRX\d+$/i, "") // franchise codes
    .trim();
}

export function titleCaseCity(c: string): string {
  const t = c.replace(/\s+/g, " ").trim();
  if (t !== t.toUpperCase() && t !== t.toLowerCase()) return t;
  return t.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\bMc([a-z])/g, (_, x) => `Mc${x.toUpperCase()}`);
}

export function formatPhone(raw: string | null | undefined): string | null {
  const d = stripTags(raw).replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  if (d.length !== 10) return stripTags(raw) || null;
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

/**
 * A clinic's display name, brand and category from its ClockwiseMD name and
 * the group(s) carrying it.
 *
 * @param rawName  the clinic's ClockwiseMD name
 * @param named    title of the largest real, non-generic group carrying it (the brand), if any
 * @param homeTitle title of the group the clinic is classified under
 */
/**
 * Group titles that are internal labels rather than the name patients know
 * (checked against the clinics' own names and websites, Dec 2026). null: the
 * title isn't a brand at all, so the clinics are listed without one.
 */
export const BRAND_OVERRIDES: Record<string, string | null> = {
  ".": "PMA Health",
  HCATM: "CareNow",
  IHA: "Trinity Health IHA Urgent Care",
  VMC: "Valley Medical Center",
  Community: "Community Health Network",
  "One Health": "Atrium Health",
  Yucaipa: null,
  "Monte Bello Medical, LLC": "Monte Bello Medical",
};

export function nameClinic(rawName: string, named: string | null, homeTitle: string): { name: string; brandName: string | null; category: Category } {
  let brandName = named ? cleanBrand(named) : null;
  if (brandName !== null && brandName in BRAND_OVERRIDES) brandName = BRAND_OVERRIDES[brandName];
  let name = cleanName(rawName);
  // "CUMMING URGENT CARE" → "Cumming Urgent Care"
  if (name === name.toUpperCase() && /[A-Z]{4}/.test(name)) name = titleCaseCity(name.toLowerCase()).replace(/\b(Afc|Md|Er|Llc|Pc)\b/g, (m) => m.toUpperCase());
  // A "Brand - Location" clinic name usually carries the consumer-facing
  // brand; prefer it unless the group's brand is already part of it.
  const prefix = / [-–—] /.test(name) ? name.split(/ [-–—] /)[0].trim() : null;
  // (A generic prefix like "Urgent Care - Audubon" is not a brand.)
  if (prefix && CARE_WORD.test(prefix) && prefix.split(" ").length >= 2 && !GENERIC_GROUP.test(prefix)) {
    if (!brandName || !prefix.toLowerCase().includes(brandName.toLowerCase())) brandName = prefix;
  } else if (!brandName && prefix) brandName = prefix;
  if (brandName && !CARE_WORD.test(name) && !name.toLowerCase().includes(brandName.toLowerCase())) {
    name = `${brandName} – ${name}`;
  }
  // No brand and a bare place name ("Baybrook"): say what it is rather than
  // inventing a brand.
  const category = classify(name, homeTitle);
  if (!brandName && !CARE_WORD.test(name)) name = `${category === "vet" ? "Animal hospital" : "Urgent care"} – ${name}`;
  return { name, brandName, category };
}
