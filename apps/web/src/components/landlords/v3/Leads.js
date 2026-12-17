/*
 * Qualified leads: the reason to list. Monthly demand, how Find Your Place
 * matches students to a unit before they message, and Proxy taking the
 * questions the listing already answers. Ben 2026-12-17: matchmaking first,
 * Proxy second; this sits right under the hero.
 *
 * The five questions match packages/shared/src/findYourPlace (group, budget,
 * lease, move-in, commute). Landlords see only the message, the unit, and the
 * student's school and class year, so the cards never imply more.
 */
import { FiltersMock, InquiryMock } from "@/components/landlords/v3/LeadsParts";

const FACTS = [
  { value: "1,700+", line: "students search Proximity every month, at WashU, SLU and their medical schools" },
  { value: "5", line: "questions they answer before we match them: budget, move-in, lease length, group size, walk to campus" },
  { value: "24/7", line: "Proxy answers the basic questions your listing already covers" },
];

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
    title: "No repeat questions",
    line: "Proxy answers rent, dates, utilities and parking from your listing, day or night. Anything it can't answer comes to you.",
    tint: "bg-gradient-to-br from-[#FDECEC] via-[#FEF3F3] to-[#FFF9F9]",
    Mock: InquiryMock,
  },
];

function Card({ eyebrow, title, line, tint, Mock }) {
  return (
    <article className="flex flex-col">
      <div
        className={`relative aspect-[6/5] w-full overflow-hidden rounded-3xl sm:aspect-[29/20] ${tint}`}
        aria-hidden="true"
      >
        <div className="absolute left-1/2 top-1/2 h-[340px] w-[480px] -translate-x-1/2 -translate-y-1/2 scale-[0.68] min-[420px]:scale-75 sm:scale-100 lg:scale-[0.84] xl:scale-100">
          <Mock />
        </div>
      </div>
      <div className="mt-6 sm:pr-8">
        <p className="text-[13px] font-bold uppercase tracking-[0.12em] text-[#C0181E]">{eyebrow}</p>
        <h3 className="mt-2 text-2xl font-extrabold leading-[1.15] tracking-tight text-[#0A0A0A] sm:text-[2rem]">
          {title}
        </h3>
        <p className="mt-2 text-base leading-relaxed text-black/70 sm:text-lg">{line}</p>
      </div>
    </article>
  );
}

export default function Leads() {
  return (
    <section id="leads" aria-labelledby="leads-title" className="bg-white px-6 pb-16 pt-16 sm:px-10 lg:pb-24 lg:pt-24 xl:px-0">
      <div className="mx-auto w-full max-w-[75rem]">
        <p className="text-[13px] font-bold uppercase tracking-[0.12em] text-[#C0181E]">Qualified leads</p>
        <h2
          id="leads-title"
          className="mt-3 max-w-[46rem] text-[36px] font-extrabold leading-[1.05] tracking-[-0.035em] text-[#0A0A0A] lg:text-[56px]"
        >
          Students who already fit.
          <br />
          <span className="text-[#E82027]">Ready to tour.</span>
        </h2>

        <dl className="mt-10 grid grid-cols-1 divide-y divide-black/10 border-y border-black/10 sm:grid-cols-3 sm:divide-x sm:divide-y-0 lg:mt-14">
          {FACTS.map((f) => (
            <div key={f.value} className="py-6 sm:px-6 sm:py-8 sm:first:pl-0 lg:px-8">
              <dt className="text-[44px] font-extrabold leading-none tracking-[-0.04em] text-[#E82027] lg:text-[56px]">{f.value}</dt>
              <dd className="mt-3 max-w-[22rem] text-[15px] leading-snug text-black/70 lg:text-[16px]">{f.line}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-14 grid grid-cols-1 gap-x-10 gap-y-14 lg:mt-16 lg:grid-cols-2">
          {CARDS.map((c) => (
            <Card key={c.title} {...c} />
          ))}
        </div>

        <p className="mt-6 text-[12px] text-black/60">Names, messages and listing details shown are examples.</p>
      </div>
    </section>
  );
}
