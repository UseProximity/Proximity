/*
 * /frontdesk: the Proximity Front Desk marketing page for landlords. It is also
 * the page the texting registration reviewers check, so the "For renters and
 * tenants" section (masked numbers, automated assistant, call recording, STOP
 * and HELP, the tenant sign-up form) must stay on it.
 *
 * Section order follows the build plan. All wording lives in
 * components/frontdesk/content.js.
 */
import { PRODUCT, HERO } from "@/components/frontdesk/content";
import {
  Hero,
  AiModes,
  Leasing,
  AssistantSection,
  BusinessPhone,
  Signs,
  Pricing,
} from "@/components/frontdesk/StaticSections";
import {
  WorksWith,
  CoreFeatures,
  KnowledgeSlider,
  WhyChoose,
  Faq,
} from "@/components/frontdesk/InteractiveSections";
import { RentersSection, WaitlistSection } from "@/components/frontdesk/Forms";

export const metadata = {
  title: `${PRODUCT} | A business line for your rentals`,
  description: HERO.body,
  alternates: { canonical: "/frontdesk" },
};

export default function FrontDeskPage() {
  return (
    <>
      <Hero />
      <WorksWith />
      <CoreFeatures />
      <AiModes />
      <KnowledgeSlider />
      <Leasing />
      <AssistantSection />
      <BusinessPhone />
      <Signs />
      <WhyChoose />
      <Pricing />
      <Faq />
      <WaitlistSection />
      <RentersSection />
    </>
  );
}
