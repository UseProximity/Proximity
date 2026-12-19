/*
 * Wyatt's feedback (2026-12-18), for Ben to compare with /landlords: use the
 * whole screen. Same sections as /landlords; this page only turns on the
 * fluid layout through CSS variables (the sections fall back to the fixed
 * 1200px layout without them) and lets the hero go side by side on wide
 * screens. Not linked and not indexed. To adopt it, move the main element's
 * classes and data-wide onto /landlords.
 */
import Footer from "@/components/layout/Footer";
import LegalLine from "@/components/landlords/v3/Legal";
import VideoHero from "@/components/landlords/v3/VideoHero";
import Leads from "@/components/landlords/v3/Leads";
import HowItWorks from "@/components/landlords/v3/HowItWorks";
import Pricing from "@/components/landlords/v3/Pricing";
import Faq from "@/components/landlords/v3/Faq";
import FinalCta from "@/components/landlords/v3/FinalCta";

export const metadata = {
  title: "Landlords, full-width (preview)",
  robots: { index: false, follow: false },
};

const FLUID = [
  "lg:[--lp-max:min(92vw,1760px)]",
  "[--lp-h1:clamp(60px,4vw,84px)]",
  "[--lp-h1-side:clamp(56px,3.4vw,72px)]",
  "[--lp-h2:clamp(56px,3.4vw,76px)]",
  "[--lp-leads-h2:none]",
  "[--lp-hiw:clamp(80px,5vw,112px)]",
  "[--lp-card:clamp(568px,36vw,760px)]",
  "[--lp-faq:clamp(360px,26vw,520px)]",
  "[--lp-video:clamp(840px,56vw,1100px)]",
  "min-[1600px]:[--lp-mock:1.12]",
  "min-[1900px]:[--lp-mock:1.25]",
].join(" ");

export default function LandlordsWidePage() {
  return (
    <main
      data-wide=""
      className={`group/lp bg-white text-[#0A0A0A] antialiased ${FLUID}`}
    >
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
