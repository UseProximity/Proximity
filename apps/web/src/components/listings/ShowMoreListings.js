"use client";

import { useEffect, useRef } from "react";

/*
 * The foot of a /browse card list that still has cards left to build. /browse
 * used to build every listing card at once (about 480, twice over for the
 * desktop and phone layouts), which a phone had to finish before the page
 * responded. Now it builds a batch, and this asks for the next one as the
 * reader scrolls near the bottom of `rootRef`, the list's own scroll box.
 * The button does the same for anyone who gets here before that kicks in.
 */
export const LISTING_BATCH = 24;

export default function ShowMoreListings({ rootRef, remaining, onMore }) {
  const ref = useRef(null);
  // The latest handler, so the observer is not rebuilt on every render.
  const onMoreRef = useRef(onMore);
  onMoreRef.current = onMore;

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) onMoreRef.current();
      },
      // About two screens early, so the next cards are ready before they show.
      { root: rootRef?.current ?? null, rootMargin: "0px 0px 1600px 0px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
    // Re-observed after each batch: a sentinel still in range fires again.
  }, [rootRef, remaining]);

  return (
    <div ref={ref} className="flex justify-center py-4">
      <button
        type="button"
        onClick={() => onMore()}
        className="rounded-full border border-gray-300 bg-white px-5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
      >
        Show more listings ({remaining})
      </button>
    </div>
  );
}
