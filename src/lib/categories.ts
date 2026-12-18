/**
 * Clinic categories. Urgent care is the main product; emergency vets are a
 * deliberate secondary section. The others are classified so they can be
 * excluded, not published.
 */
export type Category = "urgent_care" | "vet" | "er" | "lab" | "occ_health" | "other";

export const PUBLISHED_CATEGORIES: Category[] = ["urgent_care", "vet"];

export const CATEGORY_LABEL: Record<Category, string> = {
  urgent_care: "Urgent care",
  vet: "Emergency vet / animal hospital",
  er: "Emergency room",
  lab: "Walk-in lab",
  occ_health: "Occupational health",
  other: "Other",
};

const VET = /\b(urgentvet|vet|vets|veterinary|veterinarian|animal|pet|pets|canine|feline|bluepearl|vca)\b/i;
const LAB = /\b(lab|labs|laboratory|laboratories|blood draw|phlebotomy|specimen|drug screen(ing)?|patient service center)\b/i;
const OCC = /\b(occupational|occ ?med|occ ?health|worksite|employer services|work ?comp|workers'? comp|concentra|dot physicals?)\b/i;
const ER = /\b(emergency room|emergency department|freestanding emergency|emergency center|emergency care center|emergency hospital)\b/i;
const ER_ACRONYM = /(\bER\b|\bED\b|E\.R\.)/;
const VIRTUAL = /\b(virtual|telehealth|telemedicine|video visits?)\b/i;
/** Freestanding ERs whose ClockwiseMD listing doesn't say so ("Elitecare - League City" is Elitecare Emergency Hospital). */
const KNOWN_ER = /\belitecare\b/i;
const OTHER =
  /\b(covid|testing|testing site|test site|vaccin\w*|flu shot|imaging|radiology|x-?ray only|physical therapy|rehab|rehabilitation|sports medicine|chiropract\w*|dental|dentist|orthodont\w*|pharmacy|dermatology|primary care only|telehealth|telemedicine|virtual|video visits?|anywhere care|dmv|optometr\w*|eye care|hearing|ob\/?gyn|mammograph\w*|infusion|sleep center|weight loss|med ?spa|tattoo)\b/i;
const URGENT = /\b(urgent|walk-?in|immediate care|express ?care|care ?now|prompt care|quick ?care|after ?hours|convenient care|minor (emergency|injury)|fast ?med|afc|medexpress|next ?care|ready ?care|first choice|patient first)\b/i;

/**
 * Classify from the clinic name first (most specific), then the group title.
 * Anything that doesn't look like a lab/occ health/vet/ER/other facility is
 * treated as urgent care, because ClockwiseMD is an urgent-care product.
 */
export function classify(name: string, groupTitle: string): Category {
  for (const text of [name, groupTitle]) {
    if (VET.test(text)) return "vet";
  }
  if (KNOWN_ER.test(name) || KNOWN_ER.test(groupTitle)) return "er";
  // A virtual visit has no waiting room, whatever the brand name says ("CareNow - Georgia Virtual Care").
  if (VIRTUAL.test(name)) return "other";
  if (URGENT.test(name)) return "urgent_care";
  if (OCC.test(name)) return "occ_health";
  if (LAB.test(name)) return "lab";
  if (ER.test(name) || ER_ACRONYM.test(name)) return "er";
  if (OTHER.test(name)) return "other";
  if (URGENT.test(groupTitle)) return "urgent_care";
  if (OCC.test(groupTitle)) return "occ_health";
  if (LAB.test(groupTitle)) return "lab";
  if (ER.test(groupTitle) || ER_ACRONYM.test(groupTitle)) return "er";
  if (OTHER.test(groupTitle)) return "other";
  return "urgent_care";
}
