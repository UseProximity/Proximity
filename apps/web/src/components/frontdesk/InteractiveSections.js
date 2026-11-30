"use client";
/*
 * The Front Desk page sections that move or respond to clicks: the rotating
 * "Works with" list, the feature tabs that advance on their own, the numbered
 * slider, the "Why choose" drawer and the FAQ accordion.
 * Behaviors follow the internal reference kit (see its _kit/behaviors.js).
 */
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { BASE, CORE, FAQ, KNOWLEDGE, WHY, WORKS_WITH } from "./content";
import { Accent, Check, Heading, Label, PillButton, Section } from "./ui";

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// One name moves up every two seconds. The list is rendered twice so the loop
// can jump back to the start without a visible seam.
export function WorksWith() {
  const items = WORKS_WITH.items;
  const [i, setI] = useState(0);
  const [animate, setAnimate] = useState(true);

  useEffect(() => {
    if (prefersReducedMotion()) return undefined;
    const t = setInterval(() => setI((v) => v + 1), 2000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (i !== items.length) return undefined;
    const t = setTimeout(() => {
      setAnimate(false);
      setI(0);
      requestAnimationFrame(() => requestAnimationFrame(() => setAnimate(true)));
    }, 650);
    return () => clearTimeout(t);
  }, [i, items.length]);

  return (
    <Section id="works-with" className="!py-14 md:!py-20">
      <Label className="text-center">{WORKS_WITH.label}</Label>
      <div className="flex flex-col items-center justify-center gap-x-4 md:flex-row [--row:44px] md:[--row:64px]">
        <p className="text-[30px] font-normal leading-[var(--row)] text-[#101010] md:text-[44px]">{WORKS_WITH.lead}</p>
        <div
          className="h-[calc(var(--row)*3)] max-w-full overflow-hidden [mask-image:linear-gradient(to_bottom,transparent,black_40%,black_60%,transparent)]"
          aria-hidden
        >
          <ul
            className={animate ? "transition-transform duration-[600ms] ease-in-out" : ""}
            style={{ transform: `translateY(calc(var(--row) * ${1 - i}))` }}
          >
            {[...items, ...items].map((name, k) => (
              <li
                key={k}
                className="h-[var(--row)] whitespace-nowrap text-center text-[21px] font-normal sm:text-[30px] leading-[var(--row)] text-[#EF4444] md:text-left md:text-[44px]"
              >
                {name}
              </li>
            ))}
          </ul>
        </div>
        <p className="sr-only">{items.join(", ")}</p>
      </div>
      <p className="mx-auto mt-6 max-w-[720px] text-center text-sm text-black/60">{WORKS_WITH.note}</p>
    </Section>
  );
}

// Tabs advance every five seconds until the visitor hovers or picks one.
export function CoreFeatures() {
  const [active, setActive] = useState(0);
  const paused = useRef(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (prefersReducedMotion()) return undefined;
    const t = setInterval(() => {
      if (!paused.current) setActive((v) => (v + 1) % CORE.tabs.length);
    }, 5000);
    return () => clearInterval(t);
  }, [tick]);

  const tab = CORE.tabs[active];
  return (
    <section
      id="features"
      className="scroll-mt-20 pt-16 md:pt-24"
      onMouseEnter={() => (paused.current = true)}
      onMouseLeave={() => (paused.current = false)}
    >
      <div className="mx-auto w-full max-w-[1312px] px-5 sm:px-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <Label>{CORE.label}</Label>
            <Heading>
              {CORE.title[0]}
              <Accent>{CORE.title[1]}</Accent>
            </Heading>
          </div>
          <PillButton href={`${BASE}#waitlist`}>{CORE.cta}</PillButton>
        </div>
        <div role="tablist" aria-label="Core features" className="mt-10 flex gap-8 overflow-x-auto pb-px">
          {CORE.tabs.map((t, k) => (
            <button
              key={t.tab}
              type="button"
              role="tab"
              id={`fd-tab-${k}`}
              aria-selected={k === active}
              aria-controls="fd-tab-panel"
              onClick={() => {
                setActive(k);
                setTick((v) => v + 1);
              }}
              className={`whitespace-nowrap border-b-2 pb-3 text-xs font-medium uppercase tracking-[0.08em] transition-colors ${
                k === active ? "border-[#101010] text-[#101010]" : "border-transparent text-black/50 hover:text-[#101010]"
              }`}
            >
              {t.tab}
            </button>
          ))}
        </div>
      </div>
      <div className="bg-[#0D3349]">
        <div
          id="fd-tab-panel"
          role="tabpanel"
          aria-labelledby={`fd-tab-${active}`}
          key={active}
          className="mx-auto grid w-full max-w-[1312px] animate-[fd-fade_0.4s_ease-out] items-center gap-8 px-5 py-10 sm:px-8 md:grid-cols-2 md:py-16"
        >
          <div className="rounded-2xl bg-white/10 p-8 text-white md:p-12">
            <h3 className="text-[26px] font-normal leading-tight md:text-[32px]">{tab.title}</h3>
            <ul className="mt-6 space-y-4">
              {tab.bullets.map((b) => (
                <li key={b} className="flex items-start gap-3 text-[17px] leading-[26px] text-white/90">
                  <Check className="mt-1.5 text-[#F9A8A8]" />
                  {b}
                </li>
              ))}
            </ul>
            <PillButton href={`${BASE}#waitlist`} look="light" size="sm" className="mt-8">
              Join the waitlist
            </PillButton>
          </div>
          <div className="overflow-hidden rounded-2xl bg-white/10">
            <Image src={tab.image.src} width={tab.image.width} height={tab.image.height} alt="" className="h-auto w-full" />
          </div>
        </div>
      </div>
    </section>
  );
}

function ArrowButton({ dir, disabled, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={dir < 0 ? "Previous" : "Next"}
      className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#0D3349] transition-opacity disabled:opacity-40"
    >
      <svg viewBox="0 0 16 16" className={`h-4 w-4 ${dir < 0 ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d="M6 3l5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

// Numbered cards on a tinted panel, moved with the arrows (or by swiping).
export function KnowledgeSlider() {
  const track = useRef(null);
  const [edge, setEdge] = useState({ start: true, end: false });

  function update() {
    const el = track.current;
    if (!el) return;
    setEdge({ start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
  }
  function go(dir) {
    const el = track.current;
    if (!el) return;
    const step = el.firstElementChild ? el.firstElementChild.getBoundingClientRect().width + 32 : el.clientWidth;
    el.scrollBy({ left: dir * step, behavior: "smooth" });
  }

  return (
    <section id="knowledge" className="scroll-mt-20 bg-[#F9D5D5] px-5 py-16 sm:px-8 md:py-24">
      <div className="mx-auto w-full max-w-[1312px]">
        <div className="flex items-start justify-between gap-6">
          <Heading className="max-w-[560px]">{KNOWLEDGE.title}</Heading>
          <div className="flex flex-none gap-2 pt-2">
            <ArrowButton dir={-1} disabled={edge.start} onClick={() => go(-1)} />
            <ArrowButton dir={1} disabled={edge.end} onClick={() => go(1)} />
          </div>
        </div>
        <ol
          ref={track}
          onScroll={update}
          className="mt-14 flex snap-x gap-8 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {KNOWLEDGE.items.map((it, k) => (
            <li key={it.title} className="w-[78%] flex-none snap-start sm:w-[42%] lg:w-[30%]">
              <p className="text-base text-[#101010]">{String(k + 1).padStart(2, "0")}</p>
              <h3 className="mt-5 text-[22px] font-normal leading-[30px] text-[#101010]">{it.title}</h3>
              <p className="mt-3 text-[15px] leading-6 text-[#101010]/80">{it.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function PlusMinus({ open }) {
  return (
    <span className="relative h-3.5 w-3.5 flex-none" aria-hidden>
      <span className="absolute left-0 top-1/2 h-px w-full bg-current" />
      <span className={`absolute left-1/2 top-0 h-full w-px bg-current transition-transform duration-300 ${open ? "scale-y-0" : ""}`} />
    </span>
  );
}

// Click a row and the panel on the right changes with it. One row is always open.
export function WhyChoose() {
  const [open, setOpen] = useState(0);
  const row = WHY.rows[open];
  return (
    <Section id="why">
      <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
        <div>
          <Heading>
            {WHY.title[0]}
            <Accent>{WHY.title[1]}</Accent>
            {WHY.title[2]}
          </Heading>
          <div className="mt-10 border-t border-[#101010]">
            {WHY.rows.map((r, k) => (
              <div key={r.title} className="border-b border-[#101010]">
                <button
                  type="button"
                  aria-expanded={k === open}
                  onClick={() => setOpen(k)}
                  className={`flex w-full items-center justify-between py-5 text-left text-base font-medium transition-colors ${
                    k === open ? "text-[#101010]" : "text-black/45 hover:text-[#101010]"
                  }`}
                >
                  {r.title}
                  <PlusMinus open={k === open} />
                </button>
                <div className={`grid transition-[grid-template-rows] duration-300 ${k === open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
                  <div className="overflow-hidden">
                    <p className="max-w-md text-[17px] leading-[26px] text-[#101010]">{r.body}</p>
                    <PillButton href={`${BASE}#waitlist`} className="mb-7 mt-6">
                      Join the waitlist
                    </PillButton>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="flex min-h-[420px] items-center justify-center rounded-2xl bg-[#0D3349] p-8 md:p-16">
          <div key={open} className="w-full max-w-[420px] animate-[fd-fade_0.4s_ease-out] rounded-2xl bg-white/10 p-8 text-white md:p-10">
            <ul className="flex flex-wrap gap-2">
              {row.chips.map((c) => (
                <li key={c} className="rounded border border-white/50 px-2.5 py-1 text-xs uppercase tracking-[0.06em]">
                  {c}
                </li>
              ))}
            </ul>
            <p className="mt-16 text-[56px] font-medium leading-none text-[#F9D5D5] md:text-[68px]">{row.stat}</p>
            <p className="mt-3 text-sm text-white/85">{row.statLabel}</p>
          </div>
        </div>
      </div>
    </Section>
  );
}

export function Faq() {
  const [open, setOpen] = useState(-1);
  return (
    <Section id="faq">
      <Label>{FAQ.label}</Label>
      <Heading className="max-w-[640px]">
        {FAQ.title[0]}
        <Accent>{FAQ.title[1]}</Accent>
        {FAQ.title[2]}
      </Heading>
      <div className="mt-12">
        {FAQ.items.map((it, k) => (
          <div key={it.q} className="border-b border-black/20 transition-colors hover:border-[#101010]">
            <h3>
              <button
                type="button"
                aria-expanded={k === open}
                onClick={() => setOpen(k === open ? -1 : k)}
                className="flex w-full items-center justify-between gap-6 py-7 text-left text-lg text-[#101010] md:py-9"
              >
                {it.q}
                <PlusMinus open={k === open} />
              </button>
            </h3>
            <div className={`grid transition-[grid-template-rows] duration-300 ${k === open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
              <div className="overflow-hidden">
                <p className="max-w-[820px] pb-8 text-[17px] leading-[26px] text-[#101010]/85">{it.a}</p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}
