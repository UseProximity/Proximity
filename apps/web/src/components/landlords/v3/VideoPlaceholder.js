/*
 * A 16:9 stand-in for the video sales letter until the video exists. Ben,
 * 2026-12-18: keep the plain blush box with the play button, plus the fee
 * comparison strip along the bottom, so the video says "cheaper than a
 * leasing agent" without competing with the headline. Sized in container
 * units (cqw) so it shrinks evenly on a phone.
 *
 * Must be replaced by the real cover and player before the page goes live,
 * and the "1 month's rent" figure for a leasing agent needs a source first.
 */
import LogoOutline from "@/components/landlords/v3/LogoOutline";

function Bar({ label, value, width, red }) {
  return (
    <div className="flex items-center gap-[1.6cqw]">
      <p
        className={`w-[16cqw] shrink-0 text-[2cqw] font-bold ${red ? "text-[#0A0A0A]" : "text-black/55"}`}
      >
        {label}
      </p>
      <div className="h-[2.4cqw] flex-1 rounded-full bg-black/[0.06]">
        <div
          className={`h-full rounded-full ${red ? "bg-[#E82027]" : "bg-black/25"}`}
          style={{ width }}
        />
      </div>
      <p
        className={`w-[17cqw] shrink-0 text-right text-[2.2cqw] font-extrabold tracking-[-0.02em] ${red ? "text-[#E82027]" : "text-black/55"}`}
      >
        {value}
      </p>
    </div>
  );
}

export default function VideoPlaceholder({ className = "" }) {
  return (
    <div
      className={`relative aspect-video w-full overflow-hidden rounded-[24px] bg-gradient-to-br from-[#FDECEC] via-[#FBE1E1] to-[#F7D3D3] shadow-[0_30px_80px_-30px_rgba(120,20,24,0.35)] ring-1 ring-black/[0.06] [container-type:inline-size] ${className}`}
    >
      <LogoOutline className="pointer-events-none absolute -right-[8cqw] -top-[10cqw] h-[44cqw] w-[44cqw] text-white/70" />
      <div className="absolute left-1/2 top-[40%] flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-[1.8cqw]">
        <span className="grid h-[9.5cqw] w-[9.5cqw] place-items-center rounded-full bg-[#E82027] shadow-[0_12px_30px_-8px_rgba(232,32,39,0.6)]">
          <svg
            viewBox="0 0 24 24"
            className="ml-[0.5cqw] h-[3.8cqw] w-[3.8cqw] text-white"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M7 4.5v15l12.5-7.5L7 4.5z" />
          </svg>
        </span>
        <p className="whitespace-nowrap text-[1.6cqw] font-bold uppercase tracking-[0.12em] text-[#C0181E]">
          Video goes here
        </p>
      </div>
      <div className="absolute bottom-[5%] left-[5%] right-[5%] space-y-[1.4cqw] rounded-[2cqw] bg-white/70 px-[2.6cqw] py-[2.2cqw] ring-1 ring-black/[0.05] backdrop-blur-md">
        <Bar label="Leasing agent" value="1 month's rent" width="100%" />
        <Bar label="Proximity" value="25% of 1 month" width="25%" red />
      </div>
      <span className="absolute left-[2cqw] top-[2cqw] rounded-full bg-white/90 px-[1.4cqw] py-[0.5cqw] text-[1.5cqw] font-semibold text-[#0A0A0A] ring-1 ring-black/[0.06]">
        2:00
      </span>
    </div>
  );
}
