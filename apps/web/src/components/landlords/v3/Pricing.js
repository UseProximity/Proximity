/*
 * Pricing: the three marketing fee tiers from the Marketing Services Agreement
 * (Section 7), and "If nobody signs, you pay $0". A worked example lives in
 * the FAQ (Ben, 2026-12-17). 25% applies from 10 months, so 20% covers 5 to 9.
 */
import Reveal from "@/components/landlords/v3/Reveal";

const TIERS = [
  { pct: "25%", lease: "Leases of 10+ months", min: "$300 minimum" },
  { pct: "20%", lease: "Leases of 5 to 9 months", min: "$240 minimum" },
  { pct: "15%", lease: "Leases under 5 months", min: "$180 minimum" },
];

const TERMS = [
  "Free to list",
  "No subscription",
  "No fee on renewals",
  "Non-exclusive",
  "Cancel with 90 days' notice",
];

export default function Pricing() {
  return (
    <section
      id="pricing"
      aria-labelledby="pricing-title"
      className="bg-white px-5 pt-8 sm:px-8 lg:px-10 lg:pt-10"
    >
      <div className="mx-auto max-w-[var(--lp-max,1200px)]">
        <Reveal>
          <p className="text-[13px] font-bold uppercase tracking-[0.12em] text-[#C0181E]">
            Pricing
          </p>
          <h2
            id="pricing-title"
            className="mt-3 text-[36px] font-extrabold leading-[1.05] tracking-[-0.035em] text-[#0A0A0A] sm:text-[46px] lg:text-[length:var(--lp-h2,56px)]"
          >
            Pay per signed lease.{" "}
            <span className="text-[#E82027]">No flat fees.</span>
          </h2>
          <p className="mt-4 max-w-[36rem] text-[17px] leading-[1.5] text-black/70 lg:text-[18px]">
            A one-time share of one month&apos;s rent, charged only when a
            student we introduced signs.
          </p>
        </Reveal>

        <ul className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-3 lg:mt-12 lg:gap-5">
          {TIERS.map((t, i) => (
            <Reveal
              as="li"
              key={t.pct}
              delay={i * 120}
              className={`flex items-center gap-5 rounded-3xl p-5 sm:flex-col sm:items-start sm:gap-0 sm:p-7 lg:p-9 ${i === 0 ? "bg-[#E82027] text-white" : "bg-[#FDECEC] text-[#0A0A0A]"}`}
            >
              <p className="w-[112px] shrink-0 text-[48px] font-extrabold leading-none tracking-[-0.05em] sm:order-2 sm:mt-4 sm:w-auto sm:text-[64px] lg:text-[80px]">
                {t.pct}
              </p>
              <div className="sm:contents">
                <p
                  className={`text-[15px] font-bold sm:order-1 ${i === 0 ? "text-white/85" : "text-[#C0181E]"}`}
                >
                  {t.lease}
                </p>
                <p
                  className={`mt-1 text-[15px] font-medium sm:order-3 sm:mt-3 sm:text-[16px] ${i === 0 ? "text-white" : "text-[#0A0A0A]"}`}
                >
                  of one month&apos;s rent
                </p>
                <p
                  className={`mt-0.5 text-[13px] sm:order-4 sm:mt-1 ${i === 0 ? "text-white/75" : "text-black/55"}`}
                >
                  {t.min}
                </p>
              </div>
            </Reveal>
          ))}
        </ul>

        <Reveal className="mt-8 flex flex-col gap-5 rounded-3xl lg:mt-12 bg-[#F7F7F7] p-7 sm:flex-row sm:items-center sm:justify-between lg:px-9">
          <p className="text-[24px] font-extrabold tracking-[-0.02em] text-[#0A0A0A] lg:text-[28px]">
            If nobody signs, you pay <span className="text-[#E82027]">$0</span>.
          </p>
          <ul className="flex flex-wrap gap-2">
            {TERMS.map((t) => (
              <li
                key={t}
                className="rounded-full bg-white px-3.5 py-1.5 text-[13px] font-semibold text-[#0A0A0A] ring-1 ring-black/[0.08]"
              >
                {t}
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}
