"use client";

/*
 * Tabbed product tour for /landlords (client part of v3/Tour.js).
 *
 * Ported from Guesty's tabbed content block: a row of tabs with an underline
 * on the active one, and a panel whose text rises in on switch (30px, 1s,
 * cubic-bezier(0.25, 1, 0.5, 1), staggered 0 / 0.2s / 0.4s). Two tabs only, so
 * there is no auto-advance. On desktop the panels share one grid cell so the
 * canvas keeps a fixed height; on phones only the active panel is in the
 * layout, so the canvas fits the mock. Inactive panels are inert. The mocks
 * arrive pre-rendered from the server.
 */
import { useRef, useState } from "react";

const EASE = "ease-[cubic-bezier(0.25,1,0.5,1)]";
const WRAP = "mx-auto w-full max-w-[1200px]";

function Rise({ on, delay = "", className = "", children }) {
  return (
    <div
      className={`${className} ${
        on
          ? `translate-y-0 opacity-100 transition-[opacity,transform] duration-1000 ${EASE} ${delay}`
          : "translate-y-[30px] opacity-0 transition-none"
      } motion-reduce:translate-y-0 motion-reduce:transition-none`}
    >
      {children}
    </div>
  );
}

export default function TourTabs({ tabs, caption }) {
  const [active, setActive] = useState(0);
  const tabRefs = useRef([]);

  const onKeyDown = (e) => {
    const last = tabs.length - 1;
    const next = { ArrowRight: active + 1, ArrowDown: active + 1, ArrowLeft: active - 1, ArrowUp: active - 1, Home: 0, End: last }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const i = (next + tabs.length) % tabs.length;
    setActive(i);
    tabRefs.current[i]?.focus();
  };

  return (
    <div>
      <div className="px-[5%]">
        <div
          role="tablist"
          aria-label="Product tour"
          onKeyDown={onKeyDown}
          className={`${WRAP} mb-6 flex gap-8 border-b border-black/10 lg:mb-8 lg:gap-12`}
        >
          {tabs.map((t, i) => {
            const on = i === active;
            return (
              <button
                key={t.id}
                ref={(el) => {
                  tabRefs.current[i] = el;
                }}
                id={`tour-tab-${t.id}`}
                type="button"
                role="tab"
                aria-selected={on}
                aria-controls={`tour-panel-${t.id}`}
                tabIndex={on ? 0 : -1}
                onClick={() => setActive(i)}
                className={`relative -mb-px flex items-center gap-3 pb-3.5 text-left text-[15px] font-semibold uppercase tracking-[0.06em] transition-colors duration-[260ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E82027] focus-visible:ring-offset-4 lg:pb-4 lg:text-[16px] lg:leading-[26px] ${
                  on ? "text-[#0A0A0A]" : "text-black/60 [@media(hover:hover)]:hover:text-[#0A0A0A]"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`font-mono text-[12px] tracking-normal ${on ? "text-[#E82027]" : "text-black/60"}`}
                >
                  {String(i + 1).padStart(2, "0")}
                </span>
                {t.label}
                <span
                  aria-hidden="true"
                  className={`absolute inset-x-0 bottom-0 h-[2px] origin-left bg-[#E82027] transition-transform duration-500 ${EASE} motion-reduce:transition-none ${
                    on ? "scale-x-100" : "scale-x-0"
                  }`}
                />
              </button>
            );
          })}
        </div>
      </div>

      {/* Tinted canvas, full bleed like the reference. */}
      <div className="relative overflow-hidden bg-[#FDECEC] px-[5%] py-5 lg:py-[55px]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(80%_60%_at_85%_10%,rgba(255,255,255,0.85),transparent_60%),radial-gradient(60%_60%_at_0%_100%,rgba(232,32,39,0.10),transparent_70%)]"
        />
        <div className={`${WRAP} relative grid grid-cols-[minmax(0,1fr)]`}>
          {tabs.map((t, i) => {
            const on = i === active;
            return (
              <div
                key={t.id}
                id={`tour-panel-${t.id}`}
                role="tabpanel"
                aria-labelledby={`tour-tab-${t.id}`}
                tabIndex={on ? 0 : -1}
                inert={!on || undefined}
                className={`${on ? "flex lg:visible" : "hidden lg:invisible lg:flex"} min-w-0 flex-col gap-4 focus-visible:outline-none lg:h-[480px] lg:flex-row lg:gap-6 lg:[grid-area:1/1]`}
              >
                <div className="flex shrink-0 flex-col rounded-[24px] bg-white px-6 pb-7 pt-6 ring-1 ring-black/[0.04] lg:w-[40%] lg:rounded-[30px] lg:px-11 lg:pb-11 lg:pt-10 xl:w-[440px]">
                  <Rise on={on}>
                    <p className="text-[14px] font-bold tracking-[0.12em] text-[#C0181E]">
                      {String(i + 1).padStart(2, "0")} / {String(tabs.length).padStart(2, "0")}
                    </p>
                  </Rise>
                  <Rise on={on} delay="delay-[200ms]">
                    <h3 className="mt-4 text-[26px] font-extrabold leading-[1.1] tracking-[-0.025em] text-[#0A0A0A] lg:mt-6 lg:text-[34px]">
                      {t.title}
                    </h3>
                  </Rise>
                  <Rise on={on} delay="delay-[400ms]">
                    <p className="mt-3 max-w-[400px] text-[16px] leading-[1.5] text-black/70 lg:mt-5 lg:text-[18px] lg:leading-[26px]">
                      {t.line}
                    </p>
                  </Rise>
                </div>

                {/* Media wrapper with the inset frame the mock sits in. Sized to
                    its content on phones, fixed frame on desktop. */}
                <div className="relative h-auto min-w-0 flex-1 rounded-[24px] border border-white/80 bg-white/35 lg:rounded-[30px]">
                  <div className="relative flex items-center justify-center px-4 pb-6 pt-8 sm:px-8 sm:py-10 lg:absolute lg:inset-[28px] lg:m-0 lg:rounded-[30px] lg:border lg:border-white lg:bg-white/45 lg:p-6 xl:inset-[36px]">
                    <div
                      className={`w-full ${
                        on
                          ? `translate-y-0 scale-100 opacity-100 transition-[opacity,transform] delay-150 duration-1000 ${EASE}`
                          : "translate-y-4 scale-[0.98] opacity-0 transition-none"
                      } motion-reduce:translate-y-0 motion-reduce:scale-100 motion-reduce:transition-none`}
                    >
                      {t.mock}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <p className={`${WRAP} relative mt-4 text-[12px] text-black/60 lg:mt-5`}>{caption}</p>
      </div>
    </div>
  );
}
