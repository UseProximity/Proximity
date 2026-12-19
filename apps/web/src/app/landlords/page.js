/*
 * /landlords: the public page for landlords and property managers near WashU and SLU.
 *
 * Built for three readers: a landlord who arrives from a call, email or ad and
 * decides in one screen; Google; and AI assistants, which quote plain sentences,
 * tables with prices and FAQ answers. So the fee is stated in words, in a table
 * and in the FAQ, and the page carries Service, FAQPage and BreadcrumbList
 * structured data that repeats exactly what is visible.
 *
 * Research behind it: ~/proximity/landlords-page-research/ (2026-12-13).
 */
import { serializeJsonLd } from "@/lib/jsonLd";
import { CONTACT, FAQ, SUMMARY, UPDATED_ISO } from "@/components/landlords/content";
import Footer from "@/components/layout/Footer";
import LegalLine from "@/components/landlords/v3/Legal";
import VideoHero from "@/components/landlords/v3/VideoHero";
import Leads from "@/components/landlords/v3/Leads";
import HowItWorks from "@/components/landlords/v3/HowItWorks";
import Pricing from "@/components/landlords/v3/Pricing";
import Faq from "@/components/landlords/v3/Faq";
import FinalCta from "@/components/landlords/v3/FinalCta";

export const revalidate = 86400;

const SITE_URL = "https://useproximity.org";
const PAGE_URL = `${SITE_URL}/landlords`;

const TITLE = "Rent to WashU and SLU Students | Free to List, Pay Only on a Lease | Proximity";
const DESCRIPTION =
  "1,700+ students search Proximity every month, at WashU, SLU and their medical schools. Free to list, no subscription. Pay a one-time marketing fee only when a student we introduced signs.";

export const metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/landlords" },
  openGraph: {
    title: "Fill your rental with WashU and SLU students | Proximity",
    description: DESCRIPTION,
    url: "/landlords",
    images: [{ url: "/og-image.png", width: 1200, height: 630 }],
  },
  twitter: { card: "summary_large_image" },
};

function jsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        "@id": `${PAGE_URL}#breadcrumbs`,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
          { "@type": "ListItem", position: 2, name: "For landlords", item: PAGE_URL },
        ],
      },
      {
        "@type": "WebPage",
        "@id": PAGE_URL,
        url: PAGE_URL,
        name: TITLE,
        description: DESCRIPTION,
        dateModified: UPDATED_ISO,
        about: { "@id": `${PAGE_URL}#service` },
      },
      {
        "@type": "Service",
        "@id": `${PAGE_URL}#service`,
        name: "Proximity rental listing and student marketing for landlords",
        serviceType: "Rental listing and marketing to university students",
        description: SUMMARY,
        provider: {
          "@type": "Organization",
          name: "Proximity",
          legalName: "Proximity LLC",
          url: SITE_URL,
          email: CONTACT.email,
        },
        areaServed: {
          "@type": "Place",
          name: "Neighborhoods near Washington University in St. Louis, WashU Medicine, Saint Louis University and SLU School of Medicine, Missouri",
        },
        audience: { "@type": "BusinessAudience", audienceType: "Landlords and property managers" },
        offers: {
          "@type": "Offer",
          name: "Free listing, marketing fee only on a signed lease",
          price: "0",
          priceCurrency: "USD",
          description:
            "Free to list, no subscription. Marketing fee of 25% of one month's base rent only when a student Proximity introduced signs a lease of 10 months or longer ($300 minimum); 20% for 5 to 9 months ($240 minimum); 15% under 5 months ($180 minimum). No fee on renewals.",
        },
      },
      {
        "@type": "FAQPage",
        "@id": `${PAGE_URL}#faq`,
        mainEntity: FAQ.items.map((f) => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a },
        })),
      },
    ],
  };
}

// Ben, 2026-12-18: bigger type, smaller side margins. The sections read these
// CSS variables and fall back to the fixed 1200px layout without them.
// /landlords/wide also turns on the side-by-side hero for big screens.
const FLUID = [
  "lg:[--lp-max:min(92vw,1760px)]",
  "[--lp-h1:clamp(60px,4.6vw,88px)]",
  "[--lp-h2:clamp(56px,4vw,80px)]",
  "[--lp-leads-h2:none]",
  "[--lp-hiw:clamp(80px,5.6vw,116px)]",
  "[--lp-card:clamp(568px,40vw,800px)]",
  "[--lp-faq:clamp(360px,27vw,540px)]",
  "[--lp-video:clamp(840px,62vw,1200px)]",
  "min-[1280px]:[--lp-mock:1.08]",
  "min-[1600px]:[--lp-mock:1.18]",
  "min-[1900px]:[--lp-mock:1.3]",
].join(" ");

export default function LandlordsPage() {
  return (
    <main className={`bg-white text-[#0A0A0A] antialiased ${FLUID}`}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd()) }} />
      <VideoHero />
      <Leads />
      <HowItWorks />
      <Pricing />
      <Faq />
      <FinalCta />
      <LegalLine />
      <Footer />
    </main>
  );
}
