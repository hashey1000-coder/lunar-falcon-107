import type { Metadata } from "next";
import { Bricolage_Grotesque, Public_Sans } from "next/font/google";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { ScrollToTop } from "@/components/ScrollToTop";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import "./globals.css";

const display = Bricolage_Grotesque({ variable: "--font-bricolage", subsets: ["latin"] });
const body = Public_Sans({ variable: "--font-public-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  verification: { google: "wUcdkz52gU24-hqPBo-iLPVmDMw8DaYNFrZc0ZRP94I" },
  title: {
    default: `${SITE_NAME}: live urgent care wait times near you`,
    template: `%s | ${SITE_NAME}`,
  },
  description:
    "Live estimated wait times for urgent care clinics across the US, taken from each clinic's own online check-in system and labeled with exactly what the number means.",
  metadataBase: new URL(SITE_URL),
  // No og:url here: it would make every page share as the homepage. Share
  // targets fall back to each page's canonical URL.
  openGraph: { type: "website", locale: "en_US", siteName: SITE_NAME },
  robots: { index: true, follow: true },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-US" data-scroll-behavior="smooth" className={`${display.variable} ${body.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col font-sans bg-paper text-ink">
        <Header />
        <main className="flex-1">{children}</main>
        <Footer />
        <ScrollToTop />
      </body>
    </html>
  );
}
