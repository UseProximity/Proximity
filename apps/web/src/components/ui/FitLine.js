"use client";

/*
 * One line of text that never wraps or cuts off (Wyatt, 2026-12-02): the font
 * steps down from 12px to 9px until the line fits its box. With `separator`,
 * a line still too long at 9px drops its last parts one at a time ("a · b ·
 * c" -> "a · b" -> "a"), back at the largest size that fits, so a phone keeps
 * the most important part readable. The whole text shows on hover. With
 * `rules`, a thin line runs from each side up to the text.
 *
 * Text is measured on a canvas in the element's own font, never by changing
 * the page, and refit whenever the box is resized.
 */
import { useLayoutEffect, useRef, useState } from "react";

// Largest first, in pixels and as whole class names so Tailwind keeps them.
const SIZES = [
  [12, "text-[12px]"],
  [11.5, "text-[11.5px]"],
  [11, "text-[11px]"],
  [10.5, "text-[10.5px]"],
  [10, "text-[10px]"],
  [9.5, "text-[9.5px]"],
  [9, "text-[9px]"],
];
// Room the side rules keep for themselves: two 16px rules and their gaps.
const RULES_ROOM = 2 * (16 + 8);

let canvas = null;
function textWidth(text, px, style) {
  canvas ??= document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  ctx.font = `${style.fontStyle} ${style.fontWeight} ${px}px ${style.fontFamily}`;
  return ctx.measureText(text).width;
}

export default function FitLine({ text, separator = null, rules = false, className = "" }) {
  const ref = useRef(null);
  const full = String(text ?? "");
  const [fit, setFit] = useState({ step: 0, shown: full });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // The full text, then shorter ones with the last part dropped.
    const parts = separator ? full.split(separator) : [full];
    const versions = parts.map((_, i) => parts.slice(0, parts.length - i).join(separator ?? ""));
    const refit = () => {
      const style = getComputedStyle(el);
      const room = el.clientWidth - (rules ? RULES_ROOM : 0);
      let next = { step: SIZES.length - 1, shown: versions[versions.length - 1] };
      search: for (const version of versions) {
        for (let i = 0; i < SIZES.length; i++) {
          if (textWidth(version, SIZES[i][0], style) <= room) {
            next = { step: i, shown: version };
            break search;
          }
        }
      }
      setFit((cur) => (cur.step === next.step && cur.shown === next.shown ? cur : next));
    };
    refit();
    const observer = new ResizeObserver(refit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [full, separator, rules]);

  return (
    <div ref={ref} title={full} className="flex w-full min-w-0 items-center gap-2">
      {rules && <div className="h-px min-w-4 flex-1 bg-gray-200" />}
      <p className={`min-w-0 overflow-hidden text-ellipsis whitespace-nowrap leading-snug ${SIZES[fit.step][1]} ${className}`}>
        {fit.shown}
      </p>
      {rules && <div className="h-px min-w-4 flex-1 bg-gray-200" />}
    </div>
  );
}
