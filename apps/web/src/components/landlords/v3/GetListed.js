"use client";

/*
 * The one call to action on /landlords. "Get listed free" asks how many units
 * the visitor owns: 1 to 4 go straight to the add-a-listing flow. Anything
 * bigger moves to a second step in the same dialog that says it is a demo,
 * what the call covers, and shows Ben's Calendly inline, the way DoorLoop and
 * Hospitable put their scheduler right on a "Book a demo" page (Ben,
 * 2026-12-17: going straight to Calendly felt abrupt).
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { CONTACT } from "@/components/landlords/content";

const LOOKS = {
  red: "bg-[#E82027] text-white [@media(hover:hover)]:hover:bg-[#C0181E] focus-visible:outline-[#E82027]",
  white:
    "bg-white text-[#C0181E] [@media(hover:hover)]:hover:bg-[#FDECEC] focus-visible:outline-white",
};

function Arrow() {
  return (
    <svg viewBox="0 0 16 16" className="size-4 shrink-0" aria-hidden="true">
      <path
        d="M3 8h10M9 4l4 4-4 4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const CHOICES = [
  { label: "1 to 4 units", href: "/add-listing" },
  { label: "5 to 24 units" },
  { label: "25+ units" },
];

// Calendly's inline embed. hide_gdpr_banner keeps the frame clean.
const CALENDLY_EMBED = `${CONTACT.calendly}?hide_gdpr_banner=1&embed_type=Inline&embed_domain=useproximity.org`;

const ROW =
  "flex w-full items-center justify-between gap-4 rounded-2xl px-5 py-[18px] text-left ring-1 ring-black/10 transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#E82027] [@media(hover:hover)]:hover:bg-[#FDECEC] [@media(hover:hover)]:hover:ring-[#E82027]/40";

function Choice({ href, label, onDemo }) {
  const body = (
    <>
      <span className="text-[18px] font-extrabold tracking-tight text-[#0A0A0A]">
        {label}
      </span>
      <span className="text-[#E82027]">
        <Arrow />
      </span>
    </>
  );
  return href ? (
    <Link href={href} className={ROW} data-first="">
      {body}
    </Link>
  ) : (
    <button type="button" onClick={onDemo} className={ROW}>
      {body}
    </button>
  );
}

function CloseButton({ onClose }) {
  return (
    <button
      type="button"
      onClick={onClose}
      aria-label="Close"
      className="-mr-2 -mt-1 shrink-0 rounded-full p-2 text-black/50 [@media(hover:hover)]:hover:bg-black/5 [@media(hover:hover)]:hover:text-black"
    >
      <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
        <path
          d="M4 4l8 8M12 4l-8 8"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    </button>
  );
}

function UnitsStep({ onDemo, onClose }) {
  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <h2
          id="get-listed-title"
          className="text-[24px] font-extrabold leading-tight tracking-[-0.02em] text-[#0A0A0A]"
        >
          How many units do you own?
        </h2>
        <CloseButton onClose={onClose} />
      </div>
      <div className="mt-6 space-y-3">
        {CHOICES.map((c) => (
          <Choice key={c.label} {...c} onDemo={() => onDemo(c.label)} />
        ))}
      </div>
    </>
  );
}

const DEMO_POINTS = [
  "How students find, ask about and tour your units",
  "We import your listings for you, from any link",
  "The fee and the agreement, line by line",
];

function DemoStep({ units, onBack, onClose }) {
  return (
    <div className="md:grid md:grid-cols-[1fr_1.3fr] md:gap-8">
      <div>
        <div className="flex items-start justify-between gap-4">
          <button
            type="button"
            onClick={onBack}
            data-first=""
            className="-ml-1 inline-flex items-center gap-1.5 rounded-full px-1 py-1 text-[14px] font-semibold text-black/60 [@media(hover:hover)]:hover:text-black"
          >
            <svg
              viewBox="0 0 16 16"
              className="size-4 rotate-180"
              aria-hidden="true"
            >
              <path
                d="M3 8h10M9 4l4 4-4 4"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            {units}
          </button>
          <span className="md:hidden">
            <CloseButton onClose={onClose} />
          </span>
        </div>
        <h2
          id="get-listed-title"
          className="mt-3 text-[28px] font-extrabold leading-[1.1] tracking-[-0.02em] text-[#0A0A0A] md:mt-6 md:text-[34px]"
        >
          Book a free demo
        </h2>
        <p className="mt-3 text-[15px] leading-relaxed text-black/70">
          30 minutes with our founder, on your schedule. No commitment.
        </p>
        <ul className="mt-5 space-y-3 text-[15px] text-[#0A0A0A]">
          {DEMO_POINTS.map((t) => (
            <li key={t} className="flex gap-3">
              <svg
                viewBox="0 0 16 16"
                className="mt-0.5 size-4 shrink-0 text-[#E82027]"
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
              {t}
            </li>
          ))}
        </ul>
        <p className="mt-6 hidden text-[13px] text-black/55 md:block">
          Calendar not loading?{" "}
          <a
            href={CONTACT.calendly}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-[#C0181E] underline underline-offset-2"
          >
            Open it in a new tab
          </a>
        </p>
      </div>
      <div className="relative mt-6 md:mt-0">
        <span className="absolute -right-3 -top-3 z-10 hidden rounded-full bg-white md:block">
          <CloseButton onClose={onClose} />
        </span>
        <div className="hidden overflow-hidden rounded-2xl ring-1 ring-black/10 md:block">
          <iframe
            src={CALENDLY_EMBED}
            title="Pick a time for your Proximity demo"
            className="block h-[600px] w-full bg-white"
            loading="lazy"
          />
        </div>
        {/* Calendly's embed is cramped on a phone, so phones open it full screen. */}
        <a
          href={CONTACT.calendly}
          target="_blank"
          rel="noopener noreferrer"
          className="flex h-14 w-full items-center justify-center gap-2 rounded-full bg-[#E82027] text-[17px] font-bold text-white md:hidden"
        >
          Pick a time
          <Arrow />
        </a>
      </div>
    </div>
  );
}

export default function GetListed({ look = "red", className = "" }) {
  const [open, setOpen] = useState(false);
  const [demoFor, setDemoFor] = useState(null);
  const panel = useRef(null);
  const trigger = useRef(null);

  const close = () => {
    setOpen(false);
    setDemoFor(null);
  };

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      setDemoFor(null);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    const back = trigger.current;
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      back?.focus();
    };
  }, [open]);

  // Focus the first control of whichever step is showing.
  useEffect(() => {
    if (open)
      panel.current
        ?.querySelector("[data-first], button:not([aria-label=Close])")
        ?.focus();
  }, [open, demoFor]);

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

      {open &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-end justify-center bg-black/40 p-4 sm:items-center"
            onClick={close}
          >
            <div
              ref={panel}
              role="dialog"
              aria-modal="true"
              aria-labelledby="get-listed-title"
              onClick={(e) => e.stopPropagation()}
              className={`max-h-[calc(100dvh-2rem)] w-full overflow-y-auto overscroll-contain rounded-3xl bg-white p-6 shadow-[0_30px_80px_-20px_rgba(10,10,10,0.45)] motion-safe:animate-lp-rise sm:p-8 ${demoFor ? "max-w-[960px]" : "max-w-[440px]"}`}
            >
              {demoFor ? (
                <DemoStep
                  units={demoFor}
                  onBack={() => setDemoFor(null)}
                  onClose={close}
                />
              ) : (
                <UnitsStep onDemo={setDemoFor} onClose={close} />
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
