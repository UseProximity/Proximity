/*
 * Footer for the Front Desk pages. Carries the brokerage line, Equal Housing
 * Opportunity and the Terms and Privacy links that the texting registration requires.
 */
import Link from "next/link";
import { BASE, FOOTER, NAV_LINKS, PRODUCT, SUPPORT_EMAIL } from "./content";

export default function FrontDeskFooter() {
  return (
    <footer className="bg-[#F4F6F7] px-5 py-14 text-[#101010] sm:px-8">
      <div className="mx-auto w-full max-w-[1312px]">
        <div className="flex flex-col gap-10 md:flex-row md:justify-between">
          <div className="max-w-sm">
            <p className="text-lg font-semibold text-[#0D3349]">{PRODUCT}</p>
            <p className="mt-3 text-[15px] leading-6 text-black/70">
              A business phone number for your rentals that answers when you can&apos;t.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-10 sm:grid-cols-3">
            <div>
              <p className="mb-4 text-[15px] font-semibold">Product</p>
              <ul className="space-y-3 text-sm">
                {NAV_LINKS.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} className="hover:underline">
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="mb-4 text-[15px] font-semibold">Legal</p>
              <ul className="space-y-3 text-sm">
                <li>
                  <Link href={`${BASE}/terms`} className="hover:underline">
                    Front Desk Terms
                  </Link>
                </li>
                <li>
                  <Link href={`${BASE}/privacy`} className="hover:underline">
                    Front Desk Privacy
                  </Link>
                </li>
              </ul>
            </div>
            <div>
              <p className="mb-4 text-[15px] font-semibold">Get in touch</p>
              <ul className="space-y-3 text-sm">
                <li>
                  <a href={`mailto:${SUPPORT_EMAIL}`} className="hover:underline">
                    {SUPPORT_EMAIL}
                  </a>
                </li>
                <li>
                  <Link href="/" className="hover:underline">
                    useproximity.org
                  </Link>
                </li>
              </ul>
            </div>
          </div>
        </div>
        <div className="mt-12 flex flex-col gap-2 border-t border-black/10 pt-6 text-xs text-black/60 sm:flex-row sm:items-center sm:justify-between">
          <p>
            {FOOTER.line} Questions: {SUPPORT_EMAIL}. {FOOTER.eho}.
          </p>
          <p>
            <Link href={`${BASE}/terms`} className="hover:underline">
              Terms
            </Link>
            {" | "}
            <Link href={`${BASE}/privacy`} className="hover:underline">
              Privacy
            </Link>
          </p>
        </div>
      </div>
    </footer>
  );
}
