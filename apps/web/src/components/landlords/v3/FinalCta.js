/*
 * The closing call to action: a big rounded red panel with a centered headline
 * (after DoorLoop's closing banner) and the same single "Get listed free"
 * button as the hero.
 */
import GetListed from "@/components/landlords/v3/GetListed";

// Our own crosshair motif, drawn large and faint behind the headline. Static on purpose.
function Crosshair({ className = "" }) {
  return (
    <svg viewBox="0 0 400 400" fill="none" aria-hidden="true" className={className}>
      <g stroke="currentColor" strokeWidth="28">
        <circle cx="200" cy="200" r="150" />
        <circle cx="200" cy="200" r="70" />
      </g>
      <g stroke="currentColor" strokeWidth="28" strokeLinecap="round">
        <path d="M200 14v86M200 300v86M14 200h86M300 200h86" />
      </g>
    </svg>
  );
}

export default function FinalCta() {
  return (
    <section id="get-listed" aria-labelledby="get-listed-title" className="scroll-mt-28 bg-white px-5 pb-16 pt-8 sm:px-8 md:pb-24">
      <div className="relative mx-auto max-w-[1200px] overflow-hidden rounded-[24px] bg-[#E82027] px-5 py-16 text-center text-white sm:px-10 md:rounded-[28px] md:py-24">
        <Crosshair className="pointer-events-none absolute -left-24 -top-28 h-[420px] w-[420px] text-[#C0181E]/45 md:-left-16 md:h-[520px] md:w-[520px]" />
        <Crosshair className="pointer-events-none absolute -bottom-40 -right-32 h-[460px] w-[460px] text-white/[0.07] md:-right-20 md:h-[600px] md:w-[600px]" />
        <div className="relative">
          <h2
            id="get-listed-title"
            className="mx-auto max-w-[760px] text-balance text-[34px] font-extrabold leading-[1.08] tracking-[-0.02em] sm:text-[44px] md:text-[56px]"
          >
            Your next tenant is already looking.
          </h2>
          <p className="mx-auto mt-4 max-w-[540px] text-pretty text-[17px] font-medium leading-[26px] md:text-lg">
            Free to list. If nobody signs, you pay $0.
          </p>
          <GetListed look="white" className="mt-9" />
        </div>
      </div>
    </section>
  );
}
