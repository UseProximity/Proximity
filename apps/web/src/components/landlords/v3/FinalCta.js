/*
 * The closing call to action: a big rounded red panel with a centered headline,
 * our logo outline behind it, and the same "Get listed free"
 * button as the hero.
 */
import GetListed from "@/components/landlords/v3/GetListed";
import LogoOutline from "@/components/landlords/v3/LogoOutline";
import Reveal from "@/components/landlords/v3/Reveal";

export default function FinalCta() {
  return (
    <section
      id="get-listed"
      aria-labelledby="final-cta-title"
      className="scroll-mt-28 bg-white px-5 pb-16 pt-8 sm:px-8 md:pb-24"
    >
      <Reveal
        variant="scale"
        className="relative mx-auto max-w-[var(--lp-max,1200px)] overflow-hidden rounded-[24px] bg-[#E82027] px-5 py-16 text-center text-white sm:px-10 md:rounded-[28px] md:py-24"
      >
        <LogoOutline className="pointer-events-none absolute -left-28 -top-36 hidden h-[620px] w-[620px] text-white/30 md:block" />
        <LogoOutline className="pointer-events-none absolute -bottom-32 -right-32 h-[300px] w-[300px] text-white/25 md:-bottom-48 md:-right-44 md:h-[680px] md:w-[680px]" />
        <div className="relative">
          <h2
            id="final-cta-title"
            className="mx-auto max-w-[760px] text-balance text-[34px] font-extrabold leading-[1.08] tracking-[-0.02em] sm:text-[44px] md:text-[56px]"
          >
            Your next tenant is already looking.
          </h2>
          <p className="mx-auto mt-4 max-w-[540px] text-pretty text-[17px] font-medium leading-[26px] md:text-lg">
            Free to list. If nobody signs, you pay $0.
          </p>
          <GetListed look="white" className="mt-9" />
        </div>
      </Reveal>
    </section>
  );
}
