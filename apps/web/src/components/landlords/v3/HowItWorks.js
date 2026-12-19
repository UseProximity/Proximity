/*
 * How it works: four stops on a timeline driving a card slider, each card with
 * a small UI mock drawn in Tailwind. Structure, spacing and motion follow the
 * Guesty Unified Inbox "feature slider timeline" block, in Proximity's brand.
 *
 * Every name, unit and message in the mocks is an example and is captioned so.
 */
import Image from "next/image";
import StepSlider from "@/components/landlords/v3/HowItWorksParts";
import Reveal from "@/components/landlords/v3/Reveal";

const RENT = 1400;
const money = (n) => `$${n.toLocaleString("en-US")}`;

// Mock pieces rise in the first time their card scrolls into view (see StepSlider).
const RISE =
  "motion-safe:transition-[opacity,transform] motion-safe:duration-500 motion-safe:ease-out group-data-[seen=false]/card:translate-y-3 group-data-[seen=false]/card:opacity-0";

function Panel({ children, className = "" }) {
  return (
    <div
      className={`rounded-[10px] bg-white p-4 shadow-[0_1px_2px_rgba(10,10,10,0.06)] ring-1 ring-black/[0.06] lg:p-5 ${className}`}
    >
      {children}
    </div>
  );
}

function AddressMock() {
  return (
    <>
      <Panel className={RISE}>
        <p className="text-[13px] font-bold text-[#0A0A0A]">
          Link to any listing of yours
        </p>
        <div className="mt-3 flex items-center gap-2 rounded-lg bg-[#F7F7F7] py-1.5 pl-3 pr-1.5 ring-1 ring-black/10">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="h-4 w-4 shrink-0 text-black/60"
          >
            <path
              d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
          <span className="min-w-0 flex-1 truncate text-[13px] text-[#0A0A0A] lg:text-[14px]">
            yourwebsite.com/2-bed-unit
            <span className="ml-px inline-block h-[15px] w-px translate-y-[3px] bg-[#0A0A0A] motion-safe:animate-pulse" />
          </span>
          <span className="shrink-0 rounded-md bg-[#E82027] px-3 py-1.5 text-[12px] font-bold text-white">
            Import
          </span>
        </div>
      </Panel>
      <div
        className={`mt-3 flex flex-wrap items-center gap-1.5 delay-150 ${RISE}`}
      >
        <span className="mr-1 text-[12px] text-black/60">Paste one from</span>
        {["Zillow", "Apartments.com", "Furnished Finder", "Your site"].map(
          (t) => (
            <span
              key={t}
              className="rounded-full bg-white px-2.5 py-1 text-[12px] font-semibold text-[#0A0A0A] ring-1 ring-black/10"
            >
              {t}
            </span>
          ),
        )}
      </div>
      <Panel className={`mt-4 !py-2 delay-300 lg:!py-2.5 ${RISE}`}>
        <p className="py-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-black/60">
          Imported
        </p>
        {[
          ["2 bed, Unit 2", "Zillow"],
          ["Studio, Unit 4", "Apartments.com"],
        ].map(([unit, from]) => (
          <div
            key={unit}
            className="flex items-center justify-between gap-3 border-t border-black/[0.06] py-2"
          >
            <div className="min-w-0">
              <p className="truncate text-[13px] font-bold text-[#0A0A0A]">
                {unit}
              </p>
              <p className="text-[11px] text-black/60">From {from}</p>
            </div>
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[#E82027]">
              <svg
                viewBox="0 0 16 16"
                className="size-3 text-white"
                aria-hidden="true"
              >
                <path
                  d="M3.5 8.5l3 3 6-7"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
          </div>
        ))}
      </Panel>
    </>
  );
}

function ListingMock() {
  return (
    <>
      <Panel className={`flex gap-3 lg:gap-4 ${RISE}`}>
        <div className="relative aspect-[4/5] w-[34%] shrink-0 overflow-hidden rounded-md">
          <Image
            src="/landlords/living-room.jpg"
            alt=""
            fill
            sizes="(min-width: 1024px) 170px, 110px"
            className="object-cover"
          />
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="self-start rounded-full bg-[#FDECEC] px-2 py-0.5 text-[11px] font-bold text-[#C0181E]">
            Draft. Waiting on you
          </span>
          <p className="mt-2 text-[14px] font-extrabold leading-tight tracking-tight text-[#0A0A0A] lg:text-[16px]">
            2 bed, 1 bath
          </p>
          <p className="mt-0.5 text-[12px] leading-4 text-black/60 lg:text-[13px]">
            {money(RENT)}/mo · 8 min walk
          </p>
          <div className="mt-2 hidden space-y-1.5 sm:block">
            <span className="block h-1.5 w-full rounded-full bg-black/[0.07]" />
            <span className="block h-1.5 w-4/5 rounded-full bg-black/[0.07]" />
          </div>
          <div className={`mt-auto flex gap-1.5 pt-3 delay-200 ${RISE}`}>
            <span className="rounded-md bg-[#E82027] px-3 py-1.5 text-[12px] font-bold text-white">
              Approve
            </span>
            <span className="rounded-md px-3 py-1.5 text-[12px] font-bold text-[#0A0A0A] ring-1 ring-black/15">
              Edit
            </span>
          </div>
        </div>
      </Panel>
    </>
  );
}

function Bubble({ from, children, className = "" }) {
  const proxy = from === "proxy";
  return (
    <div
      className={`flex ${proxy ? "justify-end" : "justify-start"} ${RISE} ${className}`}
    >
      <div
        className={`max-w-[85%] px-3 py-2 text-[13px] leading-[1.4] text-[#0A0A0A] ${proxy ? "rounded-[12px_12px_4px_12px] bg-[#FDECEC]" : "rounded-[12px_12px_12px_4px] bg-[#F7F7F7]"}`}
      >
        {proxy && (
          <p className="mb-0.5 text-[11px] font-bold text-[#C0181E]">Proxy</p>
        )}
        {children}
      </div>
    </div>
  );
}

function ConversationMock() {
  return (
    <Panel className={`!p-0 ${RISE}`}>
      <div className="flex items-center gap-2.5 border-b border-black/[0.06] px-4 py-3 lg:px-5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0A0A0A] text-[11px] font-bold text-white">
          AK
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-bold leading-4 text-[#0A0A0A]">
            Alex K.
          </p>
          <p className="truncate text-[11px] leading-4 text-black/60">
            SLU · Class of 2027 · 2 bed, Unit 2
          </p>
        </div>
      </div>
      <div className="space-y-2 px-4 py-3 lg:px-5 lg:py-4">
        <Bubble from="student">Is parking included?</Bubble>
        <Bubble from="proxy" className="delay-150">
          Yes, one off-street spot per unit. Would you like to tour the
          property?
        </Bubble>
        <Bubble from="student" className="delay-300">
          Yes! Saturday afternoon?
        </Bubble>
        <div className={`flex justify-center pt-1 delay-500 ${RISE}`}>
          <span className="rounded-full bg-[#E82027] px-3 py-1 text-[12px] font-bold text-white">
            Tour request sent to you
          </span>
        </div>
      </div>
    </Panel>
  );
}

// Two bars, one per lease year (Ben, 2026-12-18: less text, no dollar
// figure). The fee is the thin red sliver at the start of the first lease
// (25% of 1 of 12 months, about 2%); the renewal bar has none.
function LeaseBar({ label, value, fee, className = "" }) {
  return (
    <div className={className}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[13px] font-bold text-[#0A0A0A] lg:text-[14px]">
          {label}
        </p>
        <p
          className={`text-[13px] font-extrabold lg:text-[14px] ${fee ? "text-[#E82027]" : "text-[#0A0A0A]"}`}
        >
          {value}
        </p>
      </div>
      <div className="relative mt-2 h-7 overflow-hidden rounded-lg bg-[#FDECEC] ring-1 ring-black/[0.05] lg:h-8">
        <span
          aria-hidden="true"
          className="absolute inset-0 bg-[repeating-linear-gradient(to_right,transparent_0,transparent_calc(100%/12-1px),rgba(10,10,10,0.08)_calc(100%/12-1px),rgba(10,10,10,0.08)_calc(100%/12))]"
        />
        {fee && (
          <span className="absolute inset-y-0 left-0 w-[3%] min-w-[8px] origin-left bg-[#E82027] motion-safe:transition-transform motion-safe:delay-500 motion-safe:duration-700 group-data-[seen=false]/card:scale-x-0" />
        )}
      </div>
    </div>
  );
}

function FeeMock() {
  return (
    <Panel className={RISE}>
      <LeaseBar label="First lease" value="One fee, at signing" fee />
      <LeaseBar
        label="Renewal"
        value="$0"
        className={`mt-5 delay-150 ${RISE}`}
      />
    </Panel>
  );
}

const STEPS = [
  {
    label: "Paste your link",
    sub: "Any existing listing or your website",
    title: "Import your existing listings.",
    mock: <AddressMock />,
  },
  {
    label: "We build it",
    sub: "You approve before it goes live",
    title: "We write the listing.",
    mock: <ListingMock />,
  },
  {
    label: "Students reach out",
    sub: "Matched on budget and dates",
    title: "High-intent leads.",
    mock: <ConversationMock />,
  },
  {
    label: "Pay per lease",
    sub: "Only when a student signs",
    title: "One fee. Only on a lease.",
    mock: <FeeMock />,
  },
];

export default function HowItWorks() {
  return (
    <section
      id="how-it-works"
      aria-labelledby="how-it-works-title"
      className="relative overflow-hidden bg-white pb-12 pt-4 lg:pb-16 lg:pt-6"
    >
      <div className="mx-auto max-w-[var(--lp-max,1200px)] px-5 sm:px-8 lg:px-10 xl:px-0">
        <Reveal>
          <h2
            id="how-it-works-title"
            className="text-[44px] font-extrabold leading-[1.02] tracking-[-0.04em] text-[#0A0A0A] sm:text-[60px] lg:text-[length:var(--lp-hiw,80px)]"
          >
            How it works
          </h2>
        </Reveal>
      </div>
      <Reveal delay={120}>
        <StepSlider steps={STEPS} />
      </Reveal>
    </section>
  );
}
