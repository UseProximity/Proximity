"use client";

/*
 * The interactive half of the How it works section: a numbered timeline row
 * that drives a horizontal card slider (prev/next arrows below lg only). Cards and their
 * UI mocks are rendered on the server and passed in as `steps`.
 *
 * The slider is a native scroll container (so touch swipe and trackpads work),
 * and the active stop follows the scroll position. Clicking a stop or an arrow
 * scrolls to that card; arrow keys move along the timeline. Below lg the
 * timeline is hidden and a compact counter (01 / 04 plus the step name) sits
 * next to the arrows instead. On desktop, round arrows sit on the card row's edges.
 *
 * Autoplay (Ben, 2026-12-18): while the section is on screen it moves to the
 * next step every few seconds and fills the active timeline segment as a
 * timer. Hovering or focusing pauses it; any click, swipe, sideways scroll or
 * arrow press stops it for good. Off for people who ask for reduced motion.
 */
import { useCallback, useEffect, useRef, useState } from "react";

const DWELL_MS = 6000;

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function Chevron({ flip }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`h-5 w-5 ${flip ? "rotate-180" : ""}`}
    >
      <path
        d="M9 5l7 7-7 7"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CheckBadge() {
  return (
    <span
      aria-hidden="true"
      className="absolute right-5 top-5 flex h-7 w-7 items-center justify-center rounded-full border-[1.5px] border-[#0A0A0A] text-[#0A0A0A] transition-colors duration-300 group-data-[active=true]/card:border-[#E82027] group-data-[active=true]/card:bg-[#E82027] group-data-[active=true]/card:text-white lg:right-[30px] lg:top-[30px] lg:h-[34px] lg:w-[34px]"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className="h-4 w-4 lg:h-[18px] lg:w-[18px]"
      >
        <path
          d="M5 12.5l4.5 4.5L19 7.5"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

// Desktop only: round arrows on the card row's edges, over the cards.
function EdgeArrow({ side, hidden, onClick }) {
  const next = side === "next";
  return (
    <button
      type="button"
      onClick={onClick}
      tabIndex={hidden ? -1 : 0}
      aria-hidden={hidden || undefined}
      aria-controls="hiw-slider"
      aria-label={next ? "Next step" : "Previous step"}
      className={`absolute top-1/2 z-10 hidden h-14 w-14 -translate-y-1/2 items-center justify-center rounded-full bg-white text-[#0A0A0A] shadow-[0_12px_30px_-10px_rgba(10,10,10,0.35)] ring-1 ring-black/10 transition-[opacity,background-color,color] duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E82027] lg:flex [@media(hover:hover)]:hover:bg-[#E82027] [@media(hover:hover)]:hover:text-white ${
        next
          ? "right-6 xl:right-10"
          : "left-[max(1rem,calc((100%-var(--lp-max,1200px))/2-28px))]"
      } ${hidden ? "pointer-events-none opacity-0" : "opacity-100"}`}
    >
      <Chevron flip={!next} />
    </button>
  );
}

const SCROLL_PAD =
  "pl-5 pr-5 scroll-pl-5 sm:pl-8 sm:pr-8 sm:scroll-pl-8 lg:pl-[max(2.5rem,calc((100%-var(--lp-max,1200px))/2))] lg:pr-[max(2.5rem,calc((100%-var(--lp-max,1200px))/2))] lg:scroll-pl-[max(2.5rem,calc((100%-var(--lp-max,1200px))/2))]";

export default function StepSlider({ steps }) {
  const [active, setActive] = useState(0);
  const [seen, setSeen] = useState(null);
  const [atEnd, setAtEnd] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [inView, setInView] = useState(false);
  const [paused, setPaused] = useState(false);
  const [motionOk, setMotionOk] = useState(false);
  const rootRef = useRef(null);
  const scrollerRef = useRef(null);
  const cardRefs = useRef([]);
  const stopRefs = useRef([]);
  const lockRef = useRef(null);
  const count = steps.length;
  const last = count - 1;

  const cardLeft = useCallback((i) => {
    const scroller = scrollerRef.current;
    const card = cardRefs.current[i];
    if (!scroller || !card) return 0;
    const pad = parseFloat(getComputedStyle(scroller).paddingLeft) || 0;
    return Math.max(0, card.offsetLeft - pad);
  }, []);

  const go = useCallback(
    (i) => {
      const next = Math.min(Math.max(i, 0), last);
      const scroller = scrollerRef.current;
      setActive(next);
      if (!scroller) return;
      const max = scroller.scrollWidth - scroller.clientWidth;
      // Ignore scroll events from our own smooth scroll, so the stop the user
      // picked stays active even when the slider cannot travel all the way.
      clearTimeout(lockRef.current);
      lockRef.current = setTimeout(() => {
        lockRef.current = null;
      }, 800);
      scroller.scrollTo({
        left: Math.min(cardLeft(next), max),
        behavior: prefersReducedMotion() ? "auto" : "smooth",
      });
    },
    [cardLeft, last],
  );

  // Follow the scroll position when the user swipes or scrolls the slider.
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return undefined;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const max = scroller.scrollWidth - scroller.clientWidth;
        const x = scroller.scrollLeft;
        setAtEnd(x >= max - 2);
        if (lockRef.current) return;
        if (x >= max - 2) {
          setActive(last);
          return;
        }
        let best = 0;
        let bestDist = Infinity;
        for (let i = 0; i <= last; i += 1) {
          const d = Math.abs(cardLeft(i) - x);
          if (d < bestDist) {
            bestDist = d;
            best = i;
          }
        }
        setActive(best);
      });
    };
    onScroll();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      scroller.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [cardLeft, last]);

  // Reveal each card's mock the first time the card is mostly in view.
  useEffect(() => {
    if (prefersReducedMotion() || typeof IntersectionObserver === "undefined")
      return undefined;
    setSeen((s) => s ?? Array.from({ length: count }, () => false));
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (!e.isIntersecting) return;
          const i = Number(e.target.dataset.index);
          setSeen((s) =>
            s && !s[i] ? s.map((v, j) => (j === i ? true : v)) : s,
          );
          io.unobserve(e.target);
        });
      },
      { threshold: 0.55 },
    );
    cardRefs.current.forEach((c) => c && io.observe(c));
    return () => io.disconnect();
  }, [count]);

  useEffect(() => {
    setMotionOk(!prefersReducedMotion());
    const root = rootRef.current;
    if (!root || typeof IntersectionObserver === "undefined") return undefined;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), {
      threshold: 0.45,
    });
    io.observe(root);
    return () => io.disconnect();
  }, []);

  const autoOn = motionOk && !stopped;
  const running = autoOn && inView && !paused;

  useEffect(() => {
    if (!running) return undefined;
    const t = setTimeout(() => go(active === last ? 0 : active + 1), DWELL_MS);
    return () => clearTimeout(t);
  }, [running, active, last, go]);

  const stop = () => setStopped(true);
  const onWheel = (e) => {
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) stop();
  };

  const onStopKey = (e, i) => {
    const map = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: last };
    if (!(e.key in map)) return;
    e.preventDefault();
    stop();
    const target = Math.min(Math.max(map[e.key], 0), last);
    go(target);
    stopRefs.current[target]?.focus();
  };

  return (
    <div
      ref={rootRef}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      {/* Timeline */}
      <div className="mx-auto max-w-[var(--lp-max,1200px)] px-5 sm:px-8 lg:px-10 xl:px-0">
        {/* Full timeline on desktop; phones get the compact counter in the arrow row. */}
        <ol aria-label="Steps" className="mt-[74px] hidden lg:flex">
          {steps.map((s, i) => {
            const on = i === active;
            const done = i <= active;
            return (
              <li key={s.label} className="flex-1">
                <button
                  ref={(el) => {
                    stopRefs.current[i] = el;
                  }}
                  type="button"
                  onClick={() => {
                    stop();
                    go(i);
                  }}
                  onKeyDown={(e) => onStopKey(e, i)}
                  aria-controls={`hiw-card-${i}`}
                  aria-current={on ? "step" : undefined}
                  className="group/stop block w-full rounded-sm pb-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E82027] focus-visible:ring-offset-4 focus-visible:ring-offset-white"
                >
                  <span
                    className={`block text-[16px] font-semibold leading-[22px] tabular-nums transition-colors duration-[260ms] ease-out lg:text-[18px] lg:leading-[26px] ${
                      on
                        ? "text-[#C0181E]"
                        : "text-black/60 [@media(hover:hover)]:group-hover/stop:text-black"
                    }`}
                  >
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="relative mt-2 block h-px bg-black/20 lg:mt-[10px]">
                    {on && autoOn ? (
                      <span
                        key={active}
                        className={`absolute -top-[0.5px] left-0 h-[2px] w-full origin-left animate-lp-fill bg-[#E82027] [animation-duration:6000ms] ${
                          running ? "" : "[animation-play-state:paused]"
                        }`}
                      />
                    ) : (
                      <span
                        className={`absolute -top-[0.5px] left-0 h-[2px] w-full origin-left bg-[#E82027] motion-safe:transition-transform motion-safe:duration-[260ms] motion-safe:ease-out ${
                          done ? "scale-x-100" : "scale-x-0"
                        }`}
                      />
                    )}
                  </span>
                  <span
                    className={`mt-5 block pr-4 text-[18px] font-bold leading-[22px] tracking-[-0.01em] transition-colors duration-[260ms] ease-out lg:mt-[30px] lg:text-[24px] lg:leading-[26px] ${
                      on
                        ? "text-[#0A0A0A]"
                        : "text-black/60 [@media(hover:hover)]:group-hover/stop:text-black"
                    }`}
                  >
                    {s.label}
                  </span>
                  <span
                    className={`mt-0.5 block pr-4 text-[14px] leading-5 transition-colors duration-[260ms] ease-out lg:text-[16px] lg:leading-[24px] ${
                      on ? "text-[#0A0A0A]" : "text-black/60"
                    }`}
                  >
                    {s.sub}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>

        {/* Phones and tablets: compact step counter plus arrows. Desktop uses the timeline alone. */}
        <div className="mt-8 flex items-center gap-2 lg:hidden">
          <p aria-live="polite" className="mr-auto min-w-0">
            <span className="block text-[15px] font-semibold leading-5 tabular-nums text-[#0A0A0A]">
              <span className="text-[#C0181E]">
                {String(active + 1).padStart(2, "0")}
              </span>
              <span className="text-black/60">
                {" "}
                / {String(count).padStart(2, "0")}
              </span>
            </span>
            <span className="mt-0.5 block truncate text-[15px] font-bold leading-5 tracking-[-0.01em] text-[#0A0A0A]">
              {steps[active].label}
            </span>
          </p>
          <button
            type="button"
            onClick={() => {
              stop();
              go(active - 1);
            }}
            disabled={active === 0}
            aria-controls="hiw-slider"
            aria-label="Previous step"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#0A0A0A] ring-1 ring-black/10 transition-[background-color,color,opacity] duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E82027] disabled:cursor-default disabled:opacity-40 [@media(hover:hover)]:enabled:hover:bg-[#E82027] [@media(hover:hover)]:enabled:hover:text-white [@media(hover:hover)]:enabled:hover:ring-[#E82027]"
          >
            <Chevron flip />
          </button>
          <button
            type="button"
            onClick={() => {
              stop();
              go(active + 1);
            }}
            disabled={active === last && atEnd}
            aria-controls="hiw-slider"
            aria-label="Next step"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#0A0A0A] ring-1 ring-black/10 transition-[background-color,color,opacity] duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E82027] disabled:cursor-default disabled:opacity-40 [@media(hover:hover)]:enabled:hover:bg-[#E82027] [@media(hover:hover)]:enabled:hover:text-white [@media(hover:hover)]:enabled:hover:ring-[#E82027]"
          >
            <Chevron />
          </button>
        </div>
      </div>

      {/* Card slider: bleeds to the right edge of the viewport, like the reference. */}
      <div className="relative">
        <div
          id="hiw-slider"
          ref={scrollerRef}
          onPointerDown={stop}
          onTouchStart={stop}
          onWheel={onWheel}
          role="region"
          aria-roledescription="carousel"
          aria-label="How it works, step by step"
          className={`relative mt-6 flex snap-x snap-mandatory gap-[10px] overflow-x-auto pb-2 [scrollbar-width:none] sm:gap-4 lg:mt-10 lg:gap-[25px] [&::-webkit-scrollbar]:hidden ${SCROLL_PAD}`}
        >
          {steps.map((s, i) => (
            <article
              key={s.title}
              id={`hiw-card-${i}`}
              ref={(el) => {
                cardRefs.current[i] = el;
              }}
              data-index={i}
              data-active={i === active}
              data-seen={seen ? String(seen[i]) : undefined}
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${steps.length}: ${s.title}`}
              className="group/card relative flex w-[min(82vw,340px)] shrink-0 snap-start flex-col justify-start overflow-hidden rounded-[8px_8px_8px_22px] bg-[#FDECEC] p-5 sm:w-[440px] lg:w-[var(--lp-card,568px)] lg:rounded-[12px_12px_12px_30px] lg:p-[30px]"
            >
              <CheckBadge />
              <div>
                <h3 className="w-[calc(100%-40px)] text-[20px] font-extrabold leading-[24px] tracking-[-0.02em] text-[#0A0A0A] lg:w-[calc(100%-54px)] lg:text-[26px] lg:leading-[30px]">
                  {s.title}
                </h3>
              </div>
              <div className="mt-8 flex flex-1 flex-col justify-center lg:mt-10">
                {s.mock}
              </div>
            </article>
          ))}
        </div>
        <EdgeArrow
          side="prev"
          hidden={active === 0}
          onClick={() => {
            stop();
            go(active - 1);
          }}
        />
        <EdgeArrow
          side="next"
          hidden={active === last && atEnd}
          onClick={() => {
            stop();
            go(active + 1);
          }}
        />
      </div>
    </div>
  );
}
