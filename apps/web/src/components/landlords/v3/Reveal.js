"use client";

/*
 * Fades and lifts its children in the first time they scroll into view.
 *
 * Content is always in the server HTML and visible by default. Only blocks that
 * start below the fold are hidden, on mount, and then revealed as they enter,
 * so nothing already on screen flickers and nothing stays hidden without
 * JavaScript. Skipped entirely for people who ask for reduced motion.
 *
 * `as` picks the element (pass "li" inside a list), `delay` staggers siblings
 * in milliseconds, and `variant="scale"` grows the block in instead of lifting it.
 */
import { useEffect, useRef, useState } from "react";

const HIDDEN = {
  rise: "data-[reveal=hidden]:translate-y-8 data-[reveal=hidden]:opacity-0",
  scale: "data-[reveal=hidden]:scale-[0.94] data-[reveal=hidden]:opacity-0",
};

export default function Reveal({
  as: Tag = "div",
  delay = 0,
  variant = "rise",
  className = "",
  children,
  ...rest
}) {
  const ref = useRef(null);
  const [state, setState] = useState("idle");

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return undefined;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      return undefined;
    // Already on screen when the page loads: leave it alone.
    if (el.getBoundingClientRect().top < window.innerHeight * 0.9)
      return undefined;

    setState("hidden");
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setState("shown");
        io.disconnect();
      },
      { rootMargin: "0px 0px -12% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <Tag
      ref={ref}
      data-reveal={state}
      style={
        state === "shown" && delay
          ? { transitionDelay: `${delay}ms` }
          : undefined
      }
      className={`transition-[opacity,transform] duration-[900ms] ease-[cubic-bezier(0.2,0.7,0.2,1)] ${HIDDEN[variant]} ${className}`}
      {...rest}
    >
      {children}
    </Tag>
  );
}
