/*
 * A 16:9 stand-in for the video sales letter until the video exists. Swap it
 * for a click-to-play cover image plus the player; do not autoplay. Must be
 * replaced before the page goes live.
 */
import LogoOutline from "@/components/landlords/v3/LogoOutline";

export default function VideoPlaceholder({ className = "" }) {
  return (
    <div
      className={`relative aspect-video w-full overflow-hidden rounded-[24px] bg-gradient-to-br from-[#FDECEC] via-[#FBE1E1] to-[#F7D3D3] shadow-[0_30px_80px_-30px_rgba(120,20,24,0.35)] ring-1 ring-black/[0.06] ${className}`}
    >
      <LogoOutline className="pointer-events-none absolute -bottom-24 -right-24 h-[360px] w-[360px] text-white/70" />
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 text-center">
        <span className="grid h-16 w-16 place-items-center rounded-full bg-[#E82027] shadow-[0_12px_30px_-8px_rgba(232,32,39,0.6)] sm:h-20 sm:w-20">
          <svg viewBox="0 0 24 24" className="ml-1 h-7 w-7 text-white sm:h-8 sm:w-8" fill="currentColor" aria-hidden="true">
            <path d="M7 4.5v15l12.5-7.5L7 4.5z" />
          </svg>
        </span>
        <p className="text-[13px] font-bold uppercase tracking-[0.12em] text-[#C0181E]">Video goes here</p>
      </div>
      <span className="absolute bottom-4 left-4 rounded-full bg-white/90 px-3 py-1 text-[12px] font-semibold text-[#0A0A0A] ring-1 ring-black/[0.06]">
        2:00
      </span>
    </div>
  );
}
