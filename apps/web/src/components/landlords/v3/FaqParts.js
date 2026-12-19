"use client";

import { useState } from "react";

// One FAQ row, ported from Guesty's FAQ block: hairline row, hairline rule
// that darkens on hover or when open, a 14px drawn plus that turns into a minus.
// The answer always ships in the server HTML; closed rows collapse it visually
// (grid rows 0fr to 1fr) and hide it from assistive tech with aria-hidden.
export default function FaqItem({ index, q, a }) {
  const [open, setOpen] = useState(false);
  const qId = `faq-q-${index}`;
  const aId = `faq-a-${index}`;

  return (
    <div
      className={`group border-b py-5 transition-colors duration-[260ms] ease-out motion-reduce:transition-none lg:py-7 ${
        open
          ? "border-[#0A0A0A]"
          : "border-black/20 [@media(hover:hover)]:hover:border-[#0A0A0A]"
      }`}
    >
      <h3>
        <button
          type="button"
          id={qId}
          aria-expanded={open}
          aria-controls={aId}
          onClick={() => setOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-4 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E82027] focus-visible:ring-offset-4"
        >
          <span className="text-lg font-semibold leading-[1.25] tracking-[-0.01em] text-[#0A0A0A] lg:text-[22px] lg:leading-[28px]">
            {q}
          </span>
          <span
            aria-hidden="true"
            className="relative block h-3.5 w-3.5 shrink-0"
          >
            <span
              className={`absolute left-0 top-1/2 -mt-px block h-0.5 w-full transition-colors duration-[280ms] ease-out motion-reduce:transition-none ${
                open ? "bg-[#E82027]" : "bg-[#0A0A0A]"
              }`}
            />
            <span
              className={`absolute left-0 top-1/2 -mt-px block h-0.5 w-full transition-[transform,background-color] duration-[280ms] ease-out motion-reduce:transition-none ${
                open ? "rotate-0 bg-[#E82027]" : "rotate-90 bg-[#0A0A0A]"
              }`}
            />
          </span>
        </button>
      </h3>
      <div
        id={aId}
        role="region"
        aria-labelledby={qId}
        aria-hidden={!open}
        className={`grid transition-[grid-template-rows,visibility] duration-[260ms] ease-out motion-reduce:transition-none ${
          open ? "visible grid-rows-[1fr]" : "invisible grid-rows-[0fr]"
        }`}
      >
        <div className="overflow-hidden">
          <p className="mt-3.5 max-w-[680px] pr-8 text-base leading-[1.43] text-black/70 lg:mt-4 lg:text-lg lg:leading-[26.2px]">
            {a}
          </p>
        </div>
      </div>
    </div>
  );
}
