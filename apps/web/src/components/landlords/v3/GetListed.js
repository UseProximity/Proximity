"use client";

/*
 * The one call to action on /landlords. "Get listed free" asks how many units
 * the visitor owns or manages: 1 to 4 go to the add-a-listing flow, 5 or more
 * book a call with Ben (Ben, 2026-12-17).
 */
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CONTACT } from "@/components/landlords/content";

const LOOKS = {
  red: "bg-[#E82027] text-white [@media(hover:hover)]:hover:bg-[#C0181E] focus-visible:outline-[#E82027]",
  white: "bg-white text-[#C0181E] [@media(hover:hover)]:hover:bg-[#FDECEC] focus-visible:outline-white",
};

function Arrow() {
  return (
    <svg viewBox="0 0 16 16" className="size-4 shrink-0" aria-hidden="true">
      <path d="M3 8h10M9 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Choice({ href, external, title, line }) {
  const cls =
    "flex w-full items-center justify-between gap-4 rounded-2xl px-5 py-4 text-left ring-1 ring-black/10 transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#E82027] [@media(hover:hover)]:hover:bg-[#FDECEC] [@media(hover:hover)]:hover:ring-[#E82027]/40";
  const body = (
    <>
      <span>
        <span className="block text-[18px] font-extrabold tracking-tight text-[#0A0A0A]">{title}</span>
        <span className="mt-0.5 block text-[14px] text-black/65">{line}</span>
      </span>
      <span className="text-[#E82027]">
        <Arrow />
      </span>
    </>
  );
  return external ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>
      {body}
    </a>
  ) : (
    <Link href={href} className={cls}>
      {body}
    </Link>
  );
}

export default function GetListed({ look = "red", className = "" }) {
  const [open, setOpen] = useState(false);
  const panel = useRef(null);
  const trigger = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    panel.current?.querySelector("a")?.focus();
    const back = trigger.current;
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      back?.focus();
    };
  }, [open]);

  return (
    <>
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className={`inline-flex h-14 items-center justify-center gap-2 rounded-full px-8 text-[17px] font-bold transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${LOOKS[look]} ${className}`}
      >
        Get listed free
        <Arrow />
      </button>

      {open && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/40 p-4 sm:items-center" onClick={() => setOpen(false)}>
          <div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby="get-listed-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[440px] rounded-3xl bg-white p-6 shadow-[0_30px_80px_-20px_rgba(10,10,10,0.45)] motion-safe:animate-lp-rise sm:p-8"
          >
            <div className="flex items-start justify-between gap-4">
              <h2 id="get-listed-title" className="text-[24px] font-extrabold leading-tight tracking-[-0.02em] text-[#0A0A0A]">
                How many units do you own or manage?
              </h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="-mr-2 -mt-1 rounded-full p-2 text-black/50 [@media(hover:hover)]:hover:bg-black/5 [@media(hover:hover)]:hover:text-black"
              >
                <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
                  <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              </button>
            </div>
            <div className="mt-6 space-y-3">
              <Choice href="/add-listing" title="1 to 4 units" line="Paste your listing link. Live once you approve it." />
              <Choice href={CONTACT.calendly} external title="5 or more" line="Book a 30 minute call to walk through your units." />
            </div>
            <p className="mt-5 text-[13px] text-black/55">Free to list. You pay only if a student we introduced signs.</p>
          </div>
        </div>
      )}
    </>
  );
}
