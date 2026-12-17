import type { MetadataRoute } from "next";
import { getAllClinics, getBrands, getCities, statesWithClinics, MIN_INDEXED_CITY_CLINICS } from "@/lib/data/clinics";
import { GUIDES } from "@/lib/guides";
import { STATE_BY_CODE } from "@/lib/states";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const e = (p: string) => ({ url: `${SITE_URL}${p}`, lastModified: now });
  const statics = ["/", "/urgent-care/", "/near-me/", "/brands/", "/emergency-vet/", "/guides/", "/faq/", "/about/", "/methodology/", "/data-sources/", "/editorial-policy/", "/medical-disclaimer/", "/contact/", "/privacy-policy/", "/cookie-policy/", "/terms/"];
  return [
    ...statics.map(e),
    ...statesWithClinics().map((s) => e(`/urgent-care/${s.slug}/`)),
    ...getCities()
      .filter((c) => c.count >= MIN_INDEXED_CITY_CLINICS)
      .map((c) => e(`/urgent-care/${STATE_BY_CODE[c.state].slug}/${c.slug}/`)),
    ...statesWithClinics("vet").map((s) => e(`/emergency-vet/${s.slug}/`)),
    ...getBrands().map((b) => e(`/brands/${b.slug}/`)),
    ...getAllClinics().map((c) => e(`/clinics/${c.slug}/`)),
    ...GUIDES.map((g) => e(`/guides/${g.slug}/`)),
  ];
}
