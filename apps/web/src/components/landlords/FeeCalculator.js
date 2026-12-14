"use client";
/*
 * "The math" on /landlords: pick a rent and a lease length, see one empty
 * month, a leasing agent's typical fee and Proximity's marketing fee side by
 * side. The server renders the default ($1,400, 12 months) so crawlers read a
 * complete worked example.
 */
import { useId, useState } from "react";
import { marketingFee, tierFor } from "@/lib/landlords/fee";

const usd = (n) => `$${Math.round(n).toLocaleString("en-US")}`;

const LEASES = [
  { months: 12, label: "12 months" },
  { months: 10, label: "10 months (school year)" },
  { months: 6, label: "6 months" },
  { months: 4, label: "Semester (4 months)" },
];

function Bar({ label, value, max, note, highlight = false }) {
  const width = Math.max(4, Math.round((value / max) * 100));
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <p className={`text-sm font-semibold ${highlight ? "text-[#E82027]" : "text-[#0A0A0A]"}`}>{label}</p>
        <p className={`text-2xl font-extrabold tabular-nums md:text-3xl ${highlight ? "text-[#E82027]" : "text-[#0A0A0A]"}`}>{note}</p>
      </div>
      <div className="mt-2 h-3 w-full rounded-full bg-black/[0.06]">
        <div
          className={`h-3 rounded-full transition-[width] duration-500 ${highlight ? "bg-[#E82027]" : "bg-[#0A0A0A]"}`}
          style={{ width: `${width}%` }}
        />
      </div>
    </div>
  );
}

export default function FeeCalculator() {
  const [rent, setRent] = useState(1400);
  const [months, setMonths] = useState(12);
  const ids = useId();

  const fee = marketingFee(rent, months);
  const tier = tierFor(months);
  const leaseValue = rent * months;
  const agentLow = rent * 0.5;
  const agentHigh = rent;
  const max = Math.max(rent, agentHigh, fee);
  const pct = leaseValue > 0 ? (fee / leaseValue) * 100 : 0;

  return (
    <div className="grid gap-8 rounded-3xl bg-white p-6 shadow-sm ring-1 ring-black/5 md:grid-cols-[1fr_1.3fr] md:p-10">
      <div className="space-y-6">
        <div>
          <label htmlFor={`${ids}-rent`} className="block text-sm font-semibold text-[#0A0A0A]">
            Monthly rent
          </label>
          <p className="mt-1 text-4xl font-extrabold tabular-nums text-[#0A0A0A]">{usd(rent)}</p>
          <input
            id={`${ids}-rent`}
            type="range"
            min={600}
            max={4000}
            step={50}
            value={rent}
            onChange={(e) => setRent(Number(e.target.value))}
            className="mt-3 w-full accent-[#E82027]"
          />
          <div className="flex justify-between text-xs text-black/45">
            <span>$600</span>
            <span>$4,000</span>
          </div>
        </div>
        <div>
          <label htmlFor={`${ids}-lease`} className="block text-sm font-semibold text-[#0A0A0A]">
            Lease length
          </label>
          <select
            id={`${ids}-lease`}
            value={months}
            onChange={(e) => setMonths(Number(e.target.value))}
            className="mt-2 h-12 w-full rounded-lg border border-black/15 bg-white px-4 text-base focus:border-[#E82027] focus:outline-none focus:ring-1 focus:ring-[#E82027]"
          >
            {LEASES.map((l) => (
              <option key={l.months} value={l.months}>
                {l.label}
              </option>
            ))}
          </select>
        </div>
        <div className="rounded-2xl bg-[#0A0A0A] p-5 text-white">
          <p className="text-sm text-white/70">Lease value</p>
          <p className="text-3xl font-extrabold tabular-nums">{usd(leaseValue)}</p>
          <p className="mt-3 text-sm leading-6 text-white/80">
            Our fee is <strong className="text-white">{pct.toFixed(1)}%</strong> of it, paid once, only after a student
            we introduced signs. {Math.round(tier.rate * 100)}% of one month&apos;s rent, {usd(tier.minimum)} minimum.
          </p>
        </div>
      </div>
      <div className="flex flex-col justify-center gap-7" aria-live="polite">
        <Bar label="One empty month" value={rent} max={max} note={usd(rent)} />
        <Bar
          label="Typical St. Louis leasing agent"
          value={(agentLow + agentHigh) / 2}
          max={max}
          note={`${usd(agentLow)} to ${usd(agentHigh)}`}
        />
        <Bar label="Proximity, only if they sign" value={fee} max={max} note={usd(fee)} highlight />
        <p className="text-sm font-semibold text-[#0A0A0A]">
          If nobody signs, you pay <span className="text-[#E82027]">$0</span>.
        </p>
      </div>
    </div>
  );
}
