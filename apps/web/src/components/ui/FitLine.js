"use client";

/*
 * One line of text that never wraps: the font steps down until the line fits
 * its box (Wyatt, 2026-12-02), from 12px to 9px. Past the smallest step the
 * end is cut with "...", and the whole text shows on hover. Refits when the
 * box is resized.
 */
import { useLayoutEffect, useRef, useState } from "react";

// Largest first. Whole class names, so Tailwind keeps them.
const SIZES = ["text-[12px]", "text-[11.5px]", "text-[11px]", "text-[10.5px]", "text-[10px]", "text-[9.5px]", "text-[9px]"];

export default function FitLine({ text, className = "" }) {
  const ref = useRef(null);
  const [step, setStep] = useState(0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      // Try each size on the element itself, keep the first that fits.
      let chosen = SIZES.length - 1;
      for (let i = 0; i < SIZES.length; i++) {
        el.classList.remove(...SIZES);
        el.classList.add(SIZES[i]);
        if (el.scrollWidth <= el.clientWidth) {
          chosen = i;
          break;
        }
      }
      el.classList.remove(...SIZES);
      el.classList.add(SIZES[chosen]);
      setStep(chosen);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el.parentElement ?? el);
    return () => observer.disconnect();
  }, [text]);

  return (
    <p
      ref={ref}
      title={text}
      className={`overflow-hidden text-ellipsis whitespace-nowrap leading-snug ${SIZES[step]} ${className}`}
    >
      {text}
    </p>
  );
}
