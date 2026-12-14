import { test } from "node:test";
import assert from "node:assert/strict";
import { decide, landlordFreshness, claimScore, TRUST, startingAtTerm, websiteFreshness } from "./score.js";

const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} vs ${b}`);

test("a landlord rent edit fades slowly, then faster (PRD example)", () => {
  near(claimScore({ trust: TRUST.landlord, freshness: landlordFreshness(1, "rent") }), 0.95);
  near(claimScore({ trust: TRUST.landlord, freshness: landlordFreshness(45, "rent") }), 0.47);
  assert.equal(landlordFreshness(64, "rent"), 0);
});

test("a website value that has not moved since the landlord's edit never wins", () => {
  const fresh = websiteFreshness({ landlordEdited: true, movedSinceLandlord: false });
  const d = decide({ action: "update", field: "rent", claim: { trust: TRUST.feed, freshness: fresh } }, { by: "landlord", daysSinceEdit: 400 });
  assert.equal(d.apply, false);
});

test("a website value that moved beats an old landlord edit", () => {
  const d = decide({ action: "update", field: "rent", claim: { trust: TRUST.feed } }, { by: "landlord", daysSinceEdit: 60 });
  assert.equal(d.apply, true);
});

test("a recent landlord edit holds against a moved website value", () => {
  const d = decide({ action: "update", field: "rent", claim: { trust: TRUST.feed } }, { by: "landlord", daysSinceEdit: 2 });
  assert.equal(d.apply, false);
});

test("a landlord-chosen blank rent never fades; the price goes hidden", () => {
  const d = decide({ action: "update", field: "rent", claim: { trust: TRUST.feed } }, { by: "landlord", daysSinceEdit: 900, blankByChoice: true });
  assert.equal(d.apply, false);
  assert.equal(d.hidden, true);
});

test("a guess fills an empty field but never replaces a value", () => {
  assert.equal(decide({ action: "fill", field: "leaseTermMonths", inferred: true, claim: { trust: TRUST.recipe } }, { empty: true }).apply, true);
  assert.equal(decide({ action: "update", field: "leaseTermMonths", inferred: true, claim: { trust: TRUST.recipe } }, { by: "sync", score: 0.4 }).apply, false);
});

test("a starting-at price never replaces an exact one, but fills an empty rent", () => {
  const rough = { action: "update", field: "rent", rentType: "starting_at", claim: { trust: TRUST.feed } };
  assert.equal(decide(rough, { by: "sync", score: 0.5, rentType: "exact" }).apply, false);
  assert.equal(decide({ ...rough, action: "fill" }, { empty: true }).apply, true);
});

test("a withdrawal takes two reads in a row", () => {
  const w = { action: "withdraw", field: "unavailable", claim: { trust: TRUST.feed } };
  assert.equal(decide({ ...w, readsInRow: 1 }, { by: "sync", score: 0.5 }).apply, false);
  assert.equal(decide({ ...w, readsInRow: 2 }, { by: "sync", score: 0.5 }).apply, true);
});

test("a change close to what it needed is borderline, either way", () => {
  const d = decide({ action: "update", field: "rent", claim: { trust: TRUST.feed, readQuality: 0.85 } }, { by: "sync", score: 0.6 });
  assert.equal(d.borderline, true);
});

test("a starting-at price with no per-length prices lands on the 12 month lease", () => {
  assert.equal(startingAtTerm([]), 12);
  assert.equal(startingAtTerm([6, 12]), 12);
  assert.equal(startingAtTerm([9, 10]), 10);
});

test("a withdrawal the page states outright does not wait for a second read (Wyatt, 2026-12-09)", () => {
  const change = { action: "withdraw", field: "unavailable", readsInRow: 1, claim: { trust: TRUST.feed, readQuality: 1, rightThing: 1, freshness: 1 } };
  // Only missing from a read: it waits.
  assert.equal(decide(change, { by: "sync", score: TRUST.pattern }).apply, false);
  // Off the market on its own page, or gone twice in a row: it applies.
  assert.equal(decide({ ...change, stated: true }, { by: "sync", score: TRUST.pattern }).apply, true);
});

test("the reason names the part that is actually lowest, trust included", () => {
  const v = decide({ action: "update", field: "rent", claim: { trust: 0.6, readQuality: 0.98, rightThing: 1, freshness: 1 } }, { by: "sync", score: 0.6 });
  assert.equal(v.apply, false);
  assert.match(v.reason, /lowest part: source trust at 0\.60/);
  const w = decide({ action: "update", field: "rent", claim: { trust: 0.9, readQuality: 0.5, rightThing: 1, freshness: 1 } }, { by: "sync", score: 0.6 });
  assert.match(w.reason, /lowest part: read quality at 0\.50/);
});
