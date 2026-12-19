/*
 * Qualified leads: the reason to list. How Find Your Place
 * matches students to a unit before they message, and Proxy taking the
 * questions the listing already answers. Ben 2026-12-17: matchmaking first,
 * Proxy second; this sits right under the hero.
 *
 * The five questions match packages/shared/src/findYourPlace (group, budget,
 * lease, move-in, commute). Landlords see only the message, the unit, and the
 * student's school and class year, so the cards never imply more.
 */
import { FiltersMock, InquiryMock } from "@/components/landlords/v3/LeadsParts";
import Reveal from "@/components/landlords/v3/Reveal";

const CARDS = [
  {
    eyebrow: "Matchmaking",
    title: "Matched before they message",
    line: "Students tell us what they need. We show them the few places that fit. If yours is one, they already know the rent, the dates and the walk.",
    tint: "bg-gradient-to-b from-[#FFF7F7] via-[#FDECEC] to-[#FBE1E1]",
    Mock: FiltersMock,
  },
  {
    eyebrow: "Proxy",
    title: "Your own leasing agent, 24/7",
    line: "Proxy learns your property from your listings, your website and any files you add, and answers students day or night. A new question comes to you once. Answer it and Proxy remembers it for every student after.",
    tint: "bg-gradient-to-br from-[#FDECEC] via-[#FEF3F3] to-[#FFF9F9]",
    Mock: InquiryMock,
  },
];

function Card({ eyebrow, title, line, tint, Mock, delay }) {
  return (
    <Reveal as="article" delay={delay} className="flex flex-col">
      <div
        className={`relative aspect-[6/5] w-full overflow-hidden rounded-3xl sm:aspect-[29/20] ${tint}`}
        aria-hidden="true"
      >
        <div className="absolute left-1/2 top-1/2 h-[340px] w-[480px] -translate-x-1/2 -translate-y-1/2 scale-[0.68] min-[420px]:scale-75 sm:scale-100 lg:scale-[0.84] xl:scale-[var(--lp-mock,1)]">
          <Mock />
        </div>
      </div>
      <div className="mt-6 sm:pr-8">
        <p className="text-[13px] font-bold uppercase tracking-[0.12em] text-[#C0181E]">
          {eyebrow}
        </p>
        <h3 className="mt-2 text-2xl font-extrabold leading-[1.15] tracking-tight text-[#0A0A0A] sm:text-[2rem]">
          {title}
        </h3>
        <p className="mt-2 text-base leading-relaxed text-black/70 sm:text-lg">
          {line}
        </p>
      </div>
    </Reveal>
  );
}

export default function Leads() {
  return (
    <section
      id="leads"
      aria-labelledby="leads-title"
      className="bg-white px-6 pb-16 pt-16 sm:px-10 lg:pb-24 lg:pt-24 xl:px-0"
    >
      <div className="mx-auto w-full max-w-[var(--lp-max,1200px)]">
        <Reveal>
          <p className="text-[13px] font-bold uppercase tracking-[0.12em] text-[#C0181E]">
            Qualified leads
          </p>
          <h2
            id="leads-title"
            className="mt-3 max-w-[var(--lp-leads-h2,46rem)] text-[36px] font-extrabold leading-[1.05] tracking-[-0.035em] text-[#0A0A0A] lg:text-[length:var(--lp-h2,56px)]"
          >
            Students who already fit.
            <br />
            <span className="text-[#E82027]">Ready to tour.</span>
          </h2>
        </Reveal>

        <div className="mt-12 grid grid-cols-1 gap-x-10 gap-y-14 lg:mt-14 lg:grid-cols-2">
          {CARDS.map((c, i) => (
            <Card key={c.title} delay={i * 150} {...c} />
          ))}
        </div>
      </div>
    </section>
  );
}
