/*
 * /landlords: the public page for landlords and property managers near WashU.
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
import { getLandlordPageStats } from "@/lib/landlords/stats";
import { CONTACT, FAQ, IN_SHORT, UPDATED_ISO } from "@/components/landlords/content";
import Faq from "@/components/landlords/Faq";
import Footer from "@/components/layout/Footer";
import {
  Calendar,
  Compare,
  FinalCta,
  Hero,
  HowItWorks,
  InShort,
  LeadQuality,
  LegalLine,
  StatsStrip,
  TheMath,
  WhatWeDo,
} from "@/components/landlords/Sections";
import { Accent, Heading, Label, Section } from "@/components/landlords/ui";

export const revalidate = 86400;

const SITE_URL = "https://useproximity.org";
const PAGE_URL = `${SITE_URL}/landlords`;

const TITLE = "Rent to WashU Students | Free to List, Pay Only on a Lease | Proximity";
const DESCRIPTION =
  "Free to list. We build your listing and send you WashU students who are actually looking. A 25% marketing fee of one month's rent only when one signs. No subscription.";

export const metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/landlords" },
  openGraph: {
    title: "Rent to WashU students. Pay nothing until one signs. | Proximity",
    description: DESCRIPTION,
    url: "/landlords",
  },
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
        description: IN_SHORT.body,
        provider: {
          "@type": "Organization",
          name: "Proximity",
          legalName: "Proximity LLC",
          url: SITE_URL,
          telephone: CONTACT.phoneHref.replace("tel:", ""),
          email: CONTACT.email,
        },
        areaServed: {
          "@type": "Place",
          name: "Neighborhoods near Washington University in St. Louis, Missouri",
        },
        audience: { "@type": "BusinessAudience", audienceType: "Landlords and property managers" },
        offers: {
          "@type": "Offer",
          name: "Free listing, marketing fee only on a signed lease",
          price: "0",
          priceCurrency: "USD",
          description:
            "Free to list, no subscription. Marketing fee of 25% of one month's base rent only when a student Proximity introduced signs a lease of 10 months or longer ($300 minimum); 20% for 5 to 10 months ($240 minimum); 15% under 5 months ($180 minimum). No fee on renewals.",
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

export default async function LandlordsPage() {
  const stats = await getLandlordPageStats();
  return (
    <main className="bg-white text-[#0A0A0A] antialiased">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd()) }} />
      <Hero />
      <StatsStrip stats={stats} />
      <InShort />
      <TheMath />
      <HowItWorks />
      <LeadQuality />
      <Compare />
      <Calendar />
      <WhatWeDo />
      <Section id="faq" className="bg-white">
        <Label>{FAQ.label}</Label>
        <Heading className="mb-10 max-w-3xl">
          {FAQ.title[0]}
          <Accent>{FAQ.title[1]}</Accent>
          {FAQ.title[2]}
        </Heading>
        <Faq items={FAQ.items} />
      </Section>
      <FinalCta />
      <LegalLine />
      <Footer />
    </main>
  );
}
