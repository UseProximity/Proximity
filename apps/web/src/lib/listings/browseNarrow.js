/*
 * The search a listing was opened from, carried into its lease list (Wyatt,
 * 2026-12-02).
 *
 * A building can pass browse's filters on one lease alone: University Square
 * showed up for a semester search because of one student's 6 month sublease,
 * beside the company's 12 month leases on the same unit. Opening the listing
 * then listed every lease, and the student wrote to both owners. So a listing
 * opened from a filtered search lists only the leases that passed it, with a
 * way to see the rest.
 *
 * The search rides in the URL as ?lf=<json> (encodeLeaseFilters), so a reload,
 * back/forward and a shared link open the same list. Browse sets it when a
 * listing is opened from a filtered search, and a Find Your Place card sets it
 * from the student's answers (the same filters "Browse All Matches" applies).
 *
 * For this visit only: the student's saved lease picks are never changed.
 *
 * Pure on purpose: browseNarrow.test.js covers it.
 */
import { leaseMatches } from "@proximity/shared";

// The browse filters that decide which leases on a listing fit. The rest
// (distance, amenities, home type) are about the building, which already passed.
const LEASE_KEYS = [
  "minRent",
  "maxRent",
  "furnished",
  "leaseAvailability",
  "moveInMonth",
  "moveInDay",
  "moveInDate",
  "subleaseOnly",
  "bedrooms",
  "maxBedrooms",
  "bathrooms",
  "maxBathrooms",
];

const unset = (v) => v === "" || v == null || v === false || (Array.isArray(v) && !v.length);

// Only plain values: a string, a number, true, or a list of strings.
function cleanValue(v) {
  if (typeof v === "string") return v.slice(0, 40);
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  if (v === true) return true;
  if (Array.isArray(v)) {
    const list = v.filter((x) => typeof x === "string").map((x) => x.slice(0, 40)).slice(0, 12);
    return list.length ? list : null;
  }
  return null;
}

function pickLeaseFilters(filters) {
  const out = {};
  for (const key of LEASE_KEYS) {
    const v = filters?.[key];
    if (unset(v)) continue;
    const clean = cleanValue(v);
    if (clean != null) out[key] = clean;
  }
  return out;
}

/** The ?lf= value for a set of browse filters, or null when none is a lease filter. */
export function encodeLeaseFilters(filters) {
  const picked = pickLeaseFilters(filters);
  return Object.keys(picked).length ? JSON.stringify(picked) : null;
}

/** Browse filters back from ?lf=, or null for anything missing or malformed. */
export function decodeLeaseFilters(text) {
  if (!text) return null;
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const picked = pickLeaseFilters(parsed);
    return Object.keys(picked).length ? picked : null;
  } catch {
    return null;
  }
}

/** What the URL asks the lease list to narrow to: { filters }, or null. */
export function narrowFromParams(params) {
  const filters = decodeLeaseFilters(params?.get?.("lf"));
  return filters ? { filters } : null;
}

const num = (v) => (v === "" || v == null ? null : Number(v));

// Beds and baths, as browse reads them: a unit that never recorded its count is
// no answer to "2 bedrooms".
function unitFits(unit, f) {
  const checks = [
    [num(f.bedrooms), num(f.maxBedrooms), unit?.bedrooms],
    [num(f.bathrooms), num(f.maxBathrooms), unit?.bathrooms],
  ];
  for (const [min, max, have] of checks) {
    if (min == null && max == null) continue;
    if (have == null) return false;
    if (min != null && have < min) return false;
    if (max != null && have > max) return false;
  }
  return true;
}

const leaseCount = (groups) => groups.reduce((n, g) => n + g.leases.length, 0);

// Every lease that fits, plan by plan, in the order given.
function keepFitting(groups, narrow) {
  const fits = (unit, lease) => unitFits(unit, narrow.filters) && leaseMatches(lease, narrow.filters);
  const termAsked = !!narrow.filters.leaseAvailability?.length;
  return groups
    .map((g) => {
      const leases = g.leases.filter((l) => fits(g.unit, l));
      if (!termAsked) return { ...g, leases };
      // A lease that never stated its length passes a length filter (an unstated
      // term is not a wrong one), but it ranks after the ones that said so
      // (Wyatt, 2026-12-02).
      const stated = (l) => (Array.isArray(l.leaseTermMonths) && l.leaseTermMonths.length ? 0 : 1);
      return { ...g, leases: leases.map((l, i) => [l, i]).sort((a, b) => stated(a[0]) - stated(b[0]) || a[1] - b[1]).map(([l]) => l) };
    })
    .filter((g) => g.leases.length);
}

/**
 * The lease list as the search it came from narrows it.
 *
 *   groups     the list as the student's saved picks already have it
 *   allGroups  every lease on the listing, picks aside (used when the picks
 *              leave none of the search's leases)
 *   narrow     from narrowFromParams, or null
 *
 * Returns { groups, narrowed, noFit, shown, total }:
 *   narrowed  some leases are hidden; say how many and offer "Show all"
 *   noFit     none passed the search any more (it changed since the grid
 *             loaded): everything is shown, with a line saying so
 */
export function narrowLeaseGroups(groups, allGroups, narrow) {
  const total = leaseCount(allGroups ?? groups);
  const none = { groups, narrowed: false, noFit: false, shown: leaseCount(groups), total };
  if (!narrow) return none;

  let kept = keepFitting(groups, narrow);
  if (!kept.length && allGroups) kept = keepFitting(allGroups, narrow);
  // Every lease, as the note says, not the saved picks' cut (PR #493 review).
  if (!kept.length) {
    const every = allGroups ?? groups;
    return { ...none, groups: every, shown: leaseCount(every), noFit: true };
  }

  const shown = leaseCount(kept);
  if (shown >= total) return { ...none, groups: kept, shown };
  return { groups: kept, narrowed: true, noFit: false, shown, total };
}
