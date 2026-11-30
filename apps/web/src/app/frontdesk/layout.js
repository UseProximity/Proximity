/*
 * Shell for the Front Desk section (/frontdesk and its Terms and Privacy pages).
 * Front Desk is its own product with its own nav and footer; the student site
 * header and feedback button are hidden under /frontdesk.
 *
 * NOINDEX ON PURPOSE: the pages still use borrowed placeholder images and
 * wording molded from reference pages. Remove the robots line only after every
 * placeholder has been replaced with our own.
 */
import FrontDeskNav from "@/components/frontdesk/FrontDeskNav";
import FrontDeskFooter from "@/components/frontdesk/FrontDeskFooter";

export const metadata = {
  robots: { index: false, follow: false },
};

export default function FrontDeskLayout({ children }) {
  return (
    <div className="bg-white text-[#101010] antialiased">
      <FrontDeskNav />
      <main>{children}</main>
      <FrontDeskFooter />
    </div>
  );
}
