import { test } from "node:test";
import assert from "node:assert/strict";
import { bareCoveredPlan, churnCheck, decideSyncChange, DENY, smallPriceMove, uniformRepricing, withoutSingleBedBasis, heldToSettle, seenBy } from "./syncPolicy.js";

const full = { snapshot: { unitListComplete: true } };
const partial = { snapshot: { unitListComplete: false } };
const decide = (c, ctx = full) => decideSyncChange({ detail: {}, ...c }, ctx);

test("additions apply", () => {
  for (const kind of ["photos_added", "unit_updated", "lease_new", "lease_updated"]) {
    assert.equal(decide({ kind }).apply, true, kind);
  }
  assert.deepEqual(decide({ kind: "unit_new", detail: { publish: true } }), { apply: true, reason: null });
  // A unit that conflicts with the listing's format, or is gated, still goes in, as a draft.
  const draft = decide({ kind: "unit_new", detail: { draft: true }, note: "added as a draft: listed as floor plans here" });
  assert.equal(draft.apply, true);
  assert.match(draft.reason, /draft/);
});

test("the landlord's own data wins", () => {
  assert.deepEqual(decide({ kind: "spec_mismatch" }), { apply: false, reason: DENY.specs });
  assert.deepEqual(decide({ kind: "property_updated" }), { apply: false, reason: DENY.property });
  // Anything the landlord set, whatever the kind.
  assert.deepEqual(decide({ kind: "lease_withdrawn", protected: true }), { apply: false, reason: DENY.landlord });
  assert.deepEqual(decide({ kind: "photos_added", protected: true }), { apply: false, reason: DENY.landlord });
  // A lease the landlord took down is not put back by the website.
  assert.deepEqual(decide({ kind: "unit_relisted", auto: false }), { apply: false, reason: DENY.takenDown });
  // One the sync took down comes back.
  assert.equal(decide({ kind: "unit_relisted", auto: true }).apply, true);
});

test("withdrawals need a read of the whole unit list", () => {
  assert.equal(decide({ kind: "lease_withdrawn" }, full).apply, true);
  assert.deepEqual(decide({ kind: "lease_withdrawn" }, partial), { apply: false, reason: DENY.partialRead });
  // A unit's own page speaks for that unit, whatever the rest of the read saw.
  assert.equal(decide({ kind: "lease_withdrawn", detail: { fromUnitPage: true } }, partial).apply, true);
  assert.equal(decide({ kind: "lease_withdrawn", detail: { unitPageGone: true } }, partial).apply, true);
  // No units or no prices read at all: says nothing about what is let.
  assert.deepEqual(decide({ kind: "missing_unit" }), { apply: false, reason: DENY.noLettings });
  // A unit the website never showed (added by hand, another link): left as is.
  assert.deepEqual(decide({ kind: "missing_unit", notFromSite: true }), { apply: false, reason: DENY.notFromSite });
  // A price gone from a plan the page shows only a starting-at for, or no price
  // for while still listing it: not taken as let. A feed's read always is.
  assert.deepEqual(decide({ kind: "lease_withdrawn", facts: { fromModel: true, rentsExact: false } }), { apply: false, reason: DENY.roughWithdraw });
  assert.deepEqual(decide({ kind: "lease_withdrawn", facts: { fromModel: true, rentsExact: true, noPrice: true } }), { apply: false, reason: DENY.roughWithdraw });
  assert.equal(decide({ kind: "lease_withdrawn", facts: { fromModel: true, rentsExact: true, noPrice: false } }).apply, true);
  assert.equal(decide({ kind: "lease_withdrawn", facts: { fromModel: false, rentsExact: false } }).apply, true);
  // A whole unit gone from a full list is let, whatever its last price looked like.
  assert.equal(decide({ kind: "lease_withdrawn", detail: { unitGone: true }, facts: { fromModel: true, rentsExact: false } }).apply, true);
  // Perhaps the same unit renamed: the old one stays up.
  const renamed = decide({ kind: "lease_withdrawn", lookalike: true, note: "may be this unit renamed" });
  assert.equal(renamed.apply, false);
  assert.match(renamed.reason, /renamed/);
});

test("a rent change needs the price itself, not a starting-at", () => {
  assert.equal(decide({ kind: "rent_change", facts: { fromModel: false, rentExact: false } }).apply, true);
  assert.equal(decide({ kind: "rent_change", facts: { fromModel: true, rentExact: true } }).apply, true);
  assert.deepEqual(decide({ kind: "rent_change", facts: { fromModel: true, rentExact: false } }), { apply: false, reason: DENY.roughPrice });
});

test("holds set while planning keep their reason", () => {
  const gated = decide({ kind: "lease_new", gated: true, note: "waiting for the landlord to publish: no agreement" });
  assert.equal(gated.apply, false);
  assert.match(gated.reason, /agreement/);
  const elsewhere = decide({ kind: "unit_new", elsewhere: true, note: "already on Lindell Tower East; held instead of added" });
  assert.equal(elsewhere.apply, false);
  assert.match(elsewhere.reason, /Lindell/);
  // A gated new unit is not denied: it goes in as a draft.
  assert.equal(decide({ kind: "unit_new", gated: true, detail: { draft: true } }).apply, true);
});

test("anything else is not the sync's to make", () => {
  assert.deepEqual(decide({ kind: "listing_gone" }), { apply: false, reason: DENY.unknown });
});

test("the churn guard", () => {
  const apply = { verdict: { apply: true } };
  const leases = (n, kind = "lease_withdrawn") => Array.from({ length: n }, () => ({ kind, ...apply }));
  const unit = (offers = 1, draft = false) => ({ kind: "unit_new", detail: { offers: Array(offers).fill({}), draft }, ...apply });
  // Two of ten leases is a fifth: fine. Three is too many.
  assert.equal(churnCheck({ changes: leases(2), existingLeases: 10, existingUnits: 5 }), null);
  assert.deepEqual(churnCheck({ changes: leases(3), existingLeases: 10, existingUnits: 5 }), { touched: 3, existing: 10, newUnits: 0, units: 5 });
  // Denied changes are no churn.
  assert.equal(churnCheck({ changes: leases(9).map((c) => ({ ...c, verdict: { apply: false } })), existingLeases: 10, existingUnits: 5 }), null);
  // A new unit counts each lease it brings.
  assert.ok(churnCheck({ changes: [unit(3)], existingLeases: 10, existingUnits: 9 }));
  // New units have their own cap, even on a listing too small for the lease rule.
  assert.ok(churnCheck({ changes: [unit(), unit(), unit(), unit(), unit()], existingLeases: 2, existingUnits: 20 }));
  assert.ok(churnCheck({ changes: [unit(), unit()], existingLeases: 1, existingUnits: 1 }));
  assert.equal(churnCheck({ changes: [unit()], existingLeases: 1, existingUnits: 1 }), null);
  // Drafts change nothing students see.
  assert.equal(churnCheck({ changes: Array.from({ length: 12 }, () => unit(0, true)), existingLeases: 12, existingUnits: 12 }), null);
  // A leasing portal's weekly repricing is not churn, but new units still are.
  assert.equal(churnCheck({ changes: leases(40, "rent_change"), existingLeases: 50, existingUnits: 8, portalPriced: true }), null);
  assert.ok(churnCheck({ changes: [unit(), unit(), unit(), unit(), unit()], existingLeases: 50, existingUnits: 8, portalPriced: true }));
});

test("small price moves and the rent basis", () => {
  const apply = { verdict: { apply: true } };
  const move = (from, to, extra = {}) => ({ kind: "rent_change", field: "rent", old: { rent: from }, new: { rent: to }, ...apply, ...extra });
  assert.equal(smallPriceMove(move(1600, 1560)), true);
  assert.equal(smallPriceMove(move(1600, 1680)), true);
  assert.equal(smallPriceMove(move(1600, 1700)), false);
  // An unknown rent on either side is never small.
  assert.equal(smallPriceMove(move(null, 1600)), false);
  // Per person against whole unit at the same number is never small.
  const flip = move(1600, 1600, { field: "rent,rentIsPerPerson", old: { rent: 1600, rentIsPerPerson: false }, new: { rent: 1600, rentIsPerPerson: true } });
  assert.equal(smallPriceMove(flip), false);
  // Ten leases each cut by 2% is no churn; three basis flips are.
  assert.equal(churnCheck({ changes: Array.from({ length: 10 }, () => move(1000, 980)), existingLeases: 10, existingUnits: 5 }), null);
  assert.ok(churnCheck({ changes: [flip, flip, flip], existingLeases: 10, existingUnits: 5 }));
  // Lease updates count by their real field names.
  const dated = { kind: "lease_updated", field: "availableFrom", old: { availableFrom: "2027-06-01" }, new: { availableFrom: "2027-08-01" }, ...apply };
  assert.ok(churnCheck({ changes: [dated, dated, dated], existingLeases: 10, existingUnits: 5 }));
  const terms = { kind: "lease_updated", field: "leaseTermMonths", old: { leaseTermMonths: [12] }, new: { leaseTermMonths: [12, 6] }, ...apply };
  assert.equal(churnCheck({ changes: [terms, terms, terms], existingLeases: 10, existingUnits: 5 }), null);
});

test("a small move is only small for a repricing, not another building", () => {
  const apply = { verdict: { apply: true } };
  const move = (from, to, extra = {}) => ({ kind: "rent_change", field: "rent", old: { rent: from }, new: { rent: to }, ...apply, ...extra });
  const base = { existingLeases: 10, existingUnits: 5 };
  // All cuts: a repricing, no churn.
  assert.equal(churnCheck({ changes: [move(1000, 980), move(1200, 1170), move(1500, 1460)], ...base }), null);
  // Cuts and raises in one run: each counts.
  assert.ok(churnCheck({ changes: [move(1000, 980), move(1200, 1230), move(1500, 1460)], ...base }));
  // The price now covers other apartment numbers: counts.
  const moved = move(1000, 980, { field: "rent,apartments", old: { rent: 1000, apartments: "Apt 101" }, new: { rent: 980, apartments: "Apt 7B" } });
  assert.equal(smallPriceMove(moved), false);
  assert.ok(churnCheck({ changes: [moved, moved, moved], ...base }));
  // A date or length riding along does not stop a cut being small.
  const withDate = move(1000, 980, { field: "rent,availableFrom", old: { rent: 1000, availableFrom: null }, new: { rent: 980, availableFrom: "2027-08-01" } });
  assert.equal(smallPriceMove(withDate), true);
});

test("a bare floor plan card is not a new home on a listing of apartments", () => {
  // Shepard School Lofts, 2026-11-17: priced apartments on the listing, bare layout cards on the website.
  const shepard = [
    { name: "Apt F15", bedrooms: 1, bathrooms: 1 },
    { name: "1 bed, 1 bath loft", bedrooms: 1, bathrooms: 1 },
    { name: "Apt G14", bedrooms: 2, bathrooms: 1 },
    { name: "Apt G22", bedrooms: 2, bathrooms: 2 },
    { name: "Apt S18", bedrooms: 3, bathrooms: 2 },
  ];
  const bare = (name, bedrooms, bathrooms) => ({ name, bedrooms, bathrooms, area: null, offers: [] });
  for (const card of [bare(null, 1, 1), bare(null, 2, 1), bare("2 Bed 2 Bath Level 1", 2, 2), bare("3 Bed 2 Bath Level 2", 3, 2)]) {
    assert.equal(bareCoveredPlan(card, shepard), true, card.name ?? `${card.bedrooms}/${card.bathrooms}`);
  }
  // A layout the listing does not have yet is still new.
  assert.equal(bareCoveredPlan(bare(null, 4, 2), shepard), false);
  // Anything that says something about a home is still new.
  assert.equal(bareCoveredPlan({ ...bare(null, 1, 1), area: 700 }, shepard), false);
  assert.equal(bareCoveredPlan({ ...bare(null, 1, 1), offers: [{ rent: 1300, apartments: [] }] }, shepard), false);
  assert.equal(bareCoveredPlan({ ...bare(null, 1, 1), offers: [{ rent: null, apartments: ["F2"] }] }, shepard), false);
  assert.equal(bareCoveredPlan(bare("Apt F2", 1, 1), shepard), false);
  // Unknown beds or baths: not judged as covered.
  assert.equal(bareCoveredPlan(bare(null, null, 1), shepard), false);
  // A listing made only of floor plans keeps gaining new price-on-request plans (LOCAL on Delmar).
  const plans = [{ name: "Ace", bedrooms: 4, bathrooms: 4 }, { name: "Jack", bedrooms: 4, bathrooms: 4 }];
  assert.equal(bareCoveredPlan(bare("Joker", 4, 4), plans), false);
});

test("a duplicate or superseded unit's lease is withdrawn even on a partial read; a missed one is not", () => {
  const base = { kind: "lease_withdrawn", detail: { unitGone: true } };
  assert.equal(decideSyncChange({ ...base, detail: { unitGone: true, duplicateOf: "u2" } }, partial).apply, true);
  assert.equal(decideSyncChange({ ...base, detail: { unitGone: true, supersededBy: ["Azure"] } }, partial).apply, true);
  assert.equal(decideSyncChange(base, partial).apply, false);
});

test("a new unit only code found waits for the weekly read (PR 483 review)", () => {
  const v = decide({ kind: "unit_new", detail: { recipeAdded: true } });
  assert.deepEqual(v, { apply: false, reason: DENY.recipeAdded });
  // The unit's own page still speaks for it.
  assert.equal(decide({ kind: "unit_new", detail: { recipeAdded: true, fromUnitPage: true } }).apply, true);
});

test("a building repricing every plan by one step, read by code, is no churn", () => {
  const apply = { verdict: { apply: true } };
  const move = (from, to, extra = {}) => ({ kind: "rent_change", field: "rent", old: { rent: from }, new: { rent: to }, ...apply, ...extra });
  // Union at the Grove, 2026-11-28: sixteen rents each down $125.
  const union = [[1700, 1575], [1775, 1650], [1520, 1395], [2200, 2075], [2225, 2100], [1535, 1410]].map(([a, b]) => move(a, b));
  const base = { existingLeases: 60, existingUnits: 60 };
  assert.ok(churnCheck({ changes: [...union, ...union, ...union], ...base }));
  assert.equal(churnCheck({ changes: [...union, ...union, ...union], ...base, codeRead: true }), null);
  // The same share works too (every plan up 8%).
  assert.equal(uniformRepricing([move(1000, 1080), move(1500, 1620), move(2000, 2160)], { codeRead: true }), true);
  // A model read, mixed steps, mixed directions or other apartments: held as before.
  assert.equal(uniformRepricing(union, { codeRead: false }), false);
  assert.equal(uniformRepricing([move(1000, 875), move(1500, 1400), move(2000, 1990)], { codeRead: true }), false);
  assert.equal(uniformRepricing([move(1000, 875), move(1500, 1625), move(2000, 1875)], { codeRead: true }), false);
  const moved = move(1000, 875, { new: { rent: 875, apartments: "Apt 7B" } });
  assert.equal(uniformRepricing([moved, move(1500, 1375), move(2000, 1875)], { codeRead: true }), false);
  // Two moves are not a pattern.
  assert.equal(uniformRepricing([move(1000, 875), move(1500, 1375)], { codeRead: true }), false);
  // Leases appearing or vanishing still count.
  const gone = Array.from({ length: 20 }, () => ({ kind: "lease_withdrawn", ...apply }));
  assert.ok(churnCheck({ changes: [...union, ...gone], ...base, codeRead: true }));
});

test("an unnamed plan is a note, never a new unit", () => {
  const d = decide({ kind: "unit_new", unnamedPlan: true, detail: { op: "none", draft: true } });
  assert.deepEqual(d, { apply: false, reason: DENY.unnamedPlan });
});

/* 6009 Odell (Wyatt, 2026-12-08): five one-bedroom rooms flipping basis held the listing. */
const odell = (i, extra = {}) => ({ kind: "rent_change", unitId: `b${i}`, leaseId: `l${i}`, field: "rent,rentIsPerPerson", old: { rent: 900, rentIsPerPerson: false }, new: { rent: 900, rentIsPerPerson: true }, verdict: { apply: true }, ...extra });
const oneBeds = new Map([0, 1, 2, 3, 4].map((i) => [`b${i}`, 1]));

test("a per person / whole unit switch on a one-bedroom is no churn", () => {
  const changes = [0, 1, 2, 3].map((i) => odell(i));
  assert.ok(churnCheck({ changes, existingLeases: 5, existingUnits: 5 }), "counts without unit beds, as before");
  assert.equal(churnCheck({ changes, existingLeases: 5, existingUnits: 5, unitBeds: oneBeds }), null);
});

test("the same switch on a two-bedroom still counts", () => {
  const twoBeds = new Map([0, 1, 2, 3, 4].map((i) => [`b${i}`, 2]));
  assert.ok(churnCheck({ changes: [0, 1, 2, 3].map((i) => odell(i)), existingLeases: 5, existingUnits: 5, unitBeds: twoBeds }));
});

test("a one-bedroom switch still counts for what else it moves", () => {
  const dated = [0, 1, 2, 3].map((i) => odell(i, { field: "rent,rentIsPerPerson,availableFrom", old: { rent: 900, rentIsPerPerson: false, availableFrom: "2027-02-01" }, new: { rent: 900, rentIsPerPerson: true, availableFrom: null } }));
  assert.ok(churnCheck({ changes: dated, existingLeases: 5, existingUnits: 5, unitBeds: oneBeds }));
  const repriced = [0, 1, 2, 3].map((i) => odell(i, { old: { rent: 900, rentIsPerPerson: false }, new: { rent: 1200 + i * 37, rentIsPerPerson: true } }));
  assert.ok(churnCheck({ changes: repriced, existingLeases: 5, existingUnits: 5, unitBeds: oneBeds }));
  assert.equal(withoutSingleBedBasis(repriced[0], oneBeds).field, "rent");
});

/* Union at the Grove (Wyatt, 2026-12-08): held drops were cleared by reads that never saw those units. */
const heldDrop = (name, unitId) => ({ id: name, kind: "rent_change", unit_key: `n:${name}`, field: "rent", new_value: { rent: 1165 }, detail: { churnHeld: true, unitId, leaseId: `l-${name}` } });
const open = [heldDrop("ivas10", "u10"), heldDrop("blakes3", "u3")];

test("a read that found no units clears no held change", () => {
  assert.deepEqual(heldToSettle(open, { current: [], ...seenBy({ units: [] }, []) }), []);
});

test("a read that missed a unit leaves its held change open", () => {
  const snap = { units: [{ key: "n:ivas10" }] };
  const cleared = heldToSettle(open, { current: [], ...seenBy(snap, []) });
  assert.deepEqual(cleared.map((e) => e.id), ["ivas10"]);
});

test("a read that saw the unit and still holds the same change keeps it open", () => {
  const snap = { units: [{ key: "n:ivas10" }, { key: "n:blakes3" }] };
  const current = [{ kind: "rent_change", unitKey: "n:ivas10", leaseId: "l-ivas10", field: "rent", new: { rent: 1165 } }];
  assert.deepEqual(heldToSettle(open, { current, ...seenBy(snap, current) }).map((e) => e.id), ["blakes3"]);
});

test("a unit seen under a new key still counts as seen through its listing unit", () => {
  const snap = { units: [{ key: "n:iva-s10", pinnedUnitId: "u10" }] };
  assert.deepEqual(heldToSettle(open, { current: [], ...seenBy(snap, []) }).map((e) => e.id), ["ivas10"]);
});

test("a held change about no one unit clears only on a read that found units", () => {
  const listingWide = [{ id: "p", kind: "property_updated", unit_key: null, field: "description", new_value: "x", detail: { churnHeld: true } }];
  assert.equal(heldToSettle(listingWide, { current: [], ...seenBy({ units: [] }, []) }).length, 0);
  assert.equal(heldToSettle(listingWide, { current: [], ...seenBy({ units: [{ key: "n:a" }] }, []) }).length, 1);
});

// PR 508 review fixes.
test("a uniform repricing bigger than 15% goes through the guard", () => {
  const move = (id, before, after) => ({ kind: "rent_change", leaseId: id, field: "rent", old: { rent: before }, new: { rent: after } });
  const tenth = [move("a", 1500, 150), move("b", 1800, 180), move("c", 2000, 200), move("d", 1000, 100)];
  assert.equal(uniformRepricing(tenth, { codeRead: true }), false);
  assert.notEqual(churnCheck({ changes: tenth, existingLeases: 10, existingUnits: 4, policyRun: false, codeRead: true }), null);
  const tenPercent = [move("a", 1250, 1125), move("b", 1300, 1175), move("c", 1350, 1225)];
  assert.equal(uniformRepricing(tenPercent, { codeRead: true }), true);
});

test("a unit the read paired under another key with nothing to change is seen", () => {
  const open = [{ id: "e1", kind: "rent_change", unit_key: "n:ivas10", field: "rent", new_value: { rent: 1165 }, detail: { unitId: "u10", leaseId: "l10" } }];
  const changes = [];
  changes.seenUnitIds = ["u10"];
  const seen = seenBy({ units: [{ key: "r:ivas10" }] }, changes);
  assert.deepEqual(heldToSettle(open, { current: [], ...seen }).map((e) => e.id), ["e1"]);
});

test("an unnamed plan note is never applied by the sync", () => {
  assert.equal(decideSyncChange({ kind: "unit_new", unnamedPlan: true, detail: {} }, { snapshot: {} }).apply, false);
});
