/*
 * What the daily website sync does with each change it finds.
 *
 * There is no daily review queue (Wyatt, 2026-11-11): nobody can work
 * through a pile of proposed changes every day, so every change a sync finds
 * is either applied or denied on the spot, by its kind and by how sure the
 * read is of that one fact. The one exception is a run the churn guard skips
 * (too much at once): what the policy would have applied waits for the team
 * or the landlord to apply or reject (Wyatt, 2026-11-15). The landlord's own data always wins. Imports, and the
 * "proposed changes" a landlord reviews after adding a website, still queue;
 * this is only the recurring sync.
 *
 *   applied   lease withdrawn (the site no longer offers it), new unit, new
 *             lease, photos, a unit's blanks filled (floor plan drawing, size)
 *   denied    a disagreement with the landlord's specs (beds, baths, size,
 *             name), property prose and specials, anything the landlord set
 *   depends   a rent change applies when the price is the price, not a
 *             "starting at"; a withdrawal applies when the read saw the
 *             site's whole list of units, so a unit it never reached is not
 *             taken as let
 *
 * Pure: decides from the change and the snapshot, writes nothing.
 */

// A relative path, not "@/utils/unitFormat": syncPolicy.test.js runs under node --test, which does not know the alias.
import { unitFormat } from "../../utils/unitFormat.js";
import { stableJson } from "./match.js";

export const DENY = {
  landlord: "set by the landlord, who wins",
  specs: "the landlord's unit details win over the website's",
  property: "the landlord's description and specials win over the website's",
  partialRead: "the read did not see the website's whole list of units, so nothing it missed is taken as let",
  roughPrice: "the website shows a starting-at price, not this lease's price",
  roughWithdraw: "the website shows no exact price for this plan, so it cannot say this lease's price is gone",
  takenDown: "the landlord took this lease down, so the website does not put it back",
  noLettings: "the read showed no units or no prices, so it says nothing about what is let",
  notFromSite: "not on the website, left as is: the website has never shown this unit",
  churn: "too much changed at once, so the whole run was skipped",
  recipeAdded: "a new name only code found on the page; the weekly read confirms it is a unit before it is added",
  unnamedPlan: "the website does not name this plan, so it is not added as a new unit next to the listing's own (a note for the team)",
  unknown: "not a change the sync makes on its own",
};

/*
 * One change. Returns { apply, reason }; reason is set when denied, or when a
 * change applies in a reduced form (a new unit added as a draft).
 *   snapshot   the read: unitListComplete, portal
 */
export function decideSyncChange(c, { snapshot }) {
  const d = c.detail ?? {};
  // Holds set while planning, each with its own reason in the note.
  if (c.protected) return { apply: false, reason: DENY.landlord };
  if (c.elsewhere) return { apply: false, reason: c.note ?? DENY.unknown };
  if (c.unnamedPlan) return { apply: false, reason: DENY.unnamedPlan };
  if (c.gated && c.kind !== "unit_new") return { apply: false, reason: c.note ?? "the landlord cannot publish yet" };
  // A unit's own page speaks for that unit alone and is always taken.
  const fromUnitPage = !!d.fromUnitPage;

  switch (c.kind) {
    case "photos_added":
    case "unit_updated":
    case "lease_new":
      return { apply: true, reason: null };
    case "unit_new":
      // Any short line above a layout line can look like a new plan to code
      // ("Now Leasing for Fall"): only a model read adds it (PR 483 review).
      if (d.recipeAdded && !fromUnitPage) return { apply: false, reason: DENY.recipeAdded };
      return { apply: true, reason: d.draft ? c.note ?? "added as a draft" : null };
    case "lease_updated":
      // Gaps were already left out while planning: only stated facts are here.
      return { apply: true, reason: null };
    case "rent_change": {
      const f = c.facts ?? {};
      if (f.fromModel && f.rentExact === false && !fromUnitPage) return { apply: false, reason: DENY.roughPrice };
      return { apply: true, reason: null };
    }
    case "lease_withdrawn": {
      if (c.lookalike) return { apply: false, reason: c.note ?? DENY.unknown };
      // The page itself says so: a unit's own page gone or off the market, or the listing's page still gone a day later.
      if (fromUnitPage || d.unitPageGone || d.pageGone || d.offMarket) return { apply: true, reason: null };
      /*
       * Settled by what the read did see, not by what it missed: a duplicate
       * whose twin the website shows with the same lease, or a layout-named
       * unit the website's named plans replaced (Wyatt, 2026-11-25). Only
       * the leases are withdrawn; the unit row stays.
       */
      if (d.unitGone && (d.duplicateOf || (d.supersededBy ?? []).length)) return { apply: true, reason: null };
      if (!snapshot?.unitListComplete) return { apply: false, reason: DENY.partialRead };
      // One price gone from a plan the site still lists: only when the page
      // states that plan's prices exactly (read by a feed, or exact on the page).
      const f = c.facts ?? {};
      if (!d.unitGone && f.fromModel && (f.noPrice || f.rentsExact === false)) return { apply: false, reason: DENY.roughWithdraw };
      return { apply: true, reason: null };
    }
    case "unit_relisted":
      // Back on the site: routine when it was a sync that took it down.
      return c.auto ? { apply: true, reason: null } : { apply: false, reason: DENY.takenDown };
    case "spec_mismatch":
      return { apply: false, reason: DENY.specs };
    case "property_updated":
      return { apply: false, reason: DENY.property };
    case "missing_unit":
      return { apply: false, reason: c.notFromSite || d.notFromSite ? DENY.notFromSite : DENY.noLettings };
    default:
      return { apply: false, reason: DENY.unknown };
  }
}

const CHURN_FRACTION = 0.2;
const CHURN_MIN_LEASES = 5;
const MAX_NEW_UNITS = 4;
// A price moving this little is a landlord repricing, not a misread
// (Wyatt, 2026-11-15): The Koken and The Koken on Ohio cut every plan by
// $20 to $60 the same week and both were skipped, leaving students on the
// old prices. Small moves still apply; they just do not count as churn.
const SMALL_PRICE_MOVE = 0.05;

/*
 * The churn guard. More than a fifth of the listing's leases changing at once
 * is more likely a misread than a building re-let overnight, so the run is
 * skipped and the team is told. Returns { touched, existing, newUnits, units }
 * when the run should be skipped, else null.
 *
 *   policyRun     count only what the policy would apply (a denied change is no churn)
 *   portalPriced  a leasing portal read in full (readers/portalWalk.js): its
 *                 weekly repricing is the landlord's own price list, not churn
 *
 * Churn is leases appearing, vanishing or repricing. A lease whose blurb or
 * lengths were reworded is the same lease (every lease gaining the words
 * "Available now" once held a building). A unit's own page speaks for that
 * unit alone. A new unit going live counts each lease it brings, and new
 * units have a cap of their own whatever the listing's size (PR #418 review:
 * the 11/4 Coronado Place sync added every floor plan of Lindell Tower East,
 * another building on the same website). A unit added as a draft changes
 * nothing students see and is no churn (The Shelby's twelve waitlisted plans
 * would otherwise skip every run after). A price that moves 5% or less is a
 * repricing, not a misread, and is no churn either; a lease appearing or
 * vanishing always counts.
 *
 * The small-move pass has two conditions, because another building on the
 * same website (the Coronado/Lindell mix-up) can land within 5% after the
 * cheapest-to-cheapest pairing (Wyatt, 2026-11-15):
 *   same apartments  the change does not also move which apartment numbers
 *                    the price covers (another building brings its own)
 *   one direction    every price move in the run goes the same way; a real
 *                    repricing is all cuts or all raises, a mix-up is both
 */
/*
 * True when a change only moves a known rent by SMALL_PRICE_MOVE or less. A
 * switch between per person and whole unit is never small, even at the same
 * number.
 */
export function smallPriceMove(c) {
  if (c.old?.rentIsPerPerson !== undefined || c.new?.rentIsPerPerson !== undefined) return false;
  // The apartments this price covers changed too: perhaps another building.
  if (c.new?.apartments !== undefined) return false;
  const before = Number(c.old?.rent);
  const after = Number(c.new?.rent);
  if (!(before > 0) || !(after > 0)) return false;
  return Math.abs(after - before) / before <= SMALL_PRICE_MOVE;
}

/* -1, 0 or 1: which way a change moves a known rent. */
const priceDirection = (c) => {
  const before = Number(c.old?.rent);
  const after = Number(c.new?.rent);
  return before > 0 && after > 0 ? Math.sign(after - before) : 0;
};

/*
 * A building repricing every plan by the same amount (Union at the Grove,
 * 2026-11-28: sixteen rents each down $125 with "Up to 3 Months Free",
 * held by this guard and every one of them right on the page). True when the
 * run was read by code alone from the building's own site or feed (each
 * price from its unit's own block, no model), at least UNIFORM_MIN_MOVES
 * known rents move, all the same way, and all by the same dollar amount or
 * the same share, with no apartment numbers changing. Another building's
 * prices (the Coronado/Lindell mix-up) do not land on one shared step.
 */
const UNIFORM_MIN_MOVES = 3;
/*
 * And no bigger than this share: a real repricing is a few percent, while a
 * dropped digit (-90%), per-person prices read as whole-unit (-50%) or
 * months-free net rents (-25%) are uniform too (Wyatt, 2026-12-09).
 */
export const UNIFORM_MAX_SHARE = 0.15;
export function uniformRepricing(moves, { codeRead = false } = {}) {
  if (!codeRead || moves.length < UNIFORM_MIN_MOVES) return false;
  const steps = [];
  for (const c of moves) {
    if (c.old?.rentIsPerPerson !== undefined || c.new?.rentIsPerPerson !== undefined) return false;
    if (c.new?.apartments !== undefined) return false;
    const before = Number(c.old?.rent);
    const after = Number(c.new?.rent);
    if (!(before > 0) || !(after > 0) || before === after) return false;
    if (Math.abs(after - before) / before > UNIFORM_MAX_SHARE) return false;
    steps.push({ dollars: after - before, share: (after - before) / before });
  }
  const sameWay = new Set(steps.map((s) => Math.sign(s.dollars))).size === 1;
  const spread = (xs) => Math.max(...xs) - Math.min(...xs);
  const sameDollars = spread(steps.map((s) => s.dollars)) <= 1;
  const sameShare = spread(steps.map((s) => s.share)) <= 0.005;
  return sameWay && (sameDollars || sameShare);
}

/*
 * A switch between per person and whole unit on a home with one bedroom (or
 * a studio) is the same price either way: one person rents the whole unit.
 * The change is seen without that switch, so it counts toward churn only for
 * what else it moves (6009 Odell's rooms flipped back and forth and held a
 * five-lease listing, 11/25 and 11/27; Wyatt, 2026-12-08).
 *   unitBeds  Map unit id -> bedrooms
 */
export function withoutSingleBedBasis(c, unitBeds) {
  const unitId = c.unitId ?? c.detail?.unitId ?? null;
  const beds = unitId != null ? unitBeds?.get?.(unitId) : undefined;
  if (beds == null || Number(beds) > 1) return c;
  if (c.old?.rentIsPerPerson === undefined && c.new?.rentIsPerPerson === undefined) return c;
  const strip = (v) => {
    if (!v || typeof v !== "object") return v;
    const { rentIsPerPerson: _basis, ...rest } = v;
    return rest;
  };
  const field = String(c.field ?? "").split(",").filter((f) => f && f !== "rentIsPerPerson").join(",");
  const rentMoved = Number(c.old?.rent) !== Number(c.new?.rent);
  return { ...c, field, old: strip(c.old), new: strip(c.new), basisOnly: !rentMoved };
}

export function churnCheck({ changes, existingLeases, existingUnits, policyRun = true, portalPriced = false, codeRead = false, unitBeds = null }) {
  const counted = changes
    // What a page states outright (a unit's own page, a listing page gone a day later) is not a misread to guard against.
    .filter((c) => !c.detail?.fromUnitPage && !c.detail?.pageGone && (!policyRun || c.verdict?.apply))
    .map((c) => (unitBeds ? withoutSingleBedBasis(c, unitBeds) : c))
    // Nothing left but a single-bedroom basis switch with the rent unchanged.
    .filter((c) => !(c.basisOnly && !/\b(availableFrom|unavailable|leaseTermMonths|apartments)\b/.test(c.field ?? "")));
  const goesLive = (c) => c.kind === "unit_new" && !c.detail?.draft;
  const movesRent = (c) => c.kind === "rent_change" || (c.kind === "lease_updated" && /\brent\b/.test(c.field ?? ""));
  // Prices going both up and down in one run: no move is small.
  const directions = new Set(counted.filter(movesRent).map(priceDirection).filter(Boolean));
  const uniform = uniformRepricing(counted.filter(movesRent), { codeRead });
  const small = (c) => uniform || (directions.size < 2 && smallPriceMove(c));
  const touched = portalPriced
    ? 0
    : counted.reduce((n, c) => {
        if (goesLive(c)) return n + Math.max(1, (c.detail?.offers ?? []).length);
        if (c.kind === "rent_change") {
          // A single-bedroom basis switch with the rent unchanged: what else it moves.
          if (c.basisOnly) return /\b(availableFrom|unavailable)\b/.test(c.field ?? "") ? n + 1 : n;
          return small(c) ? n : n + 1;
        }
        if (["lease_new", "lease_withdrawn", "unit_relisted"].includes(c.kind)) return n + 1;
        // Field names are the change's keys (planLeaseUpdate): rent,
        // rentIsPerPerson, leaseTermMonths, availableFrom, apartments.
        if (c.kind === "lease_updated" && /\b(availableFrom|rentIsPerPerson|unavailable)\b/.test(c.field ?? "")) return n + 1;
        if (c.kind === "lease_updated" && /\brent\b/.test(c.field ?? "")) return small(c) ? n : n + 1;
        return n;
      }, 0);
  const newUnits = counted.filter(goesLive).length;
  const tooManyUnits = newUnits > MAX_NEW_UNITS || (existingUnits >= 1 && newUnits > existingUnits);
  const tooMuchChurn = existingLeases >= CHURN_MIN_LEASES && touched > Math.ceil(existingLeases * CHURN_FRACTION);
  return tooManyUnits || tooMuchChurn ? { touched, existing: existingLeases, newUnits, units: existingUnits } : null;
}

/*
 * A website floor plan card that says nothing about any one home: no price,
 * no size and no apartment numbers ("2 Bed 2 Bath Level 1" on Shepard School
 * Lofts' homepage). On a listing that tracks real apartments (Apt F15, 201)
 * with a unit of the same beds and baths, it is that layout again, not a new
 * home, so the sync leaves it out rather than adding an empty unit (Wyatt,
 * 2026-11-17). A listing made only of floor plans still gains it, priced on
 * request (LOCAL on Delmar, 2026-11-09).
 */
export function bareCoveredPlan(snap, dbUnits) {
  if (!snap || snap.area > 0 || snap.bedrooms == null || snap.bathrooms == null) return false;
  if (unitFormat(snap.name) === "apartment") return false;
  if ((snap.offers ?? []).some((o) => o.rent != null || (o.apartments ?? []).length)) return false;
  const units = dbUnits ?? [];
  if (!units.some((u) => unitFormat(u.name) === "apartment")) return false;
  return units.some((u) => Number(u.bedrooms) === Number(snap.bedrooms) && Number(u.bathrooms) === Number(snap.bathrooms));
}

/*
 * Held changes a later read may clear (apply.js settleHeldForTeam).
 */
export function heldToSettle(open, { current, seenKeys, seenUnitIds }) {
  const keyOf = (kind, unitKey, leaseId, field, value) => `${kind}|${unitKey ?? ""}|${leaseId ?? ""}|${field ?? ""}|${stableJson(value ?? null)}`;
  const still = new Set((current ?? []).map((c) => keyOf(c.kind, c.unitKey, c.leaseId ?? c.detail?.leaseId, c.field, c.new)));
  return (open ?? []).filter((e) => {
    if (still.has(keyOf(e.kind, e.unit_key, e.detail?.leaseId, e.field, e.new_value))) return false;
    const unitId = e.detail?.unitId ?? null;
    if (e.unit_key || unitId) return (!!e.unit_key && seenKeys.has(e.unit_key)) || (!!unitId && seenUnitIds.has(unitId));
    // Not about one unit: only a read that found units speaks for the listing.
    return seenKeys.size > 0;
  });
}

/*
 * The website units a read saw, by key, and the listing units they stand
 * for: pinned, paired this run (changes.seenUnitIds, set by planChanges,
 * whatever key the read gave the unit and whether or not anything changed),
 * or named by a change under a key the read saw.
 */
export function seenBy(snapshot, changes) {
  const seenKeys = new Set((snapshot?.units ?? []).map((u) => u?.key).filter(Boolean));
  const seenUnitIds = new Set([...(snapshot?.units ?? []).map((u) => u?.pinnedUnitId), ...(changes?.seenUnitIds ?? [])].filter(Boolean));
  for (const c of changes ?? []) {
    const unitId = c.unitId ?? c.detail?.unitId;
    if (unitId && c.unitKey && seenKeys.has(c.unitKey) && c.kind !== "lease_withdrawn") seenUnitIds.add(unitId);
  }
  return { seenKeys, seenUnitIds };
}
