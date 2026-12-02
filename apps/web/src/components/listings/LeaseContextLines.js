"use client";

import { aboutLandlord, landlordSummary } from "@/lib/listings/leaseSummary";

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
 * Beside the Contact heading, as its subtitle: what the landlord being
 * messaged offers here (Wyatt, 2026-12-02), "2 leases · 2, 3 bed · 12
 * months". On a listing with Proxy (proxyName given, even as null), "About
 * Isabella's 2 leases · ...". Small, and it wraps rather than being cut off.
 * "Change" goes back up to the lease list, offered when more than one
 * landlord has leases here.
 */
export function LeaseAbout({ offerings, proxyName = undefined, canChange = false, onChange }) {
  const text = proxyName !== undefined ? aboutLandlord(proxyName, offerings) : landlordSummary(offerings);
  if (!text) return null;
  return (
    <p className="min-w-0 text-xs leading-snug text-gray-500">
      {text}
      {canChange && (
        <>
          {" "}
          <button
            type="button"
            onClick={onChange}
            className="whitespace-nowrap text-gray-400 underline underline-offset-2 hover:text-gray-700"
          >
            Change
          </button>
        </>
      )}
    </p>
  );
}
