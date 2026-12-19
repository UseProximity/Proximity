/*
 * Small pieces for the /landlords hero: the icons and the two floating UI
 * cards drawn over the photo. Server components, no state.
 *
 * The cards are illustrations: the names and messages in them are examples
 * (Ben asked for no caption, 2026-12-17).
 */
import LogoOutline from "@/components/landlords/v3/LogoOutline";

function PinIcon({ className = "" }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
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
    <svg
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect
        x="3"
        y="4.5"
        width="14"
        height="12"
        rx="2.5"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M3 8.5h14M7 3v3M13 3v3"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function SparkIcon({ className = "" }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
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
    <Glass
      className={`${RISE} motion-safe:[animation-delay:350ms] ${className}`}
    >
      <div className="p-3.5 sm:p-4">
        <div className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#FDECEC] text-[12px] font-bold text-[#C0181E]">
            MP
          </span>
          <div className="min-w-0 leading-tight">
            <p className="text-[13px] font-semibold text-[#0A0A0A]">Maya P.</p>
            <p className="mt-0.5 whitespace-nowrap text-[11px] font-medium text-black/60">
              WashU, class of &rsquo;28
            </p>
          </div>
        </div>
        <p className="mt-3 text-[13px] font-medium leading-snug text-[#0A0A0A] sm:text-[14px]">
          Is the 2 bed open for August? Could we tour Saturday?
        </p>
        <p className="mt-2.5 inline-flex items-center gap-1.5 rounded-md bg-[#F7F7F7] px-2 py-1 text-[11px] font-medium text-black/70">
          <PinIcon className="h-3 w-3" />2 bed, Unit 3
        </p>
      </div>
    </Glass>
  );
}

export function StatusCard({ className = "" }) {
  return (
    <Glass
      className={`${RISE} motion-safe:[animation-delay:550ms] ${className}`}
    >
      <div className="p-3.5 sm:p-4">
        <p className="flex items-center gap-1.5 text-[12px] font-bold text-[#C0181E]">
          <SparkIcon className="h-3.5 w-3.5" />
          Proxy
        </p>
        <p className="mt-2 text-[13px] font-medium leading-snug text-[#0A0A0A]">
          Yes, it&apos;s open August 1. I&apos;ve sent your Saturday tour
          request.
        </p>
        <p className="mt-3 flex items-center gap-1.5 border-t border-black/[0.06] pt-2.5 text-[11.5px] font-semibold text-[#0A0A0A]">
          <CalendarIcon className="h-4 w-4 text-[#E82027]" />
          Tour request sent to you
        </p>
      </div>
    </Glass>
  );
}

// The hero sits on plain white (Ben, 2026-12-17: the blush gradient looked
// off). The accent is PhotoPanel instead.
export function HeroBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 bg-white"
    />
  );
}

// A blush panel behind the photo with our logo outline in white, cropped by
// its bottom left corner so the house shows beside the photo, not behind it.
export function PhotoPanel() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -bottom-8 -left-6 -right-6 -top-8 hidden overflow-hidden rounded-[32px] bg-[#FDECEC] sm:block xl:-left-24"
    >
      <LogoOutline className="absolute -bottom-[110px] -left-[110px] h-[400px] w-[400px] text-white" />
    </div>
  );
}
