/*
 * Product graphics for /landlords, drawn in Tailwind so they stay sharp and
 * light. They show what a landlord gets: the listing card students see, the
 * inquiries that arrive, and Proxy answering repeat questions.
 *
 * Every name, unit and message here is an example (the page says so). The
 * photos in /public/landlords were generated for this page; they show no real
 * building or landlord. A landlord's inquiry really shows the message, the
 * unit, and the student's school and class year, nothing more: keep the mocks
 * to that.
 */
import Image from "next/image";
import { CARD } from "./ui";

const rise = "motion-safe:animate-lp-rise";

function Star({ className = "" }) {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className={`h-3.5 w-3.5 ${className}`} fill="currentColor">
      <path d="M10 1.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L10 14.9l-5.2 2.7 1-5.8L1.5 7.7l5.9-.8z" />
    </svg>
  );
}

function Tick({ className = "" }) {
  return (
    <svg aria-hidden viewBox="0 0 16 16" className={`h-3.5 w-3.5 ${className}`} fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M3 8.5l3.2 3L13 4.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Avatar({ initials, tone = "bg-[#0A0A0A]" }) {
  return (
    <span className={`inline-flex h-9 w-9 flex-none items-center justify-center rounded-full text-xs font-bold text-white ${tone}`}>
      {initials}
    </span>
  );
}

// Proxy speaks with the Proximity mark, so it never looks like a student.
function ProxyAvatar() {
  return (
    <span className="inline-flex h-9 w-9 flex-none items-center justify-center rounded-full bg-white ring-1 ring-black/10">
      <Image src="/apple-touch-icon.png" alt="" width={28} height={28} className="h-6 w-6" />
    </span>
  );
}

function Pill({ children, className = "" }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-[#0A0A0A] ring-1 ring-black/5 ${className}`}
    >
      {children}
    </span>
  );
}

function Bubble({ children, from = "student", className = "" }) {
  const look =
    from === "student"
      ? "rounded-2xl rounded-bl-md bg-white text-[#0A0A0A] ring-1 ring-black/5"
      : "rounded-2xl rounded-br-md bg-[#E82027] text-white";
  return <div className={`px-4 py-3 text-[13.5px] leading-snug ${look} ${className}`}>{children}</div>;
}

function ListingCard({ className = "" }) {
  return (
    <div className={`overflow-hidden ${CARD} ${className}`}>
      <div className="relative aspect-[4/3]">
        <Image
          src="/landlords/living-room.jpg"
          alt=""
          fill
          priority
          sizes="(min-width: 768px) 360px, 90vw"
          className="object-cover"
        />
        <Pill className="absolute left-3 top-3">Available Aug 2027</Pill>
      </div>
      <div className="space-y-1.5 p-4">
        <div className="flex items-center justify-between">
          <p className="text-[15px] font-bold text-[#0A0A0A]">2 bed · 1 bath</p>
          <p className="text-[15px] font-bold text-[#0A0A0A]">
            $1,400<span className="text-xs font-medium text-black/55">/mo</span>
          </p>
        </div>
        <p className="text-[13px] text-black/60">8 min walk to campus</p>
        <p className="flex items-center gap-1 text-[13px] font-medium text-[#0A0A0A]">
          <Star className="text-[#E82027]" />
          4.7 <span className="font-normal text-black/55">· 12 student reviews</span>
        </p>
      </div>
    </div>
  );
}

/* Hero: the listing card, a student's inquiry and Proxy's instant reply. */
export function HeroVisual() {
  return (
    <div className="mx-auto grid max-w-5xl items-center gap-8 px-5 py-8 sm:px-10 md:grid-cols-[1fr_1.05fr] md:py-14">
      <ListingCard className="mx-auto w-full max-w-[360px]" />
      <div className="mx-auto flex w-full max-w-[400px] flex-col gap-3">
        <Pill className={`self-start ${rise} [animation-delay:150ms]`}>
          <span className="h-2 w-2 rounded-full bg-[#E82027]" />
          New inquiry · just now
        </Pill>
        <div className={`flex items-end gap-2 ${rise} [animation-delay:300ms]`}>
          <Avatar initials="JL" />
          <div>
            <p className="mb-1 pl-1 text-[11px] font-medium text-black/60">Jordan L. · WashU, class of 2028</p>
            <Bubble>Hi! Is the 2 bed still open for August? Two of us, 12 month lease. Is parking included?</Bubble>
          </div>
        </div>
        <div className={`flex items-end justify-end gap-2 ${rise} [animation-delay:650ms]`}>
          <div className="text-right">
            <p className="mb-1 pr-1 text-[11px] font-medium text-black/60">Proxy · answered instantly</p>
            <Bubble from="proxy" className="text-left">
              Yes, it is available August 1. Off-street parking is $50 a month. Want to request a tour?
            </Bubble>
          </div>
          <ProxyAvatar />
        </div>
        <Pill className={`self-end ${rise} [animation-delay:900ms]`}>
          <Tick className="text-[#E82027]" />
          Tour request sent to you
        </Pill>
      </div>
    </div>
  );
}

const STEP_CARD = `w-full max-w-[260px] ${CARD}`;

/* Step 1: the short form. */
export function StepAddress() {
  return (
    <div className={`${STEP_CARD} space-y-2.5 p-4`}>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-black/55">Property address</p>
      <div className="rounded-lg border border-black/15 px-3 py-2 text-[13px] text-[#0A0A0A]">6600 Kingsbury Blvd</div>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-black/55">Listing link</p>
      <div className="truncate rounded-lg border border-black/15 px-3 py-2 text-[13px] text-black/60">zillow.com/homedetails/…</div>
      <div className="rounded-full bg-[#0A0A0A]/10 py-2 text-center text-[13px] font-semibold text-black/60">Send</div>
    </div>
  );
}

/* Step 2: the listing, built and waiting for approval. */
export function StepListing() {
  return (
    <div className={`${STEP_CARD} overflow-hidden`}>
      <div className="relative h-24">
        <Image src="/landlords/building.jpg" alt="" fill sizes="260px" className="object-cover" />
      </div>
      <div className="space-y-2 p-4">
        <div>
          <p className="text-[13px] font-bold text-[#0A0A0A]">2 bed · Kingsbury Blvd</p>
          <p className="text-[12px] text-black/60">$1,400/mo · Available Aug 2027</p>
        </div>
        <div className="flex gap-1.5">
          {["Photos", "Fees", "Dates"].map((t) => (
            <span key={t} className="inline-flex items-center gap-1 rounded-full bg-[#FDECEC] px-2 py-0.5 text-[11px] font-semibold text-[#C0181E]">
              <Tick className="h-3 w-3" />
              {t}
            </span>
          ))}
        </div>
        <div className="rounded-full border border-[#0A0A0A] py-1.5 text-center text-[12px] font-semibold text-[#0A0A0A]">
          Approve and publish
        </div>
      </div>
    </div>
  );
}

const INBOX = [
  { initials: "JL", name: "Jordan L.", meta: "WashU · Class of 2028", tone: "bg-[#0A0A0A]", fresh: true },
  { initials: "AM", name: "Aisha M.", meta: "WashU · Grad student", tone: "bg-[#E82027]", fresh: true },
  { initials: "DK", name: "Daniel K.", meta: "WashU · Tour request", tone: "bg-[#C0181E]", fresh: false },
];

/* Step 3: inquiries arriving. */
export function StepInbox() {
  return (
    <div className={`${STEP_CARD} divide-y divide-black/5`}>
      {INBOX.map((m) => (
        <div key={m.name} className="flex items-center gap-2.5 px-3.5 py-3">
          <Avatar initials={m.initials} tone={m.tone} />
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-[#0A0A0A]">{m.name}</p>
            <p className="truncate text-[11.5px] text-black/60">{m.meta}</p>
          </div>
          {m.fresh && <span className="h-2 w-2 flex-none rounded-full bg-[#E82027]" />}
        </div>
      ))}
    </div>
  );
}

/* Feature: what a student inquiry looks like. */
export function LeadsVisual() {
  return (
    <div className={`w-full max-w-[440px] p-5 sm:p-6 ${CARD}`}>
      <div className="flex items-center gap-3">
        <Avatar initials="JL" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-[#0A0A0A]">Jordan L.</p>
          <p className="text-xs text-black/60">WashU · Class of 2028</p>
        </div>
        <span className="hidden rounded-full bg-[#FDECEC] px-2.5 py-1 text-[11px] font-semibold text-[#C0181E] sm:inline-flex">
          Email confirmed
        </span>
      </div>
      <p className="mt-4 text-[14.5px] leading-relaxed text-[#0A0A0A]">
        Hi! My roommate and I are looking for a 2 bed for August 2027, 12 month lease. Is 2E still available, and could we tour
        next week?
      </p>
      <div className="mt-4 flex items-center justify-between gap-3 rounded-lg bg-[#F7F7F7] px-3.5 py-2.5">
        <p className="text-[13px] text-black/60">About</p>
        <p className="text-right text-[13px] font-semibold text-[#0A0A0A]">Unit 2E · 2 bed · $1,400/mo</p>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <span className="rounded-full border border-black/15 py-2 text-center text-[12.5px] font-semibold text-[#0A0A0A]">Reply by email</span>
        <span className="rounded-full bg-black/10 py-2 text-center text-[12.5px] font-semibold text-black/60">Open in dashboard</span>
      </div>
      <p className="mt-4 text-[11px] text-black/55">Example message. Names changed.</p>
    </div>
  );
}

const PROXY_QA = [
  ["Are cats allowed?", "Yes, up to two cats with a $250 deposit."],
  ["Is there laundry?", "Yes, a free washer and dryer in the basement."],
];

/* Feature: Proxy answering repeat questions, and handing off the rest. */
export function ProxyVisual() {
  return (
    <div className="w-full max-w-[420px] space-y-3">
      {PROXY_QA.map(([q, a]) => (
        <div key={q} className="space-y-2">
          <Bubble className="w-fit max-w-[85%]">{q}</Bubble>
          <div className="flex items-end justify-end gap-2">
            <Bubble from="proxy" className="w-fit max-w-[80%]">
              {a}
            </Bubble>
            <ProxyAvatar />
          </div>
        </div>
      ))}
      <Bubble className="w-fit max-w-[85%]">Can I sublet for the summer?</Bubble>
      <div className="flex justify-end">
        <Pill>
          <Tick className="text-[#E82027]" />
          Sent to you to answer
        </Pill>
      </div>
      <p className="pt-2 text-center text-[11px] text-black/55">Example answers. Proxy only uses facts from your listing.</p>
    </div>
  );
}
