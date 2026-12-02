"use client";

import { leaseSummary } from "@/lib/listings/leaseSummary";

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
 * Over the contact box: the lease this message is about (Wyatt, 2026-12-02).
 * "Change" goes back up to the lease list, offered only when there is more
 * than one lease to pick from.
 */
export function LeaseAbout({ lease, canChange = false, onChange }) {
  const summary = leaseSummary(lease);
  if (!summary) return null;
  return (
    <div className="mb-4 flex items-baseline gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-700">
      <span className="shrink-0 font-semibold uppercase tracking-wide text-gray-400">About</span>
      <span className="min-w-0 flex-1">{summary}</span>
      {canChange && (
        <button
          type="button"
          onClick={onChange}
          className="shrink-0 font-medium text-red-600 underline-offset-2 hover:underline"
        >
          Change
        </button>
      )}
    </div>
  );
}
