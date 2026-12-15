/*
 * Small pieces for the /landlords hero: the icons and the two floating UI
 * cards drawn over the photo. Server components, no state.
 *
 * The cards are illustrations. The names and messages in them are examples,
 * and the hero carries a visible caption saying so.
 */

export function CheckIcon({ className = "" }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
      <circle cx="10" cy="10" r="10" fill="currentColor" />
      <path
        d="M6 10.4l2.6 2.6L14 7.6"
        stroke="#fff"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function PinIcon({ className = "" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0113 0c0 5.4-6.5 11-6.5 11z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="10" r="2.4" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

function CalendarIcon({ className = "" }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
      <rect x="3" y="4.5" width="14" height="12" rx="2.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M3 8.5h14M7 3v3M13 3v3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function SparkIcon({ className = "" }) {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M8 1.5l1.5 4 4 1.5-4 1.5L8 12.5l-1.5-4-4-1.5 4-1.5L8 1.5z" />
    </svg>
  );
}

// Floating card frame: a solid white 6px border with a hairline ring and a
// long soft shadow, so the card reads as floating without picking up the photo.
function Glass({ className = "", children }) {
  return (
    <div
      className={`rounded-[18px] bg-white p-1.5 shadow-[0_18px_50px_-14px_rgba(120,20,24,0.28)] ring-1 ring-black/[0.06] ${className}`}
    >
      <div className="rounded-xl bg-white">{children}</div>
    </div>
  );
}

const RISE =
  "motion-safe:animate-lp-rise motion-safe:[animation-duration:0.8s] motion-reduce:animate-none";

export function InquiryCard({ className = "" }) {
  return (
    <Glass className={`${RISE} motion-safe:[animation-delay:350ms] ${className}`}>
      <div className="p-3.5 sm:p-4">
        <div className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#FDECEC] text-[12px] font-bold text-[#C0181E]">
            MP
          </span>
          <div className="min-w-0 leading-tight">
            <p className="text-[13px] font-semibold text-[#0A0A0A]">Maya P.</p>
            <p className="mt-0.5 whitespace-nowrap text-[11px] font-medium text-black/60">WashU, class of &rsquo;28</p>
          </div>
        </div>
        <p className="mt-3 text-[13px] font-medium leading-snug text-[#0A0A0A] sm:text-[14px]">
          Is the 2 bed open for August? Could we tour Saturday?
        </p>
        <p className="mt-2.5 inline-flex items-center gap-1.5 rounded-md bg-[#F7F7F7] px-2 py-1 text-[11px] font-medium text-black/70">
          <PinIcon className="h-3 w-3" />
          2 bed, Unit 3
        </p>
      </div>
    </Glass>
  );
}

export function StatusCard({ className = "" }) {
  return (
    <Glass className={`${RISE} motion-safe:[animation-delay:550ms] ${className}`}>
      <div className="p-3 sm:p-3.5">
        <div className="flex items-center gap-1.5 text-[#0A0A0A]">
          <CalendarIcon className="h-4 w-4 text-[#E82027]" />
          <p className="text-[13px] font-bold">Tour request</p>
        </div>
        <p className="mt-1.5 text-[12px] font-medium text-black/70">Saturday. Sent to you.</p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-t border-black/[0.06] pt-2.5">
          <p className="text-[11.5px] font-medium text-black/70">Parking?</p>
          <p className="flex items-center gap-1 whitespace-nowrap rounded-full bg-[#FDECEC] px-1.5 py-1 text-[10.5px] font-bold text-[#C0181E]">
            <SparkIcon className="h-3 w-3" />
            Answered by Proxy
          </p>
        </div>
      </div>
    </Glass>
  );
}

// Soft curved light bands behind the hero, in our blush tints.
export function HeroBackdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute inset-0 bg-[linear-gradient(180deg,#FDECEC_0%,#FEF4F4_55%,#FFFFFF_100%)]" />
      <svg
        className="absolute left-1/2 top-0 h-full min-w-[1440px] -translate-x-1/2"
        viewBox="0 0 1440 720"
        preserveAspectRatio="xMidYMin slice"
        fill="none"
      >
        <path d="M430 0c-40 220 40 470 250 720h-110C380 480 320 230 330 0z" fill="#fff" fillOpacity="0.55" />
        <path d="M576 0c-30 250 60 480 260 720H700C520 480 470 240 500 0z" fill="#fff" fillOpacity="0.3" />
        <path d="M0 290c260 40 470 160 610 430H0z" fill="#fff" fillOpacity="0.35" />
        <path d="M1440 140c-170 120-200 360-110 580h110z" fill="#fff" fillOpacity="0.45" />
      </svg>
    </div>
  );
}
