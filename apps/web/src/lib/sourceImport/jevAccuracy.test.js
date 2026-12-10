import { test } from "node:test";
import assert from "node:assert/strict";
import { jevKindOf, jevProbability, labelChanges, scoreAt, suggestThreshold, scorecard, MIN_LABELLED } from "./jevAccuracy.js";

const NOW = Date.parse("2026-12-08T12:00:00Z");
const day = (n) => new Date(Date.parse("2026-12-01T09:00:00Z") + n * 86400000).toISOString();
const jev = (part, p, extra = {}) => ({ status: "ok", model: "typesafe-ai/jev-1.14.0", parts: [{ part, p, ...extra }] });
const rentRow = (run, at, { key = "K1", lease = "l1", rent = 1225, old = 1350, p = 0.97 } = {}) => ({
  listing_id: "L", run_id: run, run_at: at, change_key: key, kind: "rent_change", lease_id: lease, unit_id: "u1", field: "rent",
  old_value: { rent: old }, new_value: { rent }, platform: "recipe", jev: jev("rent", p),
});
const marker = (run, at) => ({ listing_id: "L", run_id: run, run_at: at, change_key: "run", kind: "run" });
const otherOnLease = (run, at, lease = "l1") => ({ listing_id: "L", run_id: run, run_at: at, change_key: `date|${run}`, kind: "lease_updated", lease_id: lease, field: "availableFrom", old_value: { availableFrom: null }, new_value: { availableFrom: "2027-01-01" } });

test("kinds and probabilities come from the change's main question", () => {
  assert.equal(jevKindOf({ kind: "lease_withdrawn" }), "withdrawal");
  assert.equal(jevKindOf({ kind: "unit_new" }), "new_unit");
  assert.equal(jevKindOf({ kind: "lease_updated", field: "availableFrom" }), "date");
  assert.equal(jevKindOf({ kind: "lease_new", field: "availability", jev: jev("rent", 0.9) }), "rent");
  // A withdrawal asks "is it still listed?", so the answer is turned round.
  assert.equal(jevProbability({ kind: "lease_withdrawn", jev: jev("listed", 0.1, { invert: true }) }), 0.9);
  // Code's own answers are not Jev's.
  assert.equal(jevProbability({ kind: "lease_withdrawn", jev: { status: "ok", model: "code", parts: [{ part: "listed", p: 0, invert: true }] } }), null);
});

test("a change the website keeps saying on 2 later reads is right", () => {
  const [c] = labelChanges({ scores: [rentRow("r1", day(0)), rentRow("r2", day(1)), rentRow("r3", day(2))], now: NOW });
  assert.equal(c.label, "right");
  assert.equal(c.weight, 1);
});

test("one later read is enough once the change is 7 days old", () => {
  const young = labelChanges({ scores: [rentRow("r1", day(0)), rentRow("r2", day(1))], now: Date.parse(day(3)) });
  assert.equal(young[0].label, null);
  const old = labelChanges({ scores: [rentRow("r1", day(0)), rentRow("r2", day(1))], now: NOW });
  assert.equal(old[0].label, "right");
});

test("a change the next read of the unit stops saying was a misread", () => {
  const [c] = labelChanges({ scores: [rentRow("r1", day(0)), otherOnLease("r2", day(1))], now: NOW });
  assert.equal(c.label, "wrong");
});

test("a read that did not see the unit says nothing", () => {
  const [c] = labelChanges({ scores: [rentRow("r1", day(0)), marker("r2", day(1)), otherOnLease("r3", day(2), "l9")], now: NOW });
  assert.equal(c.label, null);
});

test("a read that proposes withdrawing the lease did not see it, so it says nothing about a price", () => {
  const gone = (run, at) => ({ listing_id: "L", run_id: run, run_at: at, change_key: "W", kind: "lease_withdrawn", lease_id: "l1", field: "unavailable", old_value: false, new_value: true });
  const [c] = labelChanges({ scores: [rentRow("r1", day(0)), gone("r2", day(1)), gone("r3", day(2)), rentRow("r4", day(5))], now: NOW });
  assert.equal(c.label, "right");
});

test("a website that moved to a third price before it held is left unlabelled, after it held it counts as right", () => {
  const moved = labelChanges({ scores: [rentRow("r1", day(0)), rentRow("r2", day(1), { key: "K2", rent: 1199 })], now: NOW });
  assert.equal(moved[0].label, null);
  const held = labelChanges({ scores: [rentRow("r1", day(0)), rentRow("r2", day(1)), rentRow("r3", day(2)), rentRow("r4", day(3), { key: "K2", rent: 1199 })], now: NOW });
  assert.equal(held.find((c) => c.changeKey === "K1").label, "right");
});

test("an applied change the next read puts back is wrong; one that stays is right", () => {
  const ev = [{ listing_id: "L", status: "applied", applied: true, created_at: day(0), detail: { changeKey: "K1" } }];
  const back = labelChanges({ scores: [rentRow("r1", day(0)), rentRow("r2", day(1), { key: "K2", rent: 1350, old: 1225 })], events: ev, now: NOW });
  assert.equal(back.find((c) => c.changeKey === "K1").label, "wrong");
  const stays = labelChanges({ scores: [rentRow("r1", day(0)), otherOnLease("r2", day(1)), otherOnLease("r3", day(2))], events: ev, now: NOW });
  assert.equal(stays[0].label, "right");
});

test("with no event, the row's own verdict says it was applied", () => {
  const scores = [{ ...rentRow("r1", day(0)), policy_apply: true }, otherOnLease("r2", day(1)), otherOnLease("r3", day(2))];
  assert.equal(labelChanges({ scores, now: NOW })[0].label, "right");
});

test("a person's apply or reject, the checker, an Undo and a landlord edit label it", () => {
  const scores = [rentRow("r1", day(0))];
  const person = (status, applied) => [{ listing_id: "L", status, applied, verdict_by: "admin", created_at: day(1), detail: { changeKey: "K1" } }];
  assert.equal(labelChanges({ scores, events: person("applied", true), now: NOW })[0].label, "right");
  assert.equal(labelChanges({ scores, events: person("rejected", false), now: NOW })[0].label, "wrong");
  // The sync clearing it as superseded is not a person's verdict.
  const cleared = [{ listing_id: "L", status: "rejected", applied: false, verdict_by: "admin", created_at: day(1), detail: { changeKey: "K1", clearedBy: "superseded" } }];
  assert.equal(labelChanges({ scores, events: cleared, now: NOW })[0].label, null);
  assert.equal(labelChanges({ scores, fixItems: [{ listing_id: "L", change_key: "K1", verdict: "leave" }], now: NOW })[0].label, "wrong");
  const undone = [{ listing_id: "L", status: "applied", applied: true, created_at: day(0), detail: { changeKey: "K1", undone: { at: day(1) } } }];
  const u = labelChanges({ scores, events: undone, now: NOW })[0];
  assert.equal(u.label, "wrong");
  assert.equal(u.weight, 0.5);
  const applied = [{ listing_id: "L", status: "applied", applied: true, created_at: day(0), detail: { changeKey: "K1" } }];
  const e = labelChanges({ scores, events: applied, edits: [{ scope_id: "l1", field: "rent", at: day(2) }], now: NOW })[0];
  assert.equal(e.label, "wrong");
  assert.equal(e.weight, 0.5);
});

test("an applied withdrawal the next read relists is wrong", () => {
  const w = { listing_id: "L", run_id: "r1", run_at: day(0), change_key: "W1", kind: "lease_withdrawn", lease_id: "l1", field: "unavailable", old_value: false, new_value: true, jev: jev("listed", 0.05, { invert: true }) };
  const back = { listing_id: "L", run_id: "r2", run_at: day(1), change_key: "R1", kind: "unit_relisted", lease_id: "l1", field: "availability", new_value: { available: true } };
  const [c] = labelChanges({ scores: [w, back], events: [{ listing_id: "L", status: "applied", applied: true, created_at: day(0), detail: { changeKey: "W1" } }], now: NOW });
  assert.equal(c.label, "wrong");
});

const many = (n, p, label) => Array.from({ length: n }, () => ({ kind: "rent", p, label, weight: 1 }));

test("scores at a threshold: yes right, no caught a wrong one", () => {
  const s = scoreAt([...many(9, 0.95, "right"), ...many(1, 0.95, "wrong"), ...many(4, 0.3, "wrong"), ...many(1, 0.3, "right")], 0.9);
  assert.equal(s.precision, 0.9);
  assert.equal(s.catchRate, 0.8);
  assert.equal(s.labelled, 15);
});

test("no suggestion on fewer than 50 labelled changes", () => {
  const s = suggestThreshold(many(20, 0.95, "right"), 0.9);
  assert.equal(s.threshold, null);
  assert.match(s.reason, /20 of 50/);
});

test("suggests the lowest threshold that keeps yes 95% right, at most 0.1 away", () => {
  // Jev is right well below 0.9: 0.8 and up is all right, under 0.75 mostly wrong.
  const items = [...many(40, 0.95, "right"), ...many(20, 0.82, "right"), ...many(20, 0.5, "wrong")];
  const s = suggestThreshold(items, 0.9);
  assert.equal(s.threshold, 0.8);
  assert.ok(s.passThen > s.passNow);
  // It would go lower still, but one suggestion moves at most 0.1.
  const all = [...many(30, 0.95, "right"), ...many(30, 0.6, "right"), ...many(10, 0.2, "wrong")];
  assert.equal(suggestThreshold(all, 0.9).threshold, 0.8);
});

test("raises the threshold when yes falls short everywhere in reach", () => {
  const items = [...many(30, 0.95, "right"), ...many(30, 0.95, "wrong")];
  const s = suggestThreshold(items, 0.9);
  assert.equal(s.threshold, 0.95);
  assert.match(s.reason, /raise/);
});

test("no suggestion when too few changes reach any threshold in reach", () => {
  const s = suggestThreshold([...many(60, 0.4, "right")], 0.9);
  assert.equal(s.threshold, null);
  assert.match(s.reason, /too few/);
});

test("the scorecard covers every kind, by model and by platform", () => {
  const items = [{ kind: "rent", p: 0.95, label: "right", weight: 1, model: "m1", platform: "recipe" }, { kind: "date", p: 0.2, label: "right", weight: 1, model: "m1", platform: "zillow" }];
  const card = scorecard(items);
  assert.equal(card.kinds.length, 7);
  assert.equal(card.kinds.find((k) => k.kind === "date").accuracy, 0);
  assert.equal(card.byModel[0].key, "m1");
  assert.equal(card.byPlatform.length, 2);
  assert.ok(MIN_LABELLED === 50);
});

// PR 509 review fixes.
const seenMarker = (run, at, complete, seenUnits = []) => ({ listing_id: "L", run_id: run, run_at: at, change_key: "run", kind: "run", new_value: { complete, seenUnits } });
const goneRow = (run, at, { unitKey = null, p = 0.3 } = {}) => ({ listing_id: "L", run_id: run, run_at: at, change_key: `lease_withdrawn|${unitKey ?? ""}|l9|unavailable|true`, kind: "lease_withdrawn", lease_id: "l9", unit_id: "u9", unit_key: unitKey, field: "unavailable", old_value: false, new_value: true, platform: "recipe", jev: jev("listed", 1 - p, { invert: true }) });

test("the same change under another key is one change, and the re-proposal confirms it", () => {
  const sunday = rentRow("r1", day(0), { key: "rent_change|n:a|l1|rent|{\"rent\":1225}" });
  const weekday = (run, at) => ({ ...rentRow(run, at, { key: "rent_change||l1|rent,rentIsPerPerson|{\"rent\":1225,\"rentIsPerPerson\":false}" }), field: "rent,rentIsPerPerson", new_value: { rent: 1225, rentIsPerPerson: false }, jev: null });
  const out = labelChanges({ scores: [sunday, weekday("r2", day(1)), weekday("r3", day(2))], now: NOW });
  assert.equal(out.length, 1);
  assert.equal(out[0].label, "right");
});

test("withdrawals proposed again by partial reads that missed the unit confirm nothing", () => {
  const scores = [goneRow("r1", day(0)), seenMarker("r1", day(0), true), goneRow("r2", day(1)), seenMarker("r2", day(1), false), goneRow("r3", day(2)), seenMarker("r3", day(2), false)];
  const [c] = labelChanges({ scores, now: Date.parse(day(3)) });
  assert.equal(c.label, null);
  // The same proposals from reads that saw the whole list do.
  const full = [goneRow("r1", day(0)), seenMarker("r1", day(0), true), goneRow("r2", day(1)), seenMarker("r2", day(1), true), goneRow("r3", day(2)), seenMarker("r3", day(2), true)];
  assert.equal(labelChanges({ scores: full, now: Date.parse(day(3)) })[0].label, "right");
});

test("a read that saw the unit and planned nothing for it counts", () => {
  // Proposed, then a read saw the unit and did not say it: a misread.
  const proposed = labelChanges({ scores: [rentRow("r1", day(0)), seenMarker("r1", day(0), false, ["u1"]), seenMarker("r2", day(1), false, ["u1"])], now: NOW });
  assert.equal(proposed[0].label, "wrong");
  // Applied, then two reads saw the unit and proposed nothing: it held.
  const applied = labelChanges({ scores: [{ ...rentRow("r1", day(0)), policy_apply: true }, seenMarker("r2", day(1), false, ["u1"]), seenMarker("r3", day(2), false, ["u1"])], now: NOW });
  assert.equal(applied[0].label, "right");
  // A marker that did not see the unit says nothing.
  const missed = labelChanges({ scores: [rentRow("r1", day(0)), seenMarker("r2", day(1), false, ["u7"])], now: Date.parse(day(2)) });
  assert.equal(missed[0].label, null);
});

test("at the highest threshold a short yes says it cannot go higher", () => {
  const items = [...Array(50)].map(() => ({ label: "right", p: 0.97 })).concat([...Array(10)].map(() => ({ label: "wrong", p: 0.97 })));
  const s = suggestThreshold(items, 0.95);
  assert.equal(s.threshold, null);
  assert.match(s.reason, /cannot go higher/);
});

test("per person or whole unit has no threshold to tune", () => {
  const card = scorecard([]);
  const basis = card.kinds.find((k) => k.kind === "basis");
  assert.equal(basis.tunable, false);
  assert.equal(basis.suggestion.threshold, null);
});

test("a landlord re-edit counts on a change to two fields (release 514 review)", () => {
  const two = { ...rentRow("r1", day(0)), field: "rent,availableFrom" };
  const applied = [{ listing_id: "L", status: "applied", applied: true, created_at: day(0), detail: { changeKey: "K1" } }];
  const e = labelChanges({ scores: [two], events: applied, edits: [{ scope_id: "l1", field: "rent", at: day(2) }], now: NOW })[0];
  assert.equal(e.label, "wrong");
  assert.equal(e.weight, 0.5);
});
