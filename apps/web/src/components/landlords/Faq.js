"use client";
/*
 * Landlord FAQ accordion, adapted from the Front Desk FAQ. Every answer is in
 * the server-rendered HTML (the panel only collapses visually), so search
 * engines and AI assistants read all of them. The same list feeds the page's
 * FAQPage structured data.
 */
import { useState } from "react";

function PlusMinus({ open }) {
  return (
    <span className="relative h-3.5 w-3.5 flex-none" aria-hidden>
      <span className="absolute left-0 top-1/2 h-0.5 w-full -translate-y-1/2 bg-current" />
      <span
        className={`absolute left-1/2 top-0 h-full w-0.5 -translate-x-1/2 bg-current transition-transform duration-300 ${open ? "scale-y-0" : ""}`}
      />
    </span>
  );
}

export default function Faq({ items }) {
  const [open, setOpen] = useState(0);
  return (
    <div className="border-t border-[#0A0A0A]">
      {items.map((it, k) => (
        <div key={it.q} className="border-b border-black/15">
          <h3>
            <button
              type="button"
              aria-expanded={k === open}
              aria-controls={`faq-panel-${k}`}
              onClick={() => setOpen(k === open ? -1 : k)}
              className="flex w-full items-center justify-between gap-6 py-6 text-left text-lg font-semibold text-[#0A0A0A] md:py-7"
            >
              {it.q}
              <PlusMinus open={k === open} />
            </button>
          </h3>
          <div
            id={`faq-panel-${k}`}
            className={`grid transition-[grid-template-rows] duration-300 ${k === open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
          >
            <div className="overflow-hidden">
              <p className="max-w-3xl pb-7 text-[17px] leading-7 text-black/75">{it.a}</p>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
