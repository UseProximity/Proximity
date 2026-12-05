import supabase from "@/lib/supabase";
import { LISTING_SELECT } from "@/lib/listings/listingSelect";
import {
  isListingExcludedForViewer,
  constraintSummary,
  needsPetFriendly,
  needsParking,
  descriptionAllowsPets,
  subleaseTermMonthsFromDescription,
  isRoomShareListing,
} from "./listingConstraints";
import { leaseRentBasis } from "@/lib/listings/rentBasis";
import {
  unitIsAvailable,
  liveLeasesOf,
  publicUnits,
  isPublished,
} from "@/lib/listings/unitAvailability";
import { neighborhoodScore } from "@/lib/geo/neighborhoods";
import { fetchSaturation } from "./saturation";
import { sandboxViewerInScope, stripSandboxReviews } from "@/lib/reviewSandbox";

// "Good value" picks must still sit near the student's budget: at least this
// fraction of budget_max. Stops a high-bang-for-buck but rock-bottom listing
// (e.g. $715 against a $1,500 cap) from becoming the headline. See selectTopThree.
const VALUE_BUDGET_FLOOR = 0.75;

// Vetting multiplier on a listing's "value": rewards a proven, WELL-reviewed
// landlord and penalizes a poorly-reviewed one, so review-backed listings win
// more matches (and get contacted more) — the incentive that pushes landlords to
// collect reviews. An UNREVIEWED landlord sits at a neutral middle: not punished,
// but it loses to a comparable well-reviewed one.
const VET_UNREVIEWED = 0.6; // unproven: neutral-ish, below a well-reviewed landlord
const VET_MIN = 0.35;       // strongly, consistently POORLY reviewed: real penalty
const VET_MAX = 1.1;        // strongly, consistently WELL reviewed: a real boost
// Reviews needed to reach FULL confidence in a landlord's rating. Aggregated at
// the management level (below), so a trusted company's brand-new unit inherits its
// portfolio's track record instead of looking unproven.
const VETTING_SATURATION = 5;
// Star rating the vetting pivots around: above this lifts a listing, below it
// penalizes (scaled by how many reviews back the average).
const VETTING_PIVOT = 3.2;

// Vetting score from a review COUNT + AVERAGE rating. No/》unknown reviews -> the
// neutral unproven level; otherwise we move away from neutral toward a boost
// (good ratings) or penalty (poor ratings), scaled by confidence (review count).
function vettingScore(count, avg) {
  if (!count || avg == null) return VET_UNREVIEWED;
  const confidence = Math.min(1, count / VETTING_SATURATION);
  const v = VET_UNREVIEWED + confidence * (avg - VETTING_PIVOT) * 0.25;
  return Math.max(VET_MIN, Math.min(VET_MAX, v));
}

// Free / shared email providers — an address here identifies an INDIVIDUAL lister,
// not a company, so we must NOT group every gmail landlord into one fake entity.
const FREE_EMAIL_DOMAINS = new Set([
  "gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "aol.com", "icloud.com",
  "me.com", "msn.com", "live.com", "att.net", "comcast.net", "sbcglobal.net", "wustl.edu",
]);

// The assigned primary landlord USER for a listing (from the listing_landlords
// join), or null. This is the authoritative owner link when present.
function primaryLandlordOf(listing) {
  const rows = listing.listing_landlords;
  if (!Array.isArray(rows) || rows.length === 0) return null;
  return (rows.find((r) => r.is_primary) ?? rows[0])?.user_id ?? null;
}

// A listing's "management" key for pooling reviews across everything one
// landlord/company manages: the assigned LANDLORD USER when one exists (the
// authoritative link), else the management email — company domain for real
// companies, full address for shared-provider individuals — else the listing id.
function mgmtKeyOf(listing) {
  const ll = primaryLandlordOf(listing);
  if (ll) return `ll:${ll}`;
  const e = (listing.contact_email || "").toLowerCase().trim();
  if (!e || !e.includes("@")) return `id:${listing.id}`;
  const domain = e.split("@")[1] || "";
  return FREE_EMAIL_DOMAINS.has(domain) ? e : domain || `id:${listing.id}`;
}

function reviewAggOf(listing) {
  const rs = (listing.listing_reviews ?? []).filter((r) => !r.deleted_at && Number.isFinite(r.rating));
  return { count: rs.length, sum: rs.reduce((a, r) => a + r.rating, 0) };
}
// Pool reviews across each landlord's WHOLE portfolio (by mgmtKeyOf) and return
// vettingById: listing_id -> vetting multiplier (well-reviewed boosts, poor
// penalizes, unreviewed neutral). Computed over the full active set so a unit
// inherits its landlord's record even with 0 reviews of its own.
function mgmtReviewStats(allListings) {
  const byKey = {};
  for (const l of allListings ?? []) {
    const k = mgmtKeyOf(l);
    const a = reviewAggOf(l);
    const e = (byKey[k] ??= { count: 0, sum: 0 });
    e.count += a.count;
    e.sum += a.sum;
  }
  const vettingById = {};
  for (const l of allListings ?? []) {
    const e = byKey[mgmtKeyOf(l)] ?? { count: 0, sum: 0 };
    const avg = e.count ? Math.round((e.sum / e.count) * 10) / 10 : null;
    vettingById[l.id] = vettingScore(e.count, avg);
  }
  return { vettingById };
}

// Maps the student's #1 stated priority to the listing data dimension that
// PROVES it's satisfied. The headline pick must score near the top of the pool
// on this dimension — we give the student what they SAID they care about, not
// what's "objectively best". Priorities with no data column (social ones) map to
// null: we can't verify them, so the budget rule alone decides the headline.
const PRIORITY_TO_DIM = {
  "Close to campus": "proximity",
  "Good value": "value",
  "Great reviews": "reviews",
  "Amenities": "amenities",
  "Quiet/study": "amenities",
  "Social/parties": null,
  "Close to other WashU students": null,
};

// Human phrasing for a spinoff's standout "plus" (the secondary strength that
// makes #2/#3 variations on the headline rather than unrelated listings).
const PLUS_PHRASE = {
  value: "a better price for what you get",
  amenities: "more amenities",
  reviews: "stronger reviews",
  proximity: "a shorter walk",
};

// neighborhoodScore() and fetchSaturation() live in their own modules
// (lib/geo/neighborhoods.js, ./saturation.js) so suggested listings can import
// them without this one. Re-exported here for the matchmaking dev tools.
export { neighborhoodScore, fetchSaturation };

// Flatten the units model into a lease-like list: one entry per active priced
// unit lease, carrying the unit's physical dimensions (bedrooms/bathrooms/area)
// onto each lease so the rest of the ranking logic stays unit-agnostic.
//
// `unavailable` is excluded alongside `is_active`: a lease the owner withdrew is
// not something a student can take, and browse/detail have always dropped those.
function activeLeasesOf(listing) {
  return (listing.listing_units ?? []).flatMap((u) =>
    (u.unit_leases ?? [])
      .filter((l) => l.is_active && !l.unavailable && l.rent > 0)
      .map((l) => ({
        id: l.id ?? null,
        rent: Number(l.rent),
        rent_is_per_person: l.rent_is_per_person ?? null,
        bedrooms: u.bedrooms,
        bathrooms: u.bathrooms,
        area: u.area,
        sublease: l.sublease,
        available_from: l.available_from,
        lease_term_months: l.lease_term_months,
      }))
  );
}

/*
 * ——— Coherent unit offers ————————————————————————————————————————————————
 *
 * One OFFER = one unit paired with one live offering on it. Everything a
 * student asks about is a property of a specific offer — the bedroom count
 * belongs to the unit, the price/term/furnishing belong to the lease — so the
 * only honest way to answer "3 bedrooms under $900 each" is to find a single
 * offer that satisfies both.
 *
 * Judging those separately is the bug this replaces: the ranker took the max
 * bedroom count over the whole listing and the min per-person rent over the
 * whole listing and treated the pair as one place. A building with a 1-bed at
 * $800 and a 4-bed at $2,000/person therefore read as "4 bedrooms, $800 each",
 * and was recommended — and quoted — to groups who could never rent it. The
 * browse filters were fixed the same way; see packages/shared/src/formatters/listingFilters.js.
 *
 * A unit with no live offering still yields ONE unpriced offer, because the
 * ranker deliberately keeps listings that have room data but no published
 * price and shows them with the price unknown.
 */
function unitOffers(listing) {
  const roomShare = isRoomShareListing(listing);
  const units = listing.listing_units ?? [];
  // Fall back to every unit only when the listing marks none available, matching
  // browse: a fully-let building still shows its own room shapes.
  const open = units.filter(unitIsAvailable);
  const pool = open.length ? open : units;

  return pool.flatMap((u) => {
    const beds = Number(u.bedrooms) || 0;
    const base = { unitId: u.id ?? null, beds, bathrooms: u.bathrooms, area: u.area };
    const live = (u.unit_leases ?? []).filter((l) => l.is_active && !l.unavailable);
    if (!live.length) {
      return [{ ...base, leaseId: null, perPerson: null, unitRent: null, basis: null,
                sublease: false, termMonths: [], furnished: null, priced: false }];
    }
    return live.map((l) => {
      const money = leaseRentBasis(
        { rent: l.rent, bedrooms: beds, rent_is_per_person: l.rent_is_per_person ?? null },
        roomShare
      );
      return {
        ...base,
        leaseId: l.id ?? null,
        perPerson: money?.perPerson ?? null,
        unitRent: money?.unitRent ?? null,
        basis: money?.basis ?? null,
        sublease: !!l.sublease,
        termMonths: (l.lease_term_months ?? []).map(Number).filter(Number.isFinite),
        furnished: l.furnished ?? null,
        priced: money != null,
      };
    });
  });
}

// Whether a listing IS a sublease: it has active leases and every one of them is
// a sublease row (unit_leases.sublease). Deliberately ignores rent — a student's
// sublease post often has no listed price, and an unpriced listing still ranks on
// its room data, so a priced-leases-only check would let it slip through. Distinct
// from listings.sublease_friendly, which only means subletting is ALLOWED there.
function isSubleaseListing(listing) {
  // Withdrawn offerings get no vote. They used to: a sublease-only listing that
  // also carried one withdrawn standard lease failed `every(sublease)` and came
  // back "not a sublease", which slipped it past the default sublease exclusion
  // and put it in front of students who had asked not to see one.
  const leases = (listing?.listing_units ?? []).flatMap(liveLeasesOf);
  return leases.length > 0 && leases.every((l) => !!l.sublease);
}

// Return a copy of a listing with every SUBLEASE lease removed from its units —
// so the student is never priced on, scored on, or shown a sublease. A listing
// left with no priced lease afterward drops out naturally (minPerPerson → null).
function stripSubleaseLeases(listing) {
  return {
    ...listing,
    listing_units: (listing.listing_units ?? [])
      .map((u) => ({
        ...u,
        unit_leases: (u.unit_leases ?? []).filter((l) => !l.sublease),
      }))
      /*
       * Drop a unit whose offerings were ALL subleases. It isn't an unpriced
       * room the student might still ask about — it is a room with nothing on
       * offer that they'd accept, and leaving it in makes the listing look like
       * it has a 3-bed available when only a sublease of one ever existed.
       * A unit that never carried any lease is untouched: that really is just
       * room data with no published price.
       */
      .filter((u, i) => {
        const had = (listing.listing_units?.[i]?.unit_leases ?? []).some((l) => l.is_active && !l.unavailable);
        return !had || u.unit_leases.some((l) => l.is_active && !l.unavailable);
      }),
  };
}

// Apply the student's sublease preference to the raw listing universe before any
// pricing/scoring. Subleases are excluded BY DEFAULT: a sublease is only surfaced
// when the student said they are open to one, which Find Your Place records as
// exclude_subleases === false. (A lease being a sublease, unit_leases.sublease,
// is distinct from listings.sublease_friendly, which means subletting is allowed.)
function applySubleasePref(listings, preferences) {
  if (preferences?.exclude_subleases === false) return listings ?? [];
  // Pure-sublease listings drop entirely (even unpriced ones, which would
  // otherwise survive on room data alone); mixed listings just lose their
  // sublease leases and stay priced on the real ones.
  return (listings ?? []).filter((l) => !isSubleaseListing(l)).map(stripSubleaseLeases);
}

// The distinct lease-length options (in months) a listing actually offers across
// its active leases. Empty when no lease records carry term data.
function leaseMonthsOf(listing) {
  return [
    ...new Set(
      activeLeasesOf(listing)
        .flatMap((l) => l.lease_term_months ?? [])
        .map(Number)
        .filter(Number.isFinite)
    ),
  ];
}

// Map ONE lease-length label to a month predicate. Buckets are non-overlapping:
// semester (<=7mo), academic year (8-10mo), full year (>=11mo). "No preference"
// or anything unrecognized returns null (no constraint from that label).
// Free-form strings ("summer sublet") bucket as semester.
function leaseBucketTest(label) {
  // An exact length in months ("9 months"), from Find Your Place's "Other".
  const exact = /^(\d{1,2})\s*months?$/i.exec(String(label ?? "").trim());
  if (exact) return (m) => m === Number(exact[1]);
  if (label === "Semester only" || /\b(?:summer|semester)\b/i.test(label ?? "")) return (m) => m <= 7;
  if (/academic/i.test(label ?? "")) return (m) => m >= 8 && m <= 10;
  if (label === "Full year only") return (m) => m >= 11;
  return null;
}

// The student's lease answer is a multi-select array (e.g. ["Semester only",
// "Full year only"]) but Find Your Place and older values are a bare string. Collapse to
// the set of month predicates the student would accept.
function leaseTestsFor(pref) {
  const labels = Array.isArray(pref) ? pref : pref ? [pref] : [];
  return labels.map(leaseBucketTest).filter(Boolean);
}

// HARD gate: when the student stated a lease term, SUBLEASES are judged on the
// term their DESCRIPTION explicitly states, never on lease_term_months —
// sublease rows mostly carry the same bulk-default months array, which satisfies
// every bucket. A sublease whose description names no timeframe is never offered
// against a stated lease term. This gate never relaxes and is never suggested as
// a relaxation.
function applySubleaseTermGate(listings, tests) {
  if (!tests.length) return listings ?? [];
  const matches = (m) => tests.some((t) => t(m));
  return (listings ?? []).filter(
    (l) => !isSubleaseListing(l) || subleaseTermMonthsFromDescription(l).some(matches)
  );
}

// Whether a listing offers a lease length matching ANY of the lengths the
// student selected. Listings with NO term data pass (never assert an unknown);
// subleases pass because the description gate above already judged them. This is
// a RELAXABLE constraint: buildRankContext tags failures into the shadow pool
// instead of dropping them.
function leaseOk(listing, tests) {
  if (!tests.length) return true;
  if (isSubleaseListing(listing)) return true; // description-gated upstream
  const months = leaseMonthsOf(listing);
  return months.length === 0 || months.some((m) => tests.some((t) => t(m)));
}

// The student's furnished answer as a boolean requirement (null = no stated
// preference). Backed by the listing-level `listings.furnished` DB column —
// furnished is its own signal, NOT an amenity.
function furnishedPrefOf(preferences) {
  if (preferences?.furnished === "Yes") return true;
  if (preferences?.furnished === "No") return false;
  return null;
}

// Whether the listing satisfies the furnished preference. Unknown (null) DB
// values pass — we never assert an unknown. Relaxable, like leaseOk.
function furnishedOk(listing, furnishedPref) {
  if (furnishedPref == null) return true;
  const f = listing?.furnished;
  return f == null || f === furnishedPref;
}

// Cheapest per-person option for a listing (null if no priced lease).
// NOTE: rent on a lease is stored PER PERSON already — do not divide by beds.
// ── Rent basis: is a stored rent per person, or for the whole unit? ─────────
// unit_leases.rent carries NO flag saying which, and the data holds both
// conventions — sometimes inside the same building (LOCAL on Delmar posts its
// 3-beds by the bed at ~$1,069 and its 2-beds as a whole unit at ~$2,808). Every
// budget the student gives us is per person, so we have to infer the basis or we
// end up comparing a whole apartment's rent to one person's cap.
//
// The test: divide by the bedroom count. If one bedroom would come out below what
// any room near WashU actually rents for, the stored figure was ALREADY per
// person. The heuristic (and its MIN_PLAUSIBLE_PER_PERSON threshold) now lives
// in lib/listings/rentBasis.js, shared with the /washu landing pages; it stays
// disclosed downstream (see rentBreakdown / slimCandidate) rather than silently
// assumed.

// The cheapest per-person option in a listing, with the whole-unit price and the
// basis we inferred. null when nothing is priced.
function rentBreakdown(listing) {
  const isRoomShare = isRoomShareListing(listing);
  const rows = activeLeasesOf(listing)
    .map((l) => {
      const r = leaseRentBasis(l, isRoomShare);
      return r && { ...r, leaseId: l.id };
    })
    .filter(Boolean);
  if (rows.length === 0) return null;
  return rows.reduce((best, r) => (r.perPerson < best.perPerson ? r : best));
}

function minPerPerson(listing) {
  return rentBreakdown(listing)?.perPerson ?? null;
}

// The lease that sets a listing's cheapest per-person rent (the price
// buildRankContext ranks a listing at when no offer is resolved), so a caller
// can tell whose price it is. null when nothing is priced.
export function cheapestLeaseIdOf(listing) {
  return rentBreakdown(listing)?.leaseId ?? null;
}

// Per-person rent for a listing, rounded, for its card data.
function perPersonRentOf(listing) {
  const pp = minPerPerson(listing);
  return pp == null ? null : Math.round(pp);
}

function toGroupInt(v, fallback) {
  const n = parseInt(String(v ?? "").replace(/[^0-9]/g, ""), 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

// Parse the group_size preference into a { min, max } people range. Exported for
// Find Your Place, which annotates candidates with group fit.
//
// Deliberately permissive about the shape:
//   - "3": Find Your Place's group answer
//   - 4: a bare number
//   - "5-7" / { min, max }: a range, as the dev persona harnesses send
//
// A bare headcount is EXACT: "3" means three bedrooms, not "three or more". A
// student who taps 3 and gets shown 4-beds has been ignored, and the extra
// bedroom is money out of their pocket. An explicit range keeps only listings
// whose bedroom count sits inside it. A trailing "+" is the one open-topped form
// (nothing in the UI submits it any more; kept so old saved sessions still parse).
export function parseGroupRange(raw) {
  let min;
  let max;
  // "Studio" is one person who specifically wants a 0-bedroom unit — a closed
  // range of exactly 0 beds, so studios are matched and 1-beds are not.
  if (/^\s*studio\s*$/i.test(String(raw ?? ""))) return { min: 0, max: 0 };
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    min = toGroupInt(raw.min, 1);
    max = /\+/.test(String(raw.max)) ? Infinity : raw.max == null ? min : toGroupInt(raw.max, min);
  } else {
    const parts = String(raw ?? "").trim().split("-");
    min = toGroupInt(parts[0], 1);
    const hi = parts.length > 1 ? parts[parts.length - 1] : String(raw ?? "");
    // "N+" -> open-topped ("at least N"); anything else closes at the stated
    // upper end, and a bare "N" closes at N itself.
    max = /\+/.test(hi) ? Infinity : parts.length > 1 ? toGroupInt(hi, min) : min;
  }
  min = Math.max(1, min);
  if (max < min) max = min;
  return { min, max };
}

// Representative single group size for prose/notes ("fit all N of you") and the
// "is this even a group search?" checks. Uses the top of the range when bounded,
// otherwise the floor (matches the old "6+" -> 6 behavior).
function parseGroupSize(raw) {
  const { min, max } = parseGroupRange(raw);
  return Number.isFinite(max) ? max : min;
}

// How to name the group in prose. An exact headcount reads as "all 4 of you";
// a range ("5 to 7 of us") has no single true number, so it stays "your whole
// group" rather than asserting a headcount the student never gave.
function groupPhrase(range) {
  return range.min === range.max ? `all ${range.max} of you` : "your whole group";
}

// The bedroom count(s) that would satisfy the group, for prose.
function bedsPhrase(range) {
  return range.min === range.max ? `${range.max} bedrooms` : `${range.min} to ${range.max} bedrooms`;
}

// Whether a bedroom count falls inside the requested people range. A floor of 1
// (or lower) imposes no lower bound — a solo-friendly search fits any size up to
// the cap, mirroring the old "groupSize<=1 always fits" rule.
function bedsInGroupRange(beds, { min, max }) {
  return beds >= (min <= 1 ? 0 : min) && beds <= max;
}

// Groups of this size or larger can't be housed by ANY single unit on the market
// (nothing listed has 5+ bedrooms), so they — and only they — may take multiple
// units in the same building. Smaller groups must fit under one roof: we never
// tell three people to rent two separate apartments.
const SPLIT_MIN_GROUP = 5;

// Bedroom size taken from the listing's UNITS, independent of whether a price is
// set — so a listing with no priced lease can still be sized for group fit and
// suggested "if it fits the bill otherwise" (shown with the price unknown).
function unitMaxBeds(listing) {
  return Math.max(0, ...(listing.listing_units ?? []).map((u) => Number(u.bedrooms) || 0));
}

// The bedroom count of each rentable unit in the building (priced units when any
// exist, so we don't build a split out of units nobody can actually lease).
function unitBedSizes(listing) {
  const units = (listing.listing_units ?? []).filter((u) => (Number(u.bedrooms) || 0) > 0);
  // Live offerings only — a withdrawn lease still carries its old rent, and
  // counting it as "priced" built room-share splits out of units nobody can
  // actually lease, which is the exact thing the comment above forbids.
  const priced = units.filter((u) => liveLeasesOf(u).some((l) => l.rent > 0));
  return (priced.length ? priced : units).map((u) => Number(u.bedrooms) || 0);
}

// FLUSH split: the fewest units in this building whose bedrooms sum to EXACTLY a
// headcount the group asked for — e.g. a 2-bed plus a 3-bed for a group of five.
// Returns null when no combination lands exactly, so we never propose a split
// that strands the group paying for an empty bedroom (or leaves someone without
// one). A 0/1 subset-sum over a handful of small units, minimizing the number of
// leases they'd sign.
//
// When the student gave a RANGE ("5 to 7 of us"), every headcount in it is an
// acceptable landing spot, so we take the one needing the fewest leases and, on a
// tie, the smallest group — the cheapest honest way to house them.
function flushSplit(listing, range) {
  const lo = Math.max(2, range.min);
  const hi = Number.isFinite(range.max) ? range.max : lo;
  if (!Number.isFinite(lo) || hi < lo) return null;
  const sizes = unitBedSizes(listing);
  if (sizes.length === 0) return null;
  const fewest = new Array(hi + 1).fill(Infinity);
  fewest[0] = 0;
  for (const beds of sizes) {
    for (let sum = hi; sum >= beds; sum--) {
      if (fewest[sum - beds] + 1 < fewest[sum]) fewest[sum] = fewest[sum - beds] + 1;
    }
  }
  let best = null;
  for (let target = lo; target <= hi; target++) {
    if (Number.isFinite(fewest[target]) && (best === null || fewest[target] < best.count)) {
      best = { count: fewest[target], beds: target };
    }
  }
  return best;
}

// Bed metrics for a listing: cheapest per-person price and the biggest SINGLE
// unit (priced leases first, falling back to the units' own bedroom counts when
// nothing is priced). The single source of truth for group-fit sizing everywhere
// in the pipeline.
function bedMetrics(listing) {
  const perPerson = minPerPerson(listing);
  const pricedBeds = Math.max(0, ...activeLeasesOf(listing).map((l) => Number(l.bedrooms) || 0));
  const maxBeds = pricedBeds > 0 ? pricedBeds : unitMaxBeds(listing);
  return { perPerson, maxBeds };
}

/*
 * Which of the student's RELAXABLE constraints one offer fails. Same constraint
 * set as relaxFailures() below, but asked of a single unit+lease pair, so price,
 * term and furnishing are all read off the offering the student would actually
 * sign — and the bedroom count off the unit that offering is on.
 *
 * Unknowns never fail: an unpriced offer can't be over budget, a lease with no
 * term data can't contradict a term, and a null `furnished` asserts nothing.
 * That mirrors the listing-level rules this replaces.
 */
function offerFailures(offer, { budgetMax, leaseTests, furnishedPref }) {
  const fails = [];
  if (offer.perPerson != null && budgetMax !== Infinity && offer.perPerson > budgetMax) {
    fails.push({
      constraint: "budget",
      detail: `runs about $${Math.round(offer.perPerson - budgetMax)}/person over your $${Math.round(budgetMax)} budget`,
    });
  }
  if (leaseTests.length && offer.termMonths.length &&
      !offer.termMonths.some((m) => leaseTests.some((t) => t(m)))) {
    fails.push({ constraint: "lease_term", detail: "doesn't offer a lease length matching your term" });
  }
  if (furnishedPref != null && offer.furnished != null && offer.furnished !== furnishedPref) {
    fails.push({
      constraint: "furnished",
      detail: furnishedPref ? "isn't furnished" : "comes furnished, and you wanted unfurnished",
    });
  }
  return fails;
}

/*
 * The offer a student would actually be shown at this listing: among the units
 * that can house their group, the one whose offering breaks the fewest of their
 * stated constraints, cheapest first.
 *
 * Fewest-failures rather than strictly-passing because the shadow pool depends on
 * knowing which SINGLE constraint a listing misses — a place whose only problem
 * is being $40 over budget is still worth offering as a "if you'd stretch"
 * option, and that judgement has to be made about one real unit.
 *
 * Returns null when no unit fits the group at all; group splits (5+) are handled
 * by groupFit and keep their listing-level treatment.
 */
function bestOffer(listing, range, inputs) {
  const fitting = unitOffers(listing).filter(
    (o) => !range || bedsInGroupRange(o.beds, range)
  );
  if (!fitting.length) return null;
  return fitting
    .map((o) => ({ ...o, fails: offerFailures(o, inputs) }))
    .reduce((best, o) => {
      if (o.fails.length !== best.fails.length) return o.fails.length < best.fails.length ? o : best;
      // Cheapest among equally-compliant offers; an unpriced one never displaces
      // a real number.
      if (o.perPerson == null) return best;
      if (best.perPerson == null) return o;
      return o.perPerson < best.perPerson ? o : best;
    });
}

// How (and whether) a listing houses the requested group:
//   { fits: true,  split: null }            one unit sleeps everyone
//   { fits: true,  split: { count, beds } } a FLUSH multi-unit combo (5+ only)
//   { fits: false, split: null }            can't house them — drop it
// The upper bound on `range` keeps oversized places out so matches stay in range.
function groupFit(listing, range) {
  const { maxBeds } = bedMetrics(listing);
  if (bedsInGroupRange(maxBeds, range)) return { fits: true, split: null };
  if (range.min < SPLIT_MIN_GROUP) return { fits: false, split: null };
  const split = flushSplit(listing, range);
  return split && split.count > 1 ? { fits: true, split } : { fits: false, split: null };
}

// Whether this listing can house a group within the requested range at all.
function listingFitsGroup(listing, range) {
  return groupFit(listing, range).fits;
}

// The flush multi-unit split a group would take here, or null when one unit
// sleeps them all. Exported for Find Your Place.
export function splitFor(listing, range) {
  return groupFit(listing, range).split;
}

function avgReview(listing) {
  const ratings = (listing.listing_reviews ?? [])
    .filter((r) => !r.deleted_at && Number.isFinite(r.rating))
    .map((r) => r.rating);
  if (ratings.length === 0) return null;
  return Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10;
}

// listing_amenities is keyed 1:1 by listing_id, so Supabase returns it as a
// single OBJECT (not an array) — same as the rest of the app's amenitiesRowToArray
// helpers. The old code read `[0]` here and silently got nothing for EVERY
// listing, so the entire amenities dimension was invisible to the ranker.
const AMENITY_KEYS = [
  "air_conditioning", "dishwasher", "gym", "laundry", "mailroom", "microwave",
  "oven", "parking", "pets_allowed", "pool", "refrigerator", "rooftop",
  "storage", "stove", "study_room",
];
function amenityRowOf(listing) {
  const a = listing.listing_amenities;
  return (Array.isArray(a) ? a[0] : a) ?? null;
}
function topAmenitiesOf(listing) {
  const row = amenityRowOf(listing);
  if (!row) return [];
  return AMENITY_KEYS.filter((k) => row[k] === true).map((k) => k.replace(/_/g, " "));
}

// Walk-time destinations come from the `locations` table; each listing carries a
// row per destination. We split them into DISTINCT, non-conflated metrics so a
// med student is matched on the medical campus and a grocery-minded student on
// Schnucks — instead of collapsing every destination into one "campus" number
// (which also wrongly counted the med campus and discarded grocery entirely).
function walkTimesByCategory(listing) {
  const out = { campus: [], med: [], grocery: [], shuttle: [] };
  for (const w of listing.listing_walk_times ?? []) {
    const name = w.locations?.name ?? "";
    if (!Number.isFinite(w.minutes)) continue;
    if (name === "shuttle_nearest") out.shuttle.push(w.minutes);
    else if (/grocery|schnucks/i.test(name)) out.grocery.push(w.minutes);
    else if (/^med\s*campus/i.test(name)) out.med.push(w.minutes);
    else out.campus.push(w.minutes); // Danforth, Olin, Seigle, Sumers, Village House…
  }
  return out;
}
const minOrNull = (arr) => (arr.length ? Math.min(...arr) : null);

// Shortest walk (min) to a MAIN WashU (Danforth) campus point. Excludes the med
// campus, grocery, and the shuttle stop. null when no data — the ranker must NOT guess.
function walkToCampusMin(listing) { return minOrNull(walkTimesByCategory(listing).campus); }
// Walk (min) to the WashU MEDICAL campus — relevant to med students. null when none.
function walkToMedCampusMin(listing) { return minOrNull(walkTimesByCategory(listing).med); }
// Walk (min) to the nearest grocery (Schnucks). null when none.
function walkToGroceryMin(listing) { return minOrNull(walkTimesByCategory(listing).grocery); }
// Walk (min) to the nearest shuttle STOP — NOT a walk to campus. null when none.
function walkToShuttleMin(listing) { return minOrNull(walkTimesByCategory(listing).shuttle); }

// Assemble up to `size` listings that SPAN the spectrum rather than just the
// cheapest: the strongest candidate for each rankable dimension (price, reviews,
// campus/med/grocery proximity, amenities) plus an even stride across the price
// range. This is the key fix for "everyone gets the same cheap listing" — the
// model can only personalize over candidates it actually sees.
function buildDiversePool(items, size, vettingById = null) {
  if (items.length <= size) return items;
  const take = (arr, n) => arr.slice(0, n);
  const byPrice = [...items].sort((a, b) => a.perPerson - b.perPerson);
  const byReview = [...items].sort((a, b) => (avgReview(b.listing) ?? -1) - (avgReview(a.listing) ?? -1));
  const byCampus = [...items].sort((a, b) => (walkToCampusMin(a.listing) ?? 1e9) - (walkToCampusMin(b.listing) ?? 1e9));
  const byMed = [...items].sort((a, b) => (walkToMedCampusMin(a.listing) ?? 1e9) - (walkToMedCampusMin(b.listing) ?? 1e9));
  const byGrocery = [...items].sort((a, b) => (walkToGroceryMin(a.listing) ?? 1e9) - (walkToGroceryMin(b.listing) ?? 1e9));
  const byAmen = [...items].sort((a, b) => topAmenitiesOf(b.listing).length - topAmenitiesOf(a.listing).length);
  // Most-trusted landlords: surfaces well-managed all-rounders (strong portfolio
  // track record but never the single cheapest/closest/most-amenitied) that would
  // otherwise never enter the candidate set. Null map -> dimension contributes
  // nothing. See mgmtReviewStats.
  const byVetting = vettingById
    ? [...items].sort((a, b) => (vettingById[b.listing.id] ?? 0) - (vettingById[a.listing.id] ?? 0))
    : [];

  const picked = new Map();
  const add = (x) => { if (x && !picked.has(x.listing.id)) picked.set(x.listing.id, x); };
  take(byPrice, 6).forEach(add);
  take(byReview, 5).forEach(add);
  take(byCampus, 5).forEach(add);
  take(byMed, 3).forEach(add);
  take(byGrocery, 3).forEach(add);
  take(byAmen, 5).forEach(add);
  take(byVetting, 5).forEach(add);

  // Fill the rest with an even stride across the price distribution for spread.
  const stride = Math.max(1, Math.floor(byPrice.length / size));
  for (let i = 0; i < byPrice.length && picked.size < size; i += stride) add(byPrice[i]);
  for (let i = 0; i < byPrice.length && picked.size < size; i++) add(byPrice[i]); // top up
  return [...picked.values()].slice(0, size);
}

// Display name for a listing: its title, or — when the title is blank in the DB
// — the street line of its address (e.g. "6042 Kingsbury Ave"), so a headline
// pick never renders as an empty card.
function displayTitle(listing) {
  const t = (listing.title ?? "").trim();
  if (t) return t;
  const street = (listing.address ?? "").split(",")[0].trim();
  return street || "Untitled listing";
}

// A "same building" identity for de-duplication: distinct listing rows that share
// a title + address are the same place to a student, so the picks must never show
// two of them. Built from the fields a card actually renders.
const normKey = (s) => (s ?? "").toString().trim().toLowerCase();
function buildingKey(listing) {
  return `${normKey(displayTitle(listing))}|${normKey(listing.address)}`;
}

export function extractCardData(listing) {
  const hero = (listing.listing_images ?? []).sort(
    (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)
  )[0];
  return {
    title: displayTitle(listing),
    address: listing.address,
    hero_image_url: hero?.url ?? null,
    // Per-person, and rounded: dividing a whole-unit rent by its bedrooms lands
    // on fractions of a cent, which must never reach a card or a quoted price.
    min_rent: perPersonRentOf(listing),
    top_amenities: topAmenitiesOf(listing).slice(0, 3),
  };
}

// Slim, per-person-normalized projection sent to the ranking model. Forces it
// to reason on the right (per-person) number and to see home_type explicitly.
export function slimCandidate(listing, offer = null) {
  const leases = activeLeasesOf(listing);
  const breakdown = rentBreakdown(listing);
  /*
   * When the eligibility pass resolved a specific unit+lease for this student,
   * report THAT — the model's whole job is to pick between real options, and it
   * used to receive the building's largest bedroom count next to its cheapest
   * price anywhere. It has no way to detect that those describe different units,
   * so it quoted the combination as if it were one apartment.
   */
  const pp = offer ? offer.perPerson : breakdown?.perPerson ?? null;
  const unitRent = offer ? offer.unitRent : breakdown?.unitRent ?? null;
  const basis = offer ? offer.basis : breakdown?.basis ?? null;
  const pricedBeds = offer
    ? offer.beds
    : Math.max(0, ...leases.map((l) => Number(l.bedrooms) || 0));
  const termMonths = offer
    ? offer.termMonths
    : leases.flatMap((l) => l.lease_term_months ?? []).map(Number).filter(Number.isFinite);
  return {
    listing_id: listing.id,
    title: displayTitle(listing),
    address: listing.address,
    home_type: listing.home_types?.label ?? null,
    // null = no listed price; never invent one. Otherwise per-person monthly rent.
    per_person_rent: pp == null ? null : Math.round(pp),
    // What the whole unit costs, and whether the listing was posted per person or
    // per unit (see rentBreakdown). Lets the ranker say "$1,098 each, $3,294 for
    // the 3 bedroom" instead of quoting one number that could mean either.
    unit_rent: unitRent == null ? null : Math.round(unitRent),
    rent_basis: basis,
    /*
     * The matched unit's bedroom count when one was resolved, else the biggest
     * single unit in the building. A resolved offer is reported as-is INCLUDING
     * zero: a studio really is 0 bedrooms, and falling through to the building's
     * largest unit there would re-invent the very mismatch this fixes (a $725
     * studio was being announced as a 1-bed, which rents for $795).
     */
    bedrooms_max: offer ? offer.beds : pricedBeds > 0 ? pricedBeds : unitMaxBeds(listing),
    // Term lengths the matched offering accepts (all live offerings when no unit
    // was resolved), unique and ascending.
    lease_term_months: [...new Set(termMonths)].sort((a, b) => a - b),
    // Furnishing is a property of the OFFERING — the same unit can be let
    // furnished by one landlord and bare by another — so prefer the matched
    // lease and fall back to the property-level flag only when it says nothing.
    furnished: offer ? offer.furnished ?? listing.furnished ?? null : listing.furnished ?? null,
    // True when the place itself is offered as a sublease (someone's lease being
    // taken over). Distinct from sublease_friendly (= subletting allowed). Only
    // ever true when the student opted in to subleases — by default sublease
    // listings are removed upstream (applySubleasePref) before this runs.
    is_sublease: isSubleaseListing(listing),
    avg_review: avgReview(listing),
    amenities: topAmenitiesOf(listing),
    // null = no distance data on file — the ranker must not claim proximity.
    walk_to_campus_min: walkToCampusMin(listing),
    // Walk to the WashU MEDICAL campus (for med students) — a separate place
    // from the main campus; null when unknown.
    walk_to_med_campus_min: walkToMedCampusMin(listing),
    // Walk to the nearest grocery (Schnucks); null when unknown.
    walk_to_grocery_min: walkToGroceryMin(listing),
    // Walk to nearest shuttle stop (then a shuttle ride to campus) — distinct
    // from walking to campus; the ranker must not conflate the two.
    walk_to_shuttle_min: walkToShuttleMin(listing),
  };
}

// Deterministic weighted "fit" score per candidate, in [0,1]. This is the anchor
// that makes recommendations actually track the student's stated priorities: each
// dimension is normalized across the pool, then combined using `weights`, so
// different weight vectors yield different winners — instead of the LLM defaulting
// to one strong all-rounder for everyone. Dimensions with no data for a listing
// are skipped (never penalized or fabricated).
function computeFitScores(pool, weights, preferences, vettingById = null) {
  const w = weights ?? {};
  const reviewNorm = (l) => {
    const r = avgReview(l);
    return r == null ? null : (r - 1) / 4; // 1..5 -> 0..1
  };
  // Proximity is judged against the student's targeted place(s) — so a med
  // student scores on med-campus distance, a grocery-minded one on Schnucks.
  const targets = preferences?.proximity_targets?.length ? preferences.proximity_targets : ["campus"];
  const proxMin = (l) => {
    const vals = [];
    for (const t of targets) {
      const m = t === "med_campus" ? walkToMedCampusMin(l) : t === "grocery" ? walkToGroceryMin(l) : walkToCampusMin(l);
      if (m != null) vals.push(m);
    }
    return vals.length ? Math.min(...vals) : null;
  };
  const proxVals = pool.map(proxMin).filter((x) => x != null);
  const minW = proxVals.length ? Math.min(...proxVals) : 0;
  const maxW = proxVals.length ? Math.max(...proxVals) : 0;
  const proximityNorm = (l) => {
    const m = proxMin(l);
    if (m == null) return null;
    return maxW > minW ? 1 - (m - minW) / (maxW - minW) : 1; // closer = higher
  };
  const maxA = Math.max(0, ...pool.map((l) => topAmenitiesOf(l).length));
  const amenNorm = (l) => (maxA > 0 ? topAmenitiesOf(l).length / maxA : null);

  // Neighborhood closeness to the student's requested area(s). Null (skipped)
  // when no neighborhood was named, so it never affects students who didn't ask.
  const areas = preferences?.area ?? [];
  const neighborhoodNorm = (l) => neighborhoodScore(l, areas);

  // Quality composite from the signals we actually have for a listing
  // (reviews, amenities, proximity). Used to express VALUE as bang-for-buck.
  const qualityOf = (l) => {
    const parts = [reviewNorm(l), amenNorm(l), proximityNorm(l)].filter((x) => x != null);
    return parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : null;
  };
  // VALUE = quality delivered per dollar, normalized across the pool — NOT raw
  // cheapness. Budget is a hard gate applied elsewhere, so two listings that
  // both clear the budget are treated IDENTICALLY on price alone; we never nudge
  // a student toward the rock-bottom unit just because it's the floor. A
  // mid-priced listing loaded with amenities / strong reviews can be the better
  // value than a bare cheap one — which is what "good value" actually means.
  // Vetting confidence (Fix 1): discounts a listing's VALUE by how unproven its
  // MANAGEMENT is, so a cheap unit from a landlord with no track record can't
  // out-value a vetted one. `vettingById` is precomputed at the management level
  // (reviews pooled across the whole portfolio); fall back to this listing's own
  // reviews when no map is supplied.
  const vettingOf = (l) => {
    if (vettingById && vettingById[l.id] != null) return vettingById[l.id];
    const a = reviewAggOf(l);
    return vettingScore(a.count, a.count ? a.sum / a.count : null);
  };
  const ppvRaw = (l) => {
    const v = minPerPerson(l);
    const q = qualityOf(l);
    return v != null && v > 0 && q != null ? ((q + 0.05) / v) * vettingOf(l) : null;
  };
  const ppvVals = pool.map(ppvRaw).filter((x) => x != null);
  const minV = ppvVals.length ? Math.min(...ppvVals) : 0;
  const maxV = ppvVals.length ? Math.max(...ppvVals) : 0;
  const valueNorm = (l) => {
    const x = ppvRaw(l);
    if (x == null) return null;
    return maxV > minV ? (x - minV) / (maxV - minV) : 1; // more quality per $ = higher
  };

  // NOTE: `budget` is deliberately NOT a fit dimension. Setting a budget is a
  // gate (already applied as a hard filter), not a taste for "cheapest" — folding
  // it in here made the cheapest listing win for everyone. Only the explicit
  // "Good value" priority (-> `value`) rewards price, and only as bang-for-buck.
  const dimNorm = {
    value: valueNorm,
    reviews: reviewNorm,
    amenities: amenNorm,
    location: proximityNorm, walkability: proximityNorm,
    neighborhood: neighborhoodNorm,
  };

  const scores = {};
  // Per-listing normalized score for each data dimension (null = no data). The
  // top-pick logic uses these to verify a listing genuinely satisfies the
  // student's #1 priority before it becomes the headline.
  const dims = {};
  for (const l of pool) {
    dims[l.id] = {
      value: valueNorm(l),
      reviews: reviewNorm(l),
      amenities: amenNorm(l),
      proximity: proximityNorm(l),
      neighborhood: neighborhoodNorm(l),
    };
    let num = 0, den = 0, fbSum = 0, fbN = 0;
    for (const [dim, fn] of Object.entries(dimNorm)) {
      const norm = fn(l);
      if (norm == null) continue;
      const wt = w[dim] ?? 0;
      if (wt > 0) { num += wt * norm; den += wt; }
      // The fallback pool EXCLUDES `value` so a student who never asked about
      // price isn't silently sorted toward the cheapest unit when their chosen
      // dimensions happen to lack data. Budget stays a pure gate.
      if (dim !== "value") { fbSum += norm; fbN++; }
    }
    // Weighted score over dimensions the student cares about AND we have data for;
    // otherwise fall back to the average of available non-price signals (neutral
    // all-round), or a neutral 0.5 when we know nothing.
    scores[l.id] = den > 0 ? num / den : fbN > 0 ? fbSum / fbN : 0.5;
  }
  return { scores, dims };
}

/*
 * The whole live market, read once and shared for a short while. A Find Your
 * Place search reads it more than once (matching, commute times), so without
 * this each read is a full join over every live listing. Ten seconds covers
 * one search and back-to-back searches; a
 * listing published in that window shows up on the next read. On globalThis so
 * every route bundle on an instance shares it. Each caller gets its own copy,
 * so nothing one caller changes leaks into another's rows.
 */
const ACTIVE_LISTINGS_TTL_MS = 10_000;

function activeListingsQuery(sandbox) {
  return supabase
    .from("listings")
    .select(`${LISTING_SELECT}, listing_walk_times(minutes, locations(name))`)
    .is("deleted_at", null)
    .eq("unavailable", false)
    .not("published_at", "is", null)
    .eq("review_sandbox", sandbox);
}

// Retired units (collapsed by a property merge) are not rentable options, and
// neither are drafts. Draft offerings are dropped here too, so every check
// downstream sees only what students can.
function studentVisible(rows) {
  return rows.map((row) => ({
    ...row,
    listing_units: publicUnits(row.listing_units).map((u) => ({
      ...u,
      unit_leases: (u.unit_leases ?? []).filter(isPublished),
    })),
  }));
}

async function readActiveListings() {
  // Every live listing is ranked (Wyatt, 2026-11-10). This used to stop at 80
  // rows in no particular order, so with a few hundred live listings most of
  // the market was never considered. 1000 is PostgREST's own page ceiling.
  const { data, error } = await activeListingsQuery(false).limit(1000);
  if (error) throw new Error(`[listingFilter] Supabase fetch failed: ${error.message}`);
  const rows = data ?? [];
  // Review sandbox accounts' reviews never move a listing's rating here.
  await stripSandboxReviews(rows);
  return studentVisible(rows);
}

// Fetch the active, available listing rows with everything matching needs
// (units, leases, reviews, amenities, images, walk times). Read by Find Your
// Place's matcher (lib/findYourPlace/match.js).
export async function fetchActiveListings() {
  const cache = (globalThis.__prxActiveListings ??= { at: 0, promise: null });
  if (!cache.promise || Date.now() - cache.at > ACTIVE_LISTINGS_TTL_MS) {
    const read = readActiveListings();
    cache.at = Date.now();
    cache.promise = read;
    // A failed read is not kept: the next caller tries again.
    read.catch(() => {
      if (cache.promise === read) cache.promise = null;
    });
  }
  let rows = structuredClone(await cache.promise);
  // Never recommend a listing made by an App Store review sandbox account to a real
  // student. A sandbox student's turn (withSandboxViewer in the chat route) also gets
  // the sandbox listings, fetched on their own and never cached.
  if (sandboxViewerInScope()) {
    const { data: sandboxRows, error: sandboxErr } = await activeListingsQuery(true).limit(20);
    if (sandboxErr) console.error("[listingFilter] sandbox listing fetch failed:", sandboxErr.message);
    const extra = sandboxRows ?? [];
    await stripSandboxReviews(extra);
    rows = [...rows, ...studentVisible(extra)];
  }
  return rows;
}

// ---- Relaxable-constraint machinery (v2) -----------------------------------
// The pipeline distinguishes HARD gates (gender restriction, explicit dislikes,
// the group bed floor, sublease rules — never relaxed, never suggested) from
// RELAXABLE constraints (budget, lease length, furnished, neighborhood). A
// listing failing exactly ONE relaxable constraint isn't omitted: it lands in a
// tagged SHADOW pool so Find Your Place can offer it, saying what it misses, as
// an "if you'd relax this one thing" option when the strict pool runs short.

// Evaluate every relaxable constraint for a candidate; return the failures, each
// tagged with the constraint name and a student-facing detail phrase.
function relaxFailures(x, { budgetMax, leaseTests, furnishedPref, areas, wantsHood }) {
  const fails = [];
  if (x.perPerson != null && budgetMax !== Infinity && x.perPerson > budgetMax) {
    fails.push({
      constraint: "budget",
      detail: `runs about $${Math.round(x.perPerson - budgetMax)}/person over your $${Math.round(budgetMax)} budget`,
    });
  }
  if (!leaseOk(x.listing, leaseTests)) {
    fails.push({ constraint: "lease_term", detail: "doesn't offer a lease length matching your term" });
  }
  if (!furnishedOk(x.listing, furnishedPref)) {
    fails.push({
      constraint: "furnished",
      detail: furnishedPref ? "isn't furnished" : "comes furnished, and you wanted unfurnished",
    });
  }
  // Unknown coordinates count as "not confirmed in your neighborhoods" — the
  // disclosure keeps it honest without hard-dropping a possibly-fine listing.
  if (wantsHood && !(neighborhoodScore(x.listing, areas) > 0)) {
    fails.push({ constraint: "neighborhood", detail: "sits outside the neighborhoods you named (or I can't confirm it's inside)" });
  }
  return fails;
}

// Partition candidates into the STRICT pool (every relaxable constraint passes)
// and the tagged SHADOW pool (exactly ONE fails). Two or more failures is a
// genuinely bad fit and drops out.
function splitRelaxable(candidates, relaxInputs) {
  const strict = [];
  const shadow = [];
  for (const x of candidates) {
    /*
     * Judge the OFFER the student would take, not the building. Its price, term
     * and furnishing all belong to one real offering, so "misses exactly one
     * thing" now names something they could actually sign — rather than mixing
     * the cheap unit's rent with the big unit's bedroom count. Neighborhood is
     * a property of the address, so it stays listing-level either way.
     *
     * Candidates with no offer are the 5+ flush-split case; they keep the
     * listing-level evaluation.
     */
    const fails = x.offer
      ? [...offerFailures(x.offer, relaxInputs), ...neighborhoodFailure(x, relaxInputs)]
      : relaxFailures(x, relaxInputs);
    if (fails.length === 0) strict.push(x);
    else if (fails.length === 1) shadow.push({ ...x, relax: fails[0] });
    // Find Your Place always fills four cards, so it also wants the places
    // that miss more than one thing (it ranks them last and says what each
    // misses). `all` carries every miss.
    else if (relaxInputs.allowMultiMiss) shadow.push({ ...x, relax: { ...fails[0], all: fails } });
  }
  return { strict, shadow };
}

// The one relaxable constraint that belongs to the address rather than to any
// single offering. Unknown coordinates count as "not confirmed" — the disclosure
// keeps it honest without hard-dropping a possibly-fine listing.
function neighborhoodFailure(x, { areas, wantsHood }) {
  if (!wantsHood || neighborhoodScore(x.listing, areas) > 0) return [];
  return [{
    constraint: "neighborhood",
    detail: "sits outside the neighborhoods you named (or I can't confirm it's inside)",
  }];
}

// Shared preference-derived inputs for relaxFailures.
function relaxInputsOf(preferences) {
  const areas = Array.isArray(preferences?.area) ? preferences.area : [];
  /*
   * `_softArea` / `_softFurnished` (Find Your Place): the student mentioned a
   * neighborhood or furnishing as a wish, not a requirement. The wish still
   * scores (neighborhoodNorm reads preferences.area), it just stops being a
   * constraint a listing can fail.
   */
  return {
    budgetMax: preferences?.budget_max ?? Infinity,
    leaseTests: leaseTestsFor(preferences?.lease_term),
    furnishedPref: preferences?._softFurnished ? null : furnishedPrefOf(preferences),
    areas,
    wantsHood: !preferences?._softArea && areas.some((a) => a && a !== "No preference"),
    allowMultiMiss: preferences?._allowMultiMiss === true,
  };
}

// Apply the NEVER-RELAX gates to the raw universe and return sized candidates:
// sublease preference + sublease term gate, explicit dislikes, gender
// restriction, junk rows (no price AND no room data), the strict group bed
// floor, and the hard "description bans pets" exclusion. Everything downstream
// (strict pool, shadow pool, the coaching notes) starts from this set.
function hardEligible(allListings, preferences) {
  const groupRange = parseGroupRange(preferences?.group_size);
  const relaxInputs = relaxInputsOf(preferences);
  const { leaseTests } = relaxInputs;
  const excluded = new Set([
    // Set only by the matchmaking-edgecases dev tool, which exercises the
    // exclude-set and the backfill below.
    ...(preferences?._excluded ?? []), // places the student turned down
    ...(preferences?._narrowed ?? []), // places they answered away
    ...(preferences?._autoPruned ?? []), // places dropped for them, unasked
  ]);

  let candidates = applySubleaseTermGate(applySubleasePref(allListings, preferences), leaseTests)
    .filter((listing) => !excluded.has(listing.id) && !isListingExcludedForViewer(listing, preferences))
    .map((listing) => {
      /*
       * Size the listing on the unit the student would actually take, not on the
       * building's extremes. bedMetrics() paired the largest unit with the
       * cheapest lease anywhere in the building, which cut both ways: it quoted
       * a 3-bed at the 2-bed's price, and — far more often — hid a mixed
       * building from anyone whose group was smaller than its biggest unit.
       */
      const offer = bestOffer(listing, groupRange, relaxInputs);
      if (offer) {
        return { listing, perPerson: offer.perPerson, maxBeds: offer.beds, offer };
      }
      /*
       * No single unit fits the group. That is normal for 5+ groups, who are
       * housed by a flush multi-unit combo instead — keep them sized on the
       * building as a whole and let the group filter below decide. For everyone
       * else the group filter drops them, as it always did.
       */
      const { perPerson, maxBeds } = bedMetrics(listing);
      if (perPerson == null && maxBeds === 0) return null;
      return { listing, perPerson, maxBeds, offer: null };
    })
    .filter(Boolean);

  // STRICT bed floor (hard, never relaxed): a group under SPLIT_MIN_GROUP must
  // fit in a SINGLE unit — we won't tell three people to rent two separate
  // apartments just because the building's units add up. At 5+ (where no single
  // unit exists) a FLUSH multi-unit combo qualifies instead. ROOM-SHARES (one
  // room offered in an already-occupied unit) are hard-excluded either way:
  // whatever the unit's bedroom count claims, only one bed is actually on offer,
  // so a group can never take one.
  // Applies whenever the range actually restricts: a group (min 2+) or a studio
  // request (an exact 0-bed range). A plain solo search ("1") is open-topped and
  // filters nothing, so a single student still sees every size.
  if (groupRange.min >= 2 || Number.isFinite(groupRange.max)) {
    // bestOffer() already kept only units inside the range, so a candidate that
    // got this far has a single unit that fits. The listing-level check remains
    // for the 5+ flush-split path, where no one unit sleeps everyone.
    candidates = candidates.filter(
      (x) => x.offer != null || listingFitsGroup(x.listing, groupRange)
    );
  }
  // Room-shares are a single bed in an occupied unit, so no GROUP can ever take
  // one. A solo student (including a studio search) may still see them.
  if (groupRange.min >= 2) {
    candidates = candidates.filter((x) => !isRoomShareListing(x.listing));
  }

  // Pets: HARD-exclude any place whose description explicitly bans them.
  if (needsPetFriendly(preferences)) {
    const allowed = candidates.filter((x) => !constraintSummary(x.listing).includes("no pets"));
    if (allowed.length) candidates = allowed;
  }
  return candidates;
}

// The candidates a student is eligible for, split into the STRICT pool (fits
// everything they asked for) and the tagged SHADOW pool (misses exactly ONE
// relaxable constraint). Find Your Place reads both.
export function splitEligible(allListings, preferences) {
  const relaxInputs = relaxInputsOf(preferences);
  // hardEligible already applied the group bed floor (single unit, or a flush
  // multi-unit combo at 5+), so only the relaxable constraints are left to check.
  return splitRelaxable(hardEligible(allListings, preferences), relaxInputs);
}

// Deterministic pipeline: turn the raw listing rows into the scored, diverse
// candidate pool plus per-dimension norms and fit scores. Shared by Find Your
// Place and the matchmaking dev tools so both score the candidates identically.
// `poolSize` caps the strict pool handed back. The dev tools keep the default
// (a diverse 24); Find Your Place asks for everything and scores the whole
// field itself.
export function buildRankContext(allListings, preferences, weights, limit = 10, { poolSize = 24 } = {}) {
  const groupRange = parseGroupRange(preferences.group_size);
  const groupSize = parseGroupSize(preferences.group_size); // representative size for prose
  const relaxInputs = relaxInputsOf(preferences);
  const { budgetMax, furnishedPref } = relaxInputs;

  // NEVER-RELAX gates: sublease rules, explicit dislikes, gender restriction,
  // junk rows, the strict group bed floor, and description-level pet bans.
  const candidates = hardEligible(allListings, preferences);

  // Split the hard-eligible set into the STRICT pool (every relaxable
  // constraint passes) and the tagged SHADOW pool (exactly ONE fails — the
  // "if you'd relax this one thing" candidates). Listings failing two or more
  // relaxable constraints are genuinely bad fits and drop out.
  const split = splitRelaxable(candidates, relaxInputs);
  const allShadow = split.shadow;
  let strict = split.strict;

  // BACKFILL: the floor that keeps a pruned field from stranding the student
  // on one or two cards. Only the matchmaking-edgecases dev tool sets the prune
  // lists (`_autoPruned`, `_narrowed`); Find Your Place never does.
  //
  // So when fewer than three FIT listings remain, put pruned ones back, in
  // order of how defensible it is to revive them:
  //   1. `_autoPruned`: we dropped these for them, silently, unasked.
  //   2. `_narrowed`: they answered these away, so only as a last resort.
  // Never revived: `_excluded` (they saw it and said no). Everything here
  // still satisfies every stated constraint: the floor never reaches into the
  // shadow pool to pad a thin result.
  const backfilledById = {};
  const revive = (key) => {
    if (strict.length >= 3 || (preferences[key]?.length ?? 0) === 0) return;
    const have = new Set(strict.map((x) => x.listing.id));
    const revived = splitRelaxable(
      hardEligible(allListings, { ...preferences, [key]: [] }),
      relaxInputs
    ).strict.filter((x) => !have.has(x.listing.id));
    for (const x of revived) backfilledById[x.listing.id] = true;
    strict = [...strict, ...revived];
  };
  revive("_autoPruned");
  revive("_narrowed");

  // SHADOW IS OPT-IN. A listing that misses one of their stated constraints is
  // only ever SHOWN when its id is in `_shadowOptIn`: Find Your Place opts in
  // its whole shadow pool (it says what each one misses), the dev tools none.
  // The coaching notes below still count the FULL shadow pool, so they can say
  // "raising your budget would open up 6 more" without showing any of them.
  const optIn = new Set(preferences._shadowOptIn ?? []);
  const shadow = allShadow.filter((s) => optIn.has(s.listing.id));

  // The coaching notes below ("this is a tight combination", "raising your budget
  // would open up N more") answer ONE question: can the market satisfy what the
  // student asked for? So they judge a pool that ignores the prunes (_narrowed,
  // _autoPruned): a field thinned by our own pruning is not a hard combination,
  // and telling the student to raise their budget over it is simply wrong.
  const pruned =
    (preferences._narrowed?.length ?? 0) +
      (preferences._autoPruned?.length ?? 0) >
    0;
  const coachCandidates = pruned
    ? hardEligible(allListings, { ...preferences, _narrowed: [], _autoPruned: [] })
    : candidates;
  // Note this uses the FULL shadow pool (allShadow), not the opted-in slice: the
  // coach's job is to say what relaxing a constraint WOULD unlock, which is true
  // whether or not the student ever opted into any of it.
  const { strict: coachStrict, shadow: coachShadow } = pruned
    ? splitRelaxable(coachCandidates, relaxInputs)
    : { strict, shadow: allShadow };

  // Near-hard preferences (pets/parking, read from the free-text note): prefer
  // listings that list the amenity, but never empty the strict pool over it.
  const nearHard = (arr, pred) => { const f = arr.filter(pred); return f.length ? f : arr; };
  let preferred = strict;
  if (needsPetFriendly(preferences)) {
    // Prefer pet-friendly listings: the amenity flag OR a description that says
    // pets are allowed (the flag is unreliable — many cat-OK places are flagged
    // false), so an actually-pet-friendly listing isn't wrongly demoted.
    preferred = nearHard(
      preferred,
      (x) => amenityRowOf(x.listing)?.pets_allowed === true || descriptionAllowsPets(x.listing)
    );
  }
  if (needsParking(preferences)) {
    preferred = nearHard(preferred, (x) => amenityRowOf(x.listing)?.parking === true);
  }

  // SOFT size fit: a unit much larger than the group needs is DEMOTED in fit
  // score below rather than dropped. Now that every headcount parses to a CLOSED
  // range, the hard group gate upstream already drops oversized units, so this
  // only still fires for a legacy open-topped ("N+") session saved before that
  // change — a backstop, not the main defence.
  const sizeCap = groupRange.max + 1;
  const isOversized = (x) => {
    const beds = activeLeasesOf(x.listing).map((l) => Number(l.bedrooms) || 0).filter((b) => b > 0);
    return beds.length > 0 && Math.min(...beds) > sizeCap;
  };

  const inBudget = ({ perPerson }) => perPerson == null || budgetMax === Infinity || perPerson <= budgetMax;

  // Be honest about group fit. The strict bed floor upstream guarantees every
  // remaining listing has a SINGLE unit that sleeps the whole group — so the
  // note's job is to say when nothing on the market does (empty result), or when
  // the only big-enough places bust the budget.
  let groupNote = null;
  if (groupSize >= 2) {
    const fitInBudget = coachCandidates.filter(inBudget);
    // How we'd house them at all depends on size: under SPLIT_MIN_GROUP it's one
    // unit or nothing; at 5+ it's a flush combination of units in one building.
    const bySplit = groupSize >= SPLIT_MIN_GROUP;
    // "fitInBudget" is what we could actually SHOW them: over-budget places are
    // opt-in now, so an all-over-budget field means we show nothing, not that we
    // quietly fall back to the over-budget ones.
    if (coachCandidates.length === 0) {
      groupNote = bySplit
        ? `Heads up: I can't find a building whose units add up to ${bedsPhrase(groupRange)} right now, and I won't put you somewhere you'd pay for rooms you don't need. Try a smaller group or check back soon — new places get listed often.`
        : `Heads up: I don't have a single place with ${bedsPhrase(groupRange)} available right now, and I won't split a group your size across separate apartments. Try a smaller group or check back soon — new places get listed often.`;
    } else if (fitInBudget.length === 0) {
      const roof = bySplit ? "in the same building" : "under one roof";
      groupNote = `Heads up: nothing with room for ${groupPhrase(groupRange)} came in under $${Math.round(budgetMax)}/mo per person. Places that house your whole group ${roof} do exist just above that line — tell me if you want me to include them.`;
    }
  }

  // Tell the student plainly when their budget can't be met, instead of dressing
  // up over-budget listings as good matches.
  const priceState = (x) =>
    x.perPerson == null ? "unknown" : budgetMax === Infinity || x.perPerson <= budgetMax ? "in" : "over";
  let budgetNote = null;
  if (budgetMax !== Infinity) {
    const inCount = coachCandidates.filter((x) => priceState(x) === "in").length;
    const unknownCount = coachCandidates.filter((x) => priceState(x) === "unknown").length;
    const b = Math.round(budgetMax);
    if (inCount === 0) {
      // Over-budget places are opt-in, so we are NOT showing them here — say what
      // we have and let the student decide, rather than implying they're below.
      budgetNote =
        unknownCount > 0
          ? `Heads up: I couldn't find anything confirmed under $${b}/mo per person. A few options below don't list a price (worth asking the landlord), and everything else on the market right now runs over $${b} — say the word and I'll show you those too.`
          : `Heads up: nothing came in under $${b}/mo per person right now. There are places just above that line, so tell me if you'd like to see them and I'll widen the search.`;
    } else if (inCount < Math.min(3, limit)) {
      budgetNote = `Heads up: only ${inCount === 1 ? "one place fits" : `${inCount} places fit`} under $${b}/mo per person right now, so the field is thin. If you're open to going a little above $${b}, just say so and I'll widen it.`;
    }
  }

  // HARD-COMBINATION COACH: when the pool of CONFIRMED fits is thin, work out
  // which SINGLE relaxation unlocks the most listings and say so with real
  // numbers, instead of leaving the student staring at weak matches wondering
  // why. With a budget set, a price-unknown listing is NOT a confirmed fit (it
  // may work out, but we won't promise it), so the coach still speaks up when
  // the only "fits" left are unpriced.
  const confirmed = budgetMax !== Infinity ? coachStrict.filter((x) => x.perPerson != null) : coachStrict;
  let relaxNote = null;
  if (confirmed.length < 3 && coachShadow.length > 0) {
    const byConstraint = {};
    for (const s of coachShadow) (byConstraint[s.relax.constraint] ??= []).push(s);
    const [bestKey, bestList] = Object.entries(byConstraint).sort((a, b) => b[1].length - a[1].length)[0];
    let n = bestList.length;
    let suggestion;
    if (bestKey === "budget") {
      // Quote a budget that unlocks the nearest few misses, and count ONLY the
      // listings that price point actually unlocks (never the whole tail).
      const prices = bestList.map((s) => s.perPerson).sort((a, b) => a - b);
      const unlockAt = Math.ceil(prices[Math.min(2, prices.length - 1)] / 25) * 25;
      n = prices.filter((p) => p <= unlockAt).length;
      suggestion = `raising your budget to about $${unlockAt}/person would open up ${n} more place${n === 1 ? "" : "s"}`;
    } else {
      const more = `${n} more place${n === 1 ? "" : "s"}`;
      if (bestKey === "lease_term") suggestion = `being flexible on lease length would open up ${more}`;
      else if (bestKey === "furnished") suggestion = `considering ${furnishedPref ? "unfurnished" : "furnished"} places too would open up ${more}`;
      else suggestion = `looking just outside the neighborhoods you named would open up ${more}`;
    }
    relaxNote =
      confirmed.length === 0
        ? `Honestly, this is a hard combination to fill right now: nothing on the market is confirmed to fit every one of your requirements at once. The good news is ${suggestion}.`
        : `You're down to ${confirmed.length === 1 ? "just one confirmed place" : `only ${confirmed.length} confirmed places`} that fit everything, so this is a tight combination. If you're open to it, ${suggestion}.`;
  } else if (coachStrict.length === 0 && coachShadow.length === 0 && coachCandidates.length > 0) {
    relaxNote = `Honestly, this is a hard combination to fill right now: every available place would need you to relax more than one requirement (budget, lease length, furnished, or neighborhood). Loosening the one you care least about is the fastest way to real options.`;
  }

  // Management-level vetting, pooled across the FULL active set (not just the
  // pool) so a trusted landlord's unreviewed unit still inherits its track record.
  const { vettingById } = mgmtReviewStats(allListings);

  // Build a DIVERSE strict pool spanning every dimension — NOT the 30 cheapest —
  // then let a tagged slice of the shadow pool ride along so the pool always
  // shows what one relaxation would buy (cheapest budget-misses first). The
  // shadow slice grows when the strict pool is thin.
  const strictPicked = buildDiversePool(preferred, poolSize, vettingById);
  const shadowSorted = [...shadow].sort(
    (a, b) =>
      (a.relax.constraint === "budget" ? a.perPerson : 5e8) -
      (b.relax.constraint === "budget" ? b.perPerson : 5e8)
  );
  const shadowPicked = shadowSorted.slice(
    0,
    Math.min(shadowSorted.length, Math.max(6, Math.max(30, poolSize) - strictPicked.length))
  );
  const relaxById = {};
  for (const s of shadowPicked) relaxById[s.listing.id] = s.relax;

  const picked = [...strictPicked, ...shadowPicked];
  const pool = picked.map((x) => x.listing);
  // The unit+lease each listing earned its place with, so every downstream
  // number downstream describes that one option rather than the building.
  const offerById = Object.fromEntries(picked.map((x) => [x.listing.id, x.offer ?? null]));
  if (pool.length === 0) {
    return { pool: [], dims: {}, fitById: {}, perPersonById: {}, offerById: {}, relaxById: {}, roomShareById: {}, backfilledById: {}, budgetMax, groupNote, budgetNote, relaxNote };
  }

  // ROOM-SHARE tag (solo searches only — groups never see these, see
  // hardEligible): a room in an occupied unit is a legitimate budget option for
  // one person, but every surface that shows it must say the student would be
  // living with the current tenants, never implying a place of their own.
  const roomShareById = {};
  for (const x of picked) {
    if (isRoomShareListing(x.listing)) roomShareById[x.listing.id] = true;
  }

  // Deterministic weighted fit, then demote soft misses: oversized units (×0.85)
  // and shadow listings (×0.9) rank behind comparable strict fits, but stay
  // in the pool to be shown with an honest disclosure.
  const { scores: fitById, dims } = computeFitScores(pool, weights, preferences, vettingById);
  for (const x of picked) {
    const id = x.listing.id;
    if (isOversized(x)) fitById[id] = (fitById[id] ?? 0) * 0.85;
    if (relaxById[id]) fitById[id] = (fitById[id] ?? 0) * 0.9;
    // A backfilled listing was pruned on the dimensions this student cares
    // about, so it fills the empty third slot rather than displacing the
    // matches that were never pruned.
    if (backfilledById[id]) fitById[id] = (fitById[id] ?? 0) * 0.8;
  }
  pool.sort((a, b) => (fitById[b.id] ?? 0) - (fitById[a.id] ?? 0));
  // Price of the matched unit, not the cheapest anywhere in the building — this
  // feeds the budget prose and the "cheaper than X" comparisons.
  const perPersonById = Object.fromEntries(
    pool.map((l) => [l.id, offerById[l.id]?.perPerson ?? minPerPerson(l)])
  );
  return { pool, dims, fitById, perPersonById, offerById, relaxById, roomShareById, backfilledById, budgetMax, groupNote, budgetNote, relaxNote };
}

// Pick the deterministic TOP 3. Product rule (deliberately NOT "what's
// objectively best for them"):
//   #1    satisfies their #1 stated priority AND sits right at their budget (the
//         most expensive in-budget satisfier). `saturation` only breaks ties
//         WITHIN the at-budget band, so demand spreads across comparable
//         listings without ever overriding the priority or busting the budget.
//   #2/#3 SPINOFFS: also satisfy the #1 priority, each leading a different plus.
// `saturation` maps listing_id -> a demand count (DB contacts + prior matches);
// HIGHER = more oversubscribed.
export function selectTopThree({ pool, dims, fitById, perPersonById, budgetMax, preferences, saturation = {}, relaxById = {}, roomShareById = {} }) {
  const withinBudget = (id) => budgetMax === Infinity || (perPersonById[id] ?? Infinity) <= budgetMax;
  const sat = (id) => saturation[id] ?? 0;
  const dimv = (id, k) => dims[id]?.[k];

  // The headline anchor is an explicit top_priority (the saturation-sim dev
  // tool sets one per synthetic student). Without one, a single picked priority
  // is the anchor; otherwise budget alone decides the headline (topPriority = null).
  const priorities = Array.isArray(preferences.priorities) ? preferences.priorities : [];
  const topPriority =
    preferences.top_priority && preferences.top_priority !== "No preference"
      ? preferences.top_priority
      : priorities.length === 1
      ? priorities[0]
      : null;
  const priDim = topPriority ? (PRIORITY_TO_DIM[topPriority] ?? null) : null;

  // Strict (untagged) listings satisfy every stated constraint; shadow listings
  // (relaxById-tagged) need the student to relax exactly one. The deterministic
  // picks only reach into the shadow pool when nothing strict is available, and
  // every shadow pick carries its disclosure appended to the reason.
  const strictPool = pool.filter((l) => !relaxById[l.id]);
  const basePool = strictPool.length ? strictPool : [...pool];
  const relaxNoteOf = (l) =>
    relaxById[l.id] ? ` Heads up: this one ${relaxById[l.id].detail}, so it only works if you're open to adjusting that.` : "";
  // Room-share picks (solo searches only) must always say what they really are.
  const roomNoteOf = (l) =>
    roomShareById[l.id]
      ? " Just so you know: this is a private room in a place with current tenants, so you'd be living with them rather than getting a place of your own."
      : "";

  const inBudget = basePool.filter((l) => withinBudget(l.id));
  const choiceBase = inBudget.length ? inBudget : [...basePool];

  // Neighborhood is a near-hard constraint: if the student named neighborhood(s),
  // the headline (and the spinoffs, where possible) must sit inside one — UNLESS
  // nothing in-budget is there, in which case we fall back rather than return
  // nothing. dims[].neighborhood > 0 means the listing is within the area radius.
  const wantsHood = Array.isArray(preferences.area) && preferences.area.some((a) => a && a !== "No preference");
  const inHood = (l) => (dims[l.id]?.neighborhood ?? 0) > 0;
  const hoodBase = wantsHood ? choiceBase.filter(inHood) : choiceBase;
  const effBase = hoodBase.length ? hoodBase : choiceBase;

  // The strict bed floor upstream already guarantees every pool listing houses
  // the group — in ONE unit, or (at 5+ only) via a FLUSH combination of units in
  // the same building. That's a legitimate match, as long as the pick SAYS so
  // plainly instead of implying one unit sleeps everyone.
  const groupRange = parseGroupRange(preferences.group_size);
  const needsGroup = groupRange.min >= 2;
  const groupBase = effBase;
  const splitOf = (l) => (needsGroup ? splitFor(l, groupRange) : null);
  const splitNote = (l) => {
    const { count, beds } = splitOf(l);
    return ` Heads up: no single unit here sleeps ${groupPhrase(groupRange)}, so you'd take ${count} units in the same building — they add up to exactly ${beds} bedrooms, so nobody's paying for a room you don't need.`;
  };

  // "Good value" treats the budget as a TARGET, not a race to the bottom: a
  // student with a $1,500 cap shouldn't be handed a $715 listing just because its
  // quality-per-dollar is high. When value is the #1 priority and a budget is set,
  // only listings priced at/above VALUE_BUDGET_FLOOR of the budget count as
  // good-value picks (headline + spinoffs both draw from `satisfiers`). Fall back
  // to the full base if nothing sits that high, so we never return empty.
  let valueBase = groupBase;
  if (priDim === "value" && preferences.budget_max != null) {
    const floor = preferences.budget_max * VALUE_BUDGET_FLOOR;
    const nearBudget = groupBase.filter((l) => (perPersonById[l.id] ?? 0) >= floor);
    if (nearBudget.length) valueBase = nearBudget;
  }

  // Listings that genuinely satisfy the #1 priority: top of the pool on its data
  // dimension (within 80% of the best). Social priorities have no data column, so
  // they can't be verified — every in-budget listing qualifies and budget decides.
  let satisfiers = valueBase;
  if (priDim) {
    const withData = valueBase
      .filter((l) => dimv(l.id, priDim) != null)
      .sort((a, b) => dimv(b.id, priDim) - dimv(a.id, priDim));
    if (withData.length) {
      const best = dimv(withData[0].id, priDim);
      satisfiers = withData.filter((l) => dimv(l.id, priDim) >= best * 0.8);
    }
  }

  // Headline: build the "at budget" band (within 8% of the priciest in-budget
  // satisfier, or the top fit band when no budget is set), then let saturation
  // choose the freshest listing inside that band.
  let headline;
  if (satisfiers.length) {
    const hasBudget = preferences.budget_max != null;
    const rank = (l) => (hasBudget ? (perPersonById[l.id] ?? 0) : (fitById[l.id] ?? 0));
    const sorted = [...satisfiers].sort((a, b) => rank(b) - rank(a));
    const top = rank(sorted[0]);
    const band = hasBudget
      ? sorted.filter((l) => rank(l) >= top * 0.92)
      : sorted.filter((l) => rank(l) >= top - 0.03);
    headline = band.sort((a, b) => sat(a.id) - sat(b.id) || rank(b) - rank(a))[0];
  }
  headline = headline ?? [...groupBase].sort((a, b) => (fitById[b.id] ?? 0) - (fitById[a.id] ?? 0))[0];

  // Spinoffs: each leads a different secondary plus; saturation breaks ties among
  // near-equal candidates on that plus. We dedupe by BUILDING (title+address), not
  // just listing id, so two separate rows for the same place can never both show.
  const SECONDARY = ["value", "amenities", "reviews", "proximity"].filter((k) => k !== priDim);
  const usedKeys = new Set(headline ? [buildingKey(headline)] : []);
  const spinPool = satisfiers.filter((l) => l.id !== headline?.id && !usedKeys.has(buildingKey(l)));
  const spinoffs = [];
  const usedSpin = new Set();
  for (const key of SECONDARY) {
    if (spinoffs.length >= 2) break;
    const ranked = spinPool
      .filter((l) => !usedSpin.has(l.id) && !usedKeys.has(buildingKey(l)) && dimv(l.id, key) != null)
      .sort((a, b) => dimv(b.id, key) - dimv(a.id, key));
    if (!ranked.length) continue;
    const top = dimv(ranked[0].id, key);
    const tieBand = ranked.filter((l) => dimv(l.id, key) >= top - 0.05);
    const best = tieBand.sort((a, b) => sat(a.id) - sat(b.id) || dimv(b.id, key) - dimv(a.id, key))[0];
    if (best) { spinoffs.push({ listing: best, key }); usedSpin.add(best.id); usedKeys.add(buildingKey(best)); }
  }
  // Backfill if data was too thin to find two distinct standout plusses. Prefer
  // listings where one unit fits the whole group (a split sorts behind), so
  // multi-unit options only appear once nothing simpler is left.
  if (spinoffs.length < 2) {
    for (const l of [...spinPool, ...effBase, ...choiceBase].sort(
      (a, b) => (!!splitOf(a) - !!splitOf(b)) || sat(a.id) - sat(b.id) || (fitById[b.id] ?? 0) - (fitById[a.id] ?? 0)
    )) {
      if (spinoffs.length >= 2) break;
      if (l.id === headline?.id || usedSpin.has(l.id) || usedKeys.has(buildingKey(l))) continue;
      spinoffs.push({ listing: l, key: null });
      usedSpin.add(l.id);
      usedKeys.add(buildingKey(l));
    }
  }

  const priorityWord = topPriority ? topPriority.toLowerCase() : "your top priority";
  const top3 = [];
  if (headline) {
    const headBase =
      preferences.budget_max != null && withinBudget(headline.id)
        ? `Right at your budget and built around what you care about most: ${priorityWord}.`
        : `Built around what you care about most: ${priorityWord}.`;
    top3.push({
      listing_id: headline.id,
      score: Math.round((fitById[headline.id] ?? 0) * 100) / 100,
      intention: "Best overall match",
      unit_split: !!splitOf(headline),
      reason: headBase + (splitOf(headline) ? splitNote(headline) : "") + relaxNoteOf(headline) + roomNoteOf(headline),
      card_data: extractCardData(headline),
    });
  }
  for (const { listing, key } of spinoffs) {
    const spinBase = key
      ? `Same focus on ${priorityWord}, with ${PLUS_PHRASE[key]}.`
      : `Another place that leans into ${priorityWord}.`;
    top3.push({
      listing_id: listing.id,
      score: Math.round((fitById[listing.id] ?? 0) * 100) / 100,
      intention:
        key === "value" ? "Best value"
        : key === "amenities" ? "Most amenities"
        : key === "reviews" ? "Best reviews"
        : key === "proximity" ? "Closest to campus"
        : "Another strong fit",
      unit_split: !!splitOf(listing),
      reason: spinBase + (splitOf(listing) ? splitNote(listing) : "") + relaxNoteOf(listing) + roomNoteOf(listing),
      card_data: extractCardData(listing),
    });
  }
  return top3;
}
