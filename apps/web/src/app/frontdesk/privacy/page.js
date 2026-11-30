import FrontDeskLegalPage from "@/components/frontdesk/FrontDeskLegalPage";
import { FRONTDESK_LEGAL } from "@/components/frontdesk/legalContent";

const doc = FRONTDESK_LEGAL.privacy;

export const metadata = {
  title: `${doc.title} | Proximity`,
  description: doc.description,
  alternates: { canonical: "/frontdesk/privacy" },
};

export default function Page() {
  return <FrontDeskLegalPage slug="privacy" />;
}
