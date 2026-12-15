/*
 * Leads: what happens once a student finds the listing. Left eyebrow, two-tone
 * heading and one line with the CTA pill on the right, then one row of two tinted
 * cards, each carrying a drawn UI mock (v3/LeadsParts.js) with a title and one line below.
 * Layout follows a 1200px container, 64px/40px grid gaps, 24px card radius and
 * a 580x400 mock area at desktop.
 */
import { FiltersMock, InquiryMock } from "@/components/landlords/v3/LeadsParts";

const CARDS = [
  {
    title: "Never miss a student",
    line: "Proxy answers rent, dates and parking. Tours come to you.",
    tint: "bg-gradient-to-br from-[#FDECEC] via-[#FEF3F3] to-[#FFF9F9]",
    Mock: InquiryMock,
  },
  {
    title: "They filter first",
    line: "Budget, move-in, lease length, walk time. Set before they message you.",
    tint: "bg-gradient-to-b from-[#FFF7F7] via-[#FDECEC] to-[#FBE1E1]",
    Mock: FiltersMock,
  },
];

function Card({ title, line, tint, Mock }) {
  return (
    <article className="group flex flex-col">
      <div
        className={`relative aspect-[6/5] w-full overflow-hidden rounded-3xl sm:aspect-[29/20] ${tint}`}
        aria-hidden="true"
      >
        <div className="absolute left-1/2 top-1/2 h-[340px] w-[480px] -translate-x-1/2 -translate-y-1/2 scale-[0.68] min-[420px]:scale-75 sm:scale-100 lg:scale-[0.84] xl:scale-100">
          <Mock />
        </div>
      </div>
      <div className="mt-6 pr-0 sm:pr-8">
        <h3 className="text-2xl font-extrabold leading-[1.15] tracking-tight text-[#0A0A0A] sm:text-[2rem]">
          {title}
        </h3>
        <p className="mt-2 text-base leading-relaxed text-black/70 sm:text-lg">{line}</p>
      </div>
    </article>
  );
}

export default function Leads() {
  return (
    <section
      id="leads"
      aria-labelledby="leads-title"
      className="bg-white px-6 pb-12 pt-16 sm:px-10 lg:pb-16 lg:pt-24 xl:px-0"
    >
      <div className="mx-auto w-full max-w-[75rem]">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-[46rem]">
            <p className="text-[13px] font-bold uppercase tracking-[0.12em] text-[#C0181E]">Inquiries</p>
            <h2
              id="leads-title"
              className="mt-3 text-[36px] font-extrabold leading-[1.05] tracking-[-0.035em] text-[#0A0A0A] lg:text-[56px]"
            >
              Answers at 2am.
              <br />
              <span className="text-[#E82027]">Without you.</span>
            </h2>
          </div>
          <a
            href="#get-listed"
            className="inline-flex w-fit shrink-0 items-center gap-2 rounded-full bg-[#E82027] px-7 py-3.5 text-[17px] font-bold text-white outline-none transition-colors duration-300 focus-visible:ring-2 focus-visible:ring-[#E82027] focus-visible:ring-offset-2 lg:mb-2 [@media(hover:hover)]:hover:bg-[#C0181E]"
          >
            Get listed free
            <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
              <path d="M3 8h10M9 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </a>
        </div>

        <div className="mt-14 grid grid-cols-1 gap-x-10 gap-y-14 sm:mt-16 lg:grid-cols-2 lg:gap-y-16">
          {CARDS.map((c) => (
            <Card key={c.title} {...c} />
          ))}
        </div>

        <p className="mt-6 text-left text-[12px] text-black/60">
          Names, messages and listing details shown are examples.
        </p>
      </div>
    </section>
  );
}
