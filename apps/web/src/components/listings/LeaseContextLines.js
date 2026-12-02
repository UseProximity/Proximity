"use client";

import { answeringAbout, leaseSummary } from "@/lib/listings/leaseSummary";

/*
 * Above a listing's lease list when it was opened from a search (Wyatt,
 * 2026-12-02): how many of its leases the search kept, and a way to see the
 * rest. When none passes any more, every lease is listed and this says so.
 */
export function NarrowNote({ narrowing, onShowAll }) {
  if (!narrowing) return null;
  if (narrowing.noFit) {
    return (
      <p className="pb-3 text-xs text-gray-500">None of these match your filters exactly.</p>
    );
  }
  if (!narrowing.narrowed) return null;
  const { shown, total } = narrowing;
  return (
    <p className="pb-3 text-xs text-gray-500">
      Showing {shown} of {total} lease{total === 1 ? "" : "s"} that fit your search.{" "}
      <button
        type="button"
        onClick={onShowAll}
        className="font-medium text-red-600 underline-offset-2 hover:underline"
      >
        Show all
      </button>
    </p>
  );
}

/*
 * Beside the Contact heading, as its subtitle: the lease this message is about
 * (Wyatt, 2026-12-02), or on a listing with Proxy, "Now answering about ...".
 * "Change" goes back up to the lease list, offered only when there is more
 * than one lease to pick from.
 */
export function LeaseAbout({ lease, proxy = false, canChange = false, onChange }) {
  // With Proxy: "Now answering about the sublease · 4 or 6 months · ...".
  const text = proxy ? answeringAbout(lease) : leaseSummary(lease);
  if (!text) return null;
  return (
    <p className="flex min-w-0 items-baseline gap-2 text-sm text-gray-500">
      <span className="truncate" title={text}>{text}</span>
      {canChange && (
        <button
          type="button"
          onClick={onChange}
          className="shrink-0 text-gray-400 underline underline-offset-2 hover:text-gray-700"
        >
          Change
        </button>
      )}
    </p>
  );
}
