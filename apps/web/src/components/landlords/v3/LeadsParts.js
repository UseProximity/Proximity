/*
 * Drawn UI mocks for the Leads section (v3/Leads.js). Each mock is laid out on
 * a fixed 480x340 canvas that Leads.js scales per breakpoint, so the pixel
 * sizes below stay crisp and proportional from phone to desktop.
 * All names, messages and listing details are examples (captioned in Leads.js).
 */
import Image from "next/image";

// Lift the front layer a touch on hover (hover devices only, motion-safe).
const LIFT =
  "motion-safe:transition-transform motion-safe:duration-500 motion-safe:ease-out [@media(hover:hover)]:group-hover:-translate-y-1.5";

/* ---------- shared building blocks ---------- */

// Frosted outer frame with a white card inside: the layered "halo" window.
// `depth` replaces the default shadow and ring (used by a card layered in front).
const HALO_DEPTH = "shadow-[0_28px_60px_-24px_rgba(192,24,30,0.35)] ring-1 ring-white";

function Halo({ className = "", depth = HALO_DEPTH, children }) {
  return (
    <div
      className={`absolute rounded-[22px] bg-white/60 p-2.5 backdrop-blur-sm ${depth} ${className}`}
    >
      <div className="rounded-2xl bg-white shadow-[0_2px_10px_rgba(10,10,10,0.06)] ring-1 ring-black/[0.04]">
        {children}
      </div>
    </div>
  );
}

// Plain back window.
function Window({ className = "", children }) {
  return (
    <div
      className={`absolute rounded-2xl bg-white shadow-[0_18px_40px_-20px_rgba(10,10,10,0.22)] ring-1 ring-black/[0.05] ${className}`}
    >
      {children}
    </div>
  );
}

function Avatar({ initials, className = "" }) {
  return (
    <span
      className={`inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-[#F7F7F7] text-[11px] font-semibold text-black/60 ring-1 ring-black/[0.06] ${className}`}
    >
      {initials}
    </span>
  );
}

export function ProxyMark({ className = "size-8" }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-[#E82027] shadow-[0_6px_14px_-4px_rgba(232,32,39,0.6)] ${className}`}
    >
      <svg viewBox="0 0 24 24" className="size-[62%]" aria-hidden="true">
        <circle cx="12" cy="12" r="6.5" fill="none" stroke="#fff" strokeWidth="1.7" />
        <path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" />
        <path d="M9.2 13.2 12 10.8l2.8 2.4v2.4H9.2z" fill="#fff" />
      </svg>
    </span>
  );
}

function Toggle() {
  return (
    <span className="relative inline-flex h-[18px] w-[32px] shrink-0 items-center rounded-full bg-[#E82027]">
      <span className="absolute right-[2px] size-[14px] rounded-full bg-white shadow-sm" />
    </span>
  );
}

function Check({ className = "size-3.5 text-[#C0181E]" }) {
  return (
    <svg viewBox="0 0 16 16" className={className} aria-hidden="true">
      <circle cx="8" cy="8" r="7" fill="currentColor" opacity="0.12" />
      <path d="m5 8.2 2 2 4-4.4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SchoolChip({ children }) {
  return (
    <span className="rounded-full bg-[#FDECEC] px-2 py-0.5 text-[10px] font-semibold text-[#C0181E]">
      {children}
    </span>
  );
}

const BLUR_WIDTHS = ["w-[60%]", "w-[46%]", "w-[34%]"];

function BlurLines({ rows = 3 }) {
  return (
    <div className="space-y-2.5 blur-[2px]" aria-hidden="true">
      {BLUR_WIDTHS.slice(0, rows).map((w) => (
        <div key={w} className="flex items-center gap-2">
          <span className="size-6 rounded-full bg-black/[0.06]" />
          <span className={`h-2 rounded-full bg-black/[0.07] ${w}`} />
        </div>
      ))}
    </div>
  );
}

/* ---------- 01: inquiry arrives, Proxy replies ---------- */

export function InquiryMock() {
  return (
    <>
      <Window className="left-[64px] top-[10px] h-[360px] w-[352px] px-5 pt-4">
        <div className="flex items-center gap-2.5">
          <Avatar initials="JL" />
          <div className="min-w-0">
            <p className="text-[12.5px] font-semibold text-black">Jordan L.</p>
            <p className="text-[10.5px] text-black/60">Inquiry · Unit 2B, 2 bed</p>
          </div>
          <span className="ml-auto">
            <SchoolChip>WashU · Class of 2028</SchoolChip>
          </span>
        </div>
        <div className="mt-3 flex gap-4 border-b border-black/[0.07] text-[10.5px] text-black/60">
          <span className="border-b-2 border-[#E82027] pb-1.5 font-semibold text-[#C0181E]">Conversation</span>
          <span className="pb-1.5">Listing</span>
          <span className="pb-1.5">Notes</span>
        </div>
        <div className="mt-4">
          <BlurLines rows={2} />
        </div>
      </Window>

      <Halo className={`left-0 right-0 top-[108px] ${LIFT}`}>
        <div className="px-4 pb-4 pt-3.5">
          <p className="text-[11.5px] font-semibold text-black">Jordan L.</p>
          <div className="mt-2 flex items-start gap-2.5">
            <Avatar initials="JL" className="size-7 text-[10px]" />
            <div className="rounded-xl rounded-tl-sm bg-white px-3 py-2 ring-1 ring-black/[0.08]">
              <p className="text-[11.5px] leading-snug text-black">
                Hi! Is the 2 bed still open for August? Is heat included?
              </p>
              <p className="mt-1 text-[9.5px] text-black/60">Sent 2:07 AM</p>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-end gap-1.5">
            <p className="text-[11.5px] font-semibold text-black">Proxy</p>
            <span className="rounded-full bg-[#F7F7F7] px-1.5 py-px text-[9px] font-semibold text-black/60">AI</span>
          </div>
          <div className="mt-1.5 flex items-end justify-end gap-2.5">
            <div className="max-w-[340px] rounded-xl rounded-br-sm bg-[#FDECEC] px-3 py-2">
              <p className="text-[11.5px] leading-snug text-black">
                Hi Jordan! Yes, it&apos;s open Aug 1, and heat is included. I&apos;ve sent your showing
                request to the owner.
              </p>
              <div className="mt-1 flex justify-between gap-4 text-[9.5px] text-black/60">
                <span>From your approved listing</span>
                <span>Replied 2:07 AM</span>
              </div>
            </div>
            <ProxyMark className="size-7" />
          </div>
        </div>
      </Halo>
    </>
  );
}

/* ---------- 02: what students filter by ---------- */

const FILTERS = [
  ["Budget", "$1,000 to $1,500/mo"],
  ["Move-in", "August"],
  ["Lease length", "10 to 12 months"],
  ["Walk to campus", "Under 15 min"],
];

export function FiltersMock() {
  return (
    <>
      <Halo className="left-[40px] top-[6px] w-[400px] sm:left-[6px] sm:top-[14px] sm:w-[272px]">
        <div className="px-4 pb-8 pt-3 sm:pb-3.5">
          <div className="flex items-center justify-between border-b border-black/[0.07] pb-2.5">
            <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#C0181E]">
              <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
                <path d="M2 4h7M12 4h2M2 8h2M7 8h7M2 12h8M13 12h1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                <circle cx="10.5" cy="4" r="1.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
                <circle cx="5.5" cy="8" r="1.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
                <circle cx="11.5" cy="12" r="1.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>
              Student search
            </p>
            <span className="text-[10px] font-medium text-black/60">Student view</span>
          </div>
          <ul className="mt-1">
            {FILTERS.map(([k, v], i) => (
              <li key={k} className="flex items-center gap-2.5 py-[7px]">
                <span className="flex size-5 items-center justify-center rounded-full bg-[#F7F7F7] text-[10px] font-semibold text-black/60 ring-1 ring-black/[0.06]">
                  {i + 1}
                </span>
                <div className="min-w-0">
                  <p className="text-[11.5px] font-semibold text-black">{k}</p>
                  <p className="text-[10px] text-black/60">{v}</p>
                </div>
                <span className="ml-auto">
                  <Toggle />
                </span>
              </li>
            ))}
          </ul>
          <span className="mt-1.5 flex h-7 w-[172px] items-center justify-center rounded-lg bg-[#FDECEC] sm:w-auto text-[11px] font-bold text-[#C0181E]">
            Show 18 places
          </span>
        </div>
      </Halo>

      <Halo
        className={`left-[250px] top-[150px] w-[200px] sm:left-[226px] sm:top-[150px] ${LIFT}`}
        depth="shadow-[0_18px_40px_-16px_rgba(120,20,24,0.35)] ring-1 ring-black/[0.06] sm:shadow-[0_20px_40px_-16px_rgba(10,10,10,0.25)]"
      >
        <div className="p-2.5">
          <div className="relative h-[92px] overflow-hidden rounded-xl">
            <Image src="/landlords/building.jpg" alt="" fill sizes="180px" className="object-cover" />
            <span className="absolute left-2 top-2 rounded-full bg-white/95 px-2 py-0.5 text-[9.5px] font-semibold text-black">
              Your unit
            </span>
          </div>
          <div className="px-1 pb-0.5 pt-2">
            <p className="text-[13px] font-extrabold tracking-tight text-black">$1,400/mo</p>
            <p className="text-[10.5px] text-black/60">2 bd · 1 ba · 12 min walk</p>
            <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-[#FDECEC] px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-[#C0181E]">
              <Check className="size-3 text-[#C0181E]" />
              Fits all 4 filters
            </span>
          </div>
        </div>
      </Halo>
    </>
  );
}
