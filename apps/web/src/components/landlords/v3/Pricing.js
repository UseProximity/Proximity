/*
 * /landlords pricing: the money section.
 *
 * One white card: the answer in the headline, then Proximity's fee against a
 * typical leasing agent as two full-width bars (the only place the example fee
 * appears). Under it, one row of three tiles and the full fee schedule as fine
 * print. FinalCta stays the only solid red panel on the page.
 *
 * The third tile is the strongest live count that clears its threshold, so the
 * page never shows a small or missing number. With no live data it falls back to
 * a "1 fee" tile so all three values stay numbers.
 */
import { marketingFee } from "@/lib/landlords/fee";

const EXAMPLE_RENT = 1400;
const EXAMPLE_MONTHS = 12;
const AGENT_LOW = 700;
const AGENT_HIGH = 1400;

const usd = (n) => `$${Math.round(n).toLocaleString("en-US")}`;

// Live counts and the minimum each must reach before it is shown.
const LIVE = [
  { key: "listings", min: 50, label: "live listings near WashU" },
  { key: "reviews", min: 100, label: "student reviews" },
  { key: "conversations", min: 100, label: "student conversations" },
];

const FIXED = [
  { value: "$0", label: "to list or renew" },
  { value: "90", unit: "days", label: "notice to leave" },
];

const FALLBACK = { value: "1", label: "fee, only if a student we introduced signs" };

// The live count furthest above its threshold, or the fallback tile.
function strongestLive(stats) {
  let best = null;
  for (const { key, min, label } of LIVE) {
    const n = stats?.[key];
    if (typeof n !== "number" || !Number.isFinite(n) || n < min) continue;
    const score = n / min;
    if (!best || score > best.score) best = { score, value: n.toLocaleString("en-US"), label };
  }
  return best ? { value: best.value, label: best.label } : FALLBACK;
}

function Tile({ value, unit, label }) {
  return (
    <li className="flex min-h-[132px] flex-col justify-end rounded-2xl bg-[#FDECEC] p-5 sm:min-h-[176px] sm:p-6">
      <p className="whitespace-nowrap text-[44px] font-extrabold leading-none tracking-[-0.03em] text-[#E82027] tabular-nums">
        {value}
        {unit ? <span className="ml-1.5 text-[22px] font-bold tracking-[-0.01em] sm:text-2xl">{unit}</span> : null}
      </p>
      <p className="mt-2.5 text-[17px] font-semibold leading-snug tracking-[-0.01em] text-[#0A0A0A] sm:text-lg">{label}</p>
    </li>
  );
}

function Bar({ label, amount, children, accent }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <span className={`text-base font-bold ${accent ? "text-[#0A0A0A]" : "text-black/70"}`}>{label}</span>
        <span
          className={`whitespace-nowrap text-xl font-extrabold tracking-[-0.02em] tabular-nums sm:text-[28px] ${
            accent ? "text-[#E82027]" : "text-black/60"
          }`}
        >
          {amount}
        </span>
      </div>
      <div className="relative mt-3 h-4 overflow-hidden rounded-full bg-[#F7F7F7]">{children}</div>
    </div>
  );
}

// Proximity's one-time fee against a typical leasing agent, on one shared scale.
// The agent bar is solid to the low end of the range and hatched to the high end.
function CompareBars({ fee }) {
  const pct = (n) => `${Math.min(100, (n / AGENT_HIGH) * 100)}%`;
  return (
    <div className="space-y-7">
      <Bar label="Proximity" amount={usd(fee)} accent>
        <span
          className="absolute inset-y-0 left-0 rounded-full bg-[#E82027] motion-safe:transition-[width] motion-safe:duration-700"
          style={{ width: pct(fee) }}
        />
      </Bar>
      <Bar label="Leasing agent" amount={`${usd(AGENT_LOW)} to ${usd(AGENT_HIGH)}`}>
        <span className="absolute inset-y-0 left-0 rounded-l-full bg-black/25" style={{ width: pct(AGENT_LOW) }} />
        <span
          className="absolute inset-y-0 rounded-r-full bg-[repeating-linear-gradient(135deg,rgba(10,10,10,0.22)_0_5px,rgba(10,10,10,0.08)_5px_10px)]"
          style={{ left: pct(AGENT_LOW), width: pct(AGENT_HIGH - AGENT_LOW) }}
        />
      </Bar>
    </div>
  );
}

export default function Pricing({ stats }) {
  const fee = marketingFee(EXAMPLE_RENT, EXAMPLE_MONTHS);
  const tiles = [...FIXED, strongestLive(stats)];

  return (
    <section id="pricing" aria-labelledby="pricing-title" className="relative scroll-mt-28 bg-white py-12 lg:pb-20 lg:pt-10">
      <div className="relative mx-auto max-w-[1200px] px-5 sm:px-8 lg:px-10">
        <div className="rounded-2xl bg-white px-6 py-10 shadow-[0_30px_60px_-30px_rgba(192,24,30,0.35)] ring-1 ring-black/[0.06] sm:px-10 sm:py-12 lg:px-16 lg:py-16">
          <p className="text-[13px] font-bold uppercase leading-5 tracking-[0.08em] text-[#C0181E]">Pricing</p>
          <h2
            id="pricing-title"
            className="mt-3 max-w-[820px] text-[34px] font-extrabold leading-[1.1] tracking-[-0.03em] text-[#0A0A0A] sm:text-5xl sm:leading-[1.05]"
          >
            Agents charge up to a month. <br />
            <span className="text-[#E82027]">We charge once.</span>
          </h2>
          <p className="mt-4 text-base leading-6 text-black/70 sm:text-lg sm:leading-7">
            Only if a student we introduced signs.
          </p>

          <div className="mt-10 border-t border-black/10 pt-10 lg:mt-12 lg:pt-12">
            <CompareBars fee={fee} />
            <p className="mt-6 text-sm leading-6 text-black/60">
              Example: {usd(EXAMPLE_RENT)}/mo, {EXAMPLE_MONTHS}-month lease.
            </p>
          </div>
        </div>

        <ul className="mt-4 grid grid-cols-1 gap-3 sm:mt-6 sm:grid-cols-3 sm:gap-4">
          {tiles.map((t) => (
            <Tile key={t.label} {...t} />
          ))}
        </ul>
        <p className="mt-6 max-w-[860px] text-sm leading-6 text-black/70">
          One-time marketing fee when a student we introduced signs: 25% of one month&apos;s base rent for leases of
          10+ months ($300 min), 20% for 5 to 9 months ($240 min), 15% under 5 months ($180 min). No fee on renewals.
          Card or bank processing fee added to the invoice.
        </p>
      </div>
    </section>
  );
}
