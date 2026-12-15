/*
 * How it works: four stops on a timeline driving a card slider, each card with
 * a small UI mock drawn in Tailwind. Structure, spacing and motion follow the
 * Guesty Unified Inbox "feature slider timeline" block, in Proximity's brand.
 *
 * Every name, unit and message in the mocks is an example and is captioned so.
 */
import Image from "next/image";
import { marketingFee } from "@/lib/landlords/fee";
import StepSlider from "@/components/landlords/v3/HowItWorksParts";

const RENT = 1400;
const MONTHS = 12;
const money = (n) => `$${n.toLocaleString("en-US")}`;

// Mock pieces rise in the first time their card scrolls into view (see StepSlider).
const RISE =
  "motion-safe:transition-[opacity,transform] motion-safe:duration-500 motion-safe:ease-out group-data-[seen=false]/card:translate-y-3 group-data-[seen=false]/card:opacity-0";

function Panel({ children, className = "" }) {
  return (
    <div className={`rounded-[10px] bg-white p-4 shadow-[0_1px_2px_rgba(10,10,10,0.06)] ring-1 ring-black/[0.06] lg:p-5 ${className}`}>
      {children}
    </div>
  );
}

function Caption({ children }) {
  return <p className="mt-3 text-[12px] leading-4 text-black/60">{children}</p>;
}

function AddressMock() {
  return (
    <>
      <Panel className={RISE}>
        <p className="text-[13px] font-bold text-[#0A0A0A]">Where is the place?</p>
        <div className="mt-3 flex items-center gap-2 rounded-lg bg-[#F7F7F7] py-1.5 pl-3 pr-1.5 ring-1 ring-black/10">
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="h-4 w-4 shrink-0 text-black/60">
            <path
              d="M12 21s-7-6.2-7-11.5a7 7 0 1114 0C19 14.8 12 21 12 21z"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <circle cx="12" cy="9.5" r="2.5" stroke="currentColor" strokeWidth="1.8" />
          </svg>
          <span className="min-w-0 flex-1 truncate text-[13px] text-[#0A0A0A] lg:text-[14px]">
            1234 Example Ave, St. Louis
            <span className="ml-px inline-block h-[15px] w-px translate-y-[3px] bg-[#0A0A0A] motion-safe:animate-pulse" />
          </span>
          <span className="shrink-0 rounded-md bg-[#E82027] px-3 py-1.5 text-[12px] font-bold text-white">Send</span>
        </div>
      </Panel>
      <div className={`mt-3 flex flex-wrap items-center gap-1.5 delay-150 ${RISE}`}>
        <span className="mr-1 text-[12px] text-black/60">Or paste a link from</span>
        {["Zillow", "AppFolio", "Your site"].map((t) => (
          <span key={t} className="rounded-full bg-white px-2.5 py-1 text-[12px] font-semibold text-[#0A0A0A] ring-1 ring-black/10">
            {t}
          </span>
        ))}
      </div>
      <Caption>Example address</Caption>
    </>
  );
}

function ListingMock() {
  return (
    <>
      <Panel className={`flex gap-3 lg:gap-4 ${RISE}`}>
        <div className="relative aspect-[4/5] w-[34%] shrink-0 overflow-hidden rounded-md">
          <Image src="/landlords/living-room.jpg" alt="" fill sizes="(min-width: 1024px) 170px, 110px" className="object-cover" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="self-start rounded-full bg-[#FDECEC] px-2 py-0.5 text-[11px] font-bold text-[#C0181E]">
            Draft. Waiting on you
          </span>
          <p className="mt-2 text-[14px] font-extrabold leading-tight tracking-tight text-[#0A0A0A] lg:text-[16px]">2 bed, 1 bath</p>
          <p className="mt-0.5 text-[12px] leading-4 text-black/60 lg:text-[13px]">{money(RENT)}/mo · 8 min walk</p>
          <div className="mt-2 hidden space-y-1.5 sm:block">
            <span className="block h-1.5 w-full rounded-full bg-black/[0.07]" />
            <span className="block h-1.5 w-4/5 rounded-full bg-black/[0.07]" />
          </div>
          <div className={`mt-auto flex gap-1.5 pt-3 delay-200 ${RISE}`}>
            <span className="rounded-md bg-[#E82027] px-3 py-1.5 text-[12px] font-bold text-white">Approve</span>
            <span className="rounded-md px-3 py-1.5 text-[12px] font-bold text-[#0A0A0A] ring-1 ring-black/15">Edit</span>
          </div>
        </div>
      </Panel>
      <Caption>Example listing draft</Caption>
    </>
  );
}

function InquiryMock() {
  return (
    <>
      <Panel className={`!p-0 ${RISE}`}>
        <div className="flex items-center gap-2.5 border-b border-black/[0.06] px-4 py-3 lg:px-5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0A0A0A] text-[11px] font-bold text-white">
            AK
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-bold leading-4 text-[#0A0A0A]">Example student</p>
            <p className="truncate text-[11px] leading-4 text-black/60">WashU · Class of 2028</p>
          </div>
          <span className="shrink-0 rounded-full bg-[#FDECEC] px-2 py-0.5 text-[11px] font-bold text-[#C0181E]">Tour request</span>
        </div>
        <div className="px-4 py-3 lg:px-5 lg:py-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-black/60">2 bed, Unit 2</p>
          <p className={`mt-1.5 rounded-[12px_12px_12px_4px] bg-[#F7F7F7] px-3 py-2 text-[13px] leading-[1.4] text-[#0A0A0A] delay-150 ${RISE}`}>
            Hi! Is this still open for fall? Could I see it Thursday?
          </p>
        </div>
      </Panel>
      <Caption>Example inquiry</Caption>
    </>
  );
}

function FeeMock() {
  const fee = marketingFee(RENT, MONTHS);
  return (
    <>
      <Panel className={RISE}>
        <dl className="space-y-2 text-[13px]">
          <div className="flex justify-between">
            <dt className="text-black/60">Rent</dt>
            <dd className="font-semibold tabular-nums text-[#0A0A0A]">{money(RENT)}/mo</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-black/60">Lease</dt>
            <dd className="font-semibold tabular-nums text-[#0A0A0A]">{MONTHS} months</dd>
          </div>
        </dl>
        <div className={`mt-3 flex items-end justify-between border-t border-dashed border-black/15 pt-3 delay-150 ${RISE}`}>
          <div>
            <p className="text-[13px] font-bold text-[#0A0A0A]">Marketing fee</p>
            <p className="text-[11px] text-black/60">Once. When the lease is signed.</p>
          </div>
          <p className="text-[30px] font-extrabold leading-none tracking-[-0.03em] text-[#E82027] tabular-nums lg:text-[36px]">
            {money(fee)}
          </p>
        </div>
      </Panel>
      <div className={`mt-2.5 flex items-center justify-between rounded-[10px] bg-white/70 px-4 py-2.5 ring-1 ring-black/[0.06] delay-300 ${RISE}`}>
        <span className="text-[13px] text-[#0A0A0A]">Renewal</span>
        <span className="text-[13px] font-bold tabular-nums text-[#0A0A0A]">$0</span>
      </div>
      <Caption>Example: 25% of one month on a 10+ month lease</Caption>
    </>
  );
}

const STEPS = [
  {
    label: "Send your address",
    sub: "A link or just the street",
    title: "Paste a link. Or don't.",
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
    sub: "Straight to your inbox",
    title: "You show it. You pick.",
    mock: <InquiryMock />,
  },
  {
    label: "Pay once",
    sub: "Only if a student signs",
    title: "One fee. Only on a lease.",
    mock: <FeeMock />,
  },
];

export default function HowItWorks() {
  return (
    <section
      id="how-it-works"
      aria-labelledby="how-it-works-title"
      className="relative overflow-hidden bg-white pb-16 pt-[60px] lg:pb-[98px] lg:pt-24"
    >
      <div className="mx-auto max-w-[1200px] px-5 sm:px-8 lg:px-10 xl:px-0">
        <p className="text-[13px] font-bold uppercase tracking-[0.12em] text-[#C0181E]">How it works</p>
        <h2
          id="how-it-works-title"
          className="mt-3 max-w-[820px] text-[36px] font-extrabold leading-[1.05] tracking-[-0.035em] text-[#0A0A0A] sm:text-[46px] lg:text-[56px] lg:leading-[1.08]"
        >
          Send an address.
          <br />
          <span className="text-[#E82027]">Meet students.</span>
        </h2>
        <p className="mt-5 max-w-[534px] text-[17px] leading-[1.5] text-[#0A0A0A] lg:mt-[30px] lg:text-[18px] lg:leading-[26px]">
          Four steps. You only pay at the last one.
        </p>
      </div>
      <StepSlider steps={STEPS} />
    </section>
  );
}
