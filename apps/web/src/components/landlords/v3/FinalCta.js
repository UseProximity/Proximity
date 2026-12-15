/*
 * The closing call to action: a big rounded red panel with a centered headline
 * (after DoorLoop's closing banner), and the full lead form in a white card that
 * overlaps the panel's bottom edge (after Guesty's message banner). Below it, a
 * small row for larger portfolios and for people who would rather call.
 */
import LeadForm from "@/components/landlords/LeadForm";
import { CONTACT } from "@/components/landlords/content";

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

function ArrowIcon() {
  return (
    <svg
      viewBox="0 0 21 9"
      fill="none"
      aria-hidden="true"
      className="h-[9px] w-[21px] transition-transform duration-[260ms] motion-reduce:transition-none [@media(hover:hover)]:group-hover:translate-x-1"
    >
      <path d="M1 4.5h18.5M16.5 1l3.5 3.5L16.5 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ContactLink({ href, external, lead, action }) {
  return (
    <a
      href={href}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className="group inline-flex items-center gap-2 rounded-full px-3 py-2 text-[15px] text-black/70 transition-colors duration-[260ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E82027] [@media(hover:hover)]:hover:text-[#0A0A0A]"
    >
      <span>{lead}</span>
      <span className="inline-flex items-center gap-1.5 font-semibold text-[#C0181E]">
        {action}
        <ArrowIcon />
      </span>
    </a>
  );
}

export default function FinalCta() {
  return (
    <section id="get-listed" aria-labelledby="get-listed-title" className="scroll-mt-28 bg-white px-5 pb-10 pt-16 sm:px-8 md:pb-14 md:pt-24">
      <div className="relative mx-auto max-w-[1200px]">
        {/* The red panel */}
        <div className="relative overflow-hidden rounded-[24px] bg-[#E82027] px-5 pb-[220px] pt-14 text-center text-white sm:px-10 md:rounded-[28px] md:pb-[240px] md:pt-[72px]">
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
              $0 until a student signs. Then one fee, once.
            </p>
          </div>
        </div>

        {/* Soft glow under the card, like DoorLoop's banner shadow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 mx-auto h-40 max-w-[760px] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(232,32,39,0.10),transparent_70%)] blur-2xl"
        />

        {/* The form card, overlapping the panel's bottom edge */}
        <div className="relative z-10 mx-0 -mt-[180px] max-w-[600px] rounded-2xl bg-white p-5 sm:mx-auto shadow-[0_30px_60px_-20px_rgba(10,10,10,0.25),0_8px_20px_-8px_rgba(10,10,10,0.10)] ring-1 ring-black/[0.06] sm:p-10 md:-mt-[196px]">
          <div className="mb-6 flex items-center justify-between gap-4 border-b border-black/[0.08] pb-5">
            <p className="text-balance text-xl font-extrabold tracking-[-0.01em] text-[#0A0A0A] md:text-2xl">Get your listing built.</p>
            <span className="inline-block shrink-0 rounded-full bg-[#FDECEC] px-3 py-1 text-xs font-bold uppercase tracking-wide text-[#C0181E]">
              100% free
            </span>
          </div>
          <LeadForm idPrefix="final" />
        </div>

        <div className="relative mt-8 flex flex-col items-center justify-center gap-1 sm:flex-row sm:gap-4">
          <ContactLink href={CONTACT.calendly} external lead="Managing 25+ units?" action="Book a call" />
          <span aria-hidden="true" className="hidden h-4 w-px bg-black/15 sm:block" />
          <ContactLink href={CONTACT.phoneHref} lead="Rather talk?" action={`Call or text ${CONTACT.phoneDisplay}`} />
        </div>
      </div>
    </section>
  );
}
