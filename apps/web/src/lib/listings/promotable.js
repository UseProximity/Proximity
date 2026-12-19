import { unstable_cache } from "next/cache";
import supabase from "@/lib/supabase";
import { coverageFor } from "@/lib/billing/agreements";

/*
 * Which listings the homepage and /browse may promote ("Suggested for you" and
 * "Popular"), Wyatt 2026-12-13:
 *
 *   - a listing with no photos is never promoted. The automatic Street View
 *     shot does not count (Wyatt, 2026-12-14): a Google picture of the outside
 *     is the card this rule exists to hide, fallback included;
 *   - listings covered by a signed marketing agreement are preferred: when at
 *     least MIN_COVERED of the candidates are covered, only covered ones show;
 *   - when fewer than that are covered, the photo rule alone applies.
 *
 * "Covered" is exactly the billing rule (lib/billing/coverage.js): the holder's
 * master is signed and still valid, and the property is on its Exhibit A or a
 * signed amendment. A building counts when ANY landlord with an offering there
 * has it covered. coverageFor() answers this one landlord at a time, so the set
 * is built by running it for every landlord with a covered row, and cached for
 * 5 minutes like the listing feed: a new or ended agreement shows within that.
 */
export const MIN_COVERED = 2;

// photoCount comes from buildListing (api/listings/route.js). A listing built
// without it has no way to tell a real photo from Street View, so it is not
// promoted.
export const hasPhotos = (listing) => (listing?.photoCount ?? 0) > 0;

// Landlords coverageFor is run for at once.
const BATCH = 5;
// Supabase answers at most 1,000 rows a request (same paging as coverage.js).
const PAGE = 1000;

async function coveredLandlordIds(db) {
  const ids = new Set();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from("agreement_coverage")
      .select("id, user_id")
      .eq("status", "covered")
      .is("released_at", null)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    for (const r of data ?? []) if (r.user_id) ids.add(r.user_id);
    if (!data || data.length < PAGE) return [...ids];
  }
}

/*
 * A landlord whose coverage cannot be read is skipped and logged: their
 * listings count as uncovered while everyone else's still count.
 */
export async function loadCoveredListingIds(db = supabase, now = new Date()) {
  const landlords = await coveredLandlordIds(db);
  const ids = new Set();
  for (let i = 0; i < landlords.length; i += BATCH) {
    const batch = landlords.slice(i, i + BATCH);
    const results = await Promise.allSettled(batch.map((id) => coverageFor(db, id, now)));
    results.forEach((r, j) => {
      if (r.status === "rejected") {
        console.error(`[promotable] coverage failed for landlord ${batch[j]}:`, r.reason?.message ?? r.reason);
        return;
      }
      for (const listingId of r.value.covered.keys()) ids.add(String(listingId));
    });
  }
  return [...ids];
}

const cachedCovered = unstable_cache(
  async () => loadCoveredListingIds(),
  ["covered-listing-ids"],
  { revalidate: 300, tags: ["listings", "agreements"] }
);

/*
 * The covered listing ids as a Set, or null when the lookup failed. Null means
 * "unknown": callers fall back to the photo rule, so a failed query never
 * empties a section.
 */
export async function getCoveredListingIds() {
  try {
    return new Set(await cachedCovered());
  } catch (err) {
    console.error("[promotable] covered listing lookup failed:", err?.message ?? err);
    return null;
  }
}

/*
 * Narrow an already ranked list (best first, photos already required) to what
 * may be promoted: the covered ones when at least MIN_COVERED are, else all of
 * them. `idOf` reads an item's listing id.
 */
export function preferCovered(ranked, covered, idOf = (x) => x) {
  if (!covered) return ranked;
  const onlyCovered = ranked.filter((x) => covered.has(String(idOf(x))));
  return onlyCovered.length >= MIN_COVERED ? onlyCovered : ranked;
}
