/*
 * Broker disclosure and Equal Housing line at the foot of /landlords.
 */
import Image from "next/image";
import { LEGAL } from "@/components/landlords/content";

export default function LegalLine() {
  return (
    <section className="px-5 py-8 sm:px-8">
      <div className="mx-auto flex w-full max-w-6xl items-center gap-4 text-xs leading-5 text-black/60">
        <Image
          src="/assets/equal-housing-opportunity.png"
          alt="Equal Housing Opportunity"
          width={149}
          height={160}
          className="h-9 w-auto flex-none"
        />
        <p className="max-w-3xl">{LEGAL}</p>
      </div>
    </section>
  );
}

