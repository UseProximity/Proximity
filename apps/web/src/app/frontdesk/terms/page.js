import FrontDeskLegalPage from "@/components/frontdesk/FrontDeskLegalPage";
import { FRONTDESK_LEGAL } from "@/components/frontdesk/legalContent";

const doc = FRONTDESK_LEGAL.terms;

export const metadata = {
  title: `${doc.title} | Proximity`,
  description: doc.description,
  alternates: { canonical: "/frontdesk/terms" },
};

export default function Page() {
  return <FrontDeskLegalPage slug="terms" />;
}
