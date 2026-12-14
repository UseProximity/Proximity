import { test } from "node:test";
import assert from "node:assert/strict";
import { shadowRows, onPlatforms, releasesBatch, heldForSecondRead, actionOf, changeKey, saidOtherwiseBefore, sourceOf, streakKey, streaksFrom, RUN_MARKER, PAGE_READ_SOURCES } from "./shadow.js";
import { TRUST } from "./score.js";
import { makeSnapshot } from "./snapshot.js";

const NOW = Date.parse("2026-11-24T12:00:00Z");
const state = {
  listing_units: [
    { id: "u1", name: "Pershing", bedrooms: 2, bathrooms: 2, area: 900, unit_leases: [{ id: "l1", rent: 1500 }, { id: "l2", rent: null }] },
  ],
};
const snapshot = { trace: { reader: "rentcafe-embedded" }, units: [{ key: "n:pershing", name: "Pershing", bedrooms: 2, bathrooms: 2, area: 900, offers: [{ rent: 1450, rentExact: true, dateStated: true }] }] };
const rent = (extra = {}) => ({ kind: "rent_change", unitKey: "n:pershing", unitId: "u1", leaseId: "l1", field: "rent", old: { rent: 1500 }, new: { rent: 1450 }, facts: { rentExact: true }, verdict: { apply: true }, ...extra });
const learnings = { synced: new Map([["lease:l1", { rent: 1500 }]]) };

test("an exact rent move from a structured reader applies, like today", () => {
  const [r] = shadowRows({ changes: [rent()], snapshot, state, learnings, now: NOW });
  assert.equal(r.platform, "rentcafe-embedded");
  assert.equal(r.ledger_apply, true);
  assert.equal(r.policy_apply, true);
});

test("a starting-at rent is capped and does not apply over an exact one", () => {
  const [r] = shadowRows({ changes: [rent({ facts: { rentExact: false } })], snapshot, state, learnings, now: NOW });
  assert.equal(r.read_quality, 0.5);
  assert.equal(r.ledger_apply, false);
});

test("a landlord edit with the website unchanged since stays", () => {
  const edits = new Map([["l1", "2026-01-01T00:00:00Z"]]);
  const c = rent({ new: { rent: 1500 } }); // the website still says what the sync wrote
  const [r] = shadowRows({ changes: [c], snapshot, state, learnings, landlordEdits: edits, now: NOW });
  assert.equal(r.landlord_edited, true);
  assert.equal(r.ledger_apply, false);
});

test("a landlord-chosen blank rent goes hidden", () => {
  const edits = new Map([["l2", "2026-01-01T00:00:00Z"]]);
  const c = rent({ leaseId: "l2", old: { rent: 1200 }, new: { rent: 1450 } });
  const [r] = shadowRows({ changes: [c], snapshot, state, learnings, landlordEdits: edits, now: NOW });
  assert.equal(r.ledger_hidden, true);
});

test("a withdrawal needs the second read in a row", () => {
  const w = { kind: "lease_withdrawn", unitKey: "n:pershing", unitId: "u1", leaseId: "l1", field: "unavailable", old: null, new: { unavailable: true }, verdict: { apply: true } };
  const full = { ...snapshot, unitListComplete: true };
  const [first] = shadowRows({ changes: [w], snapshot: full, state, learnings, now: NOW });
  assert.equal(first.ledger_apply, false);
  const [partial] = shadowRows({ changes: [w], snapshot, state, learnings, priorRuns: new Map([[streakKey(changeKey(w)), 1]]), now: NOW });
  assert.equal(partial.ledger_apply, false); // the read did not see the whole list
  const [second] = shadowRows({ changes: [w], snapshot: full, state, learnings, priorRuns: new Map([[streakKey(changeKey(w)), 1]]), now: NOW });
  assert.equal(second.ledger_apply, true);
});

test("a held run records today's rules as not applied", () => {
  const [r] = shadowRows({ changes: [rent()], snapshot, state, learnings, holdReason: "churn_hold", now: NOW });
  assert.equal(r.policy_apply, false);
});

test("filling an empty field is a fill, not an update", () => {
  assert.equal(actionOf({ kind: "lease_updated", field: "availableFrom", old: { availableFrom: null }, new: { availableFrom: "2027-08-01" } }), "fill");
});

test("a lease the landlord took down stays down while the website keeps showing it", () => {
  const c = { kind: "unit_relisted", auto: false, unitKey: "n:pershing", unitId: "u1", leaseId: "l1", field: "unavailable", old: true, new: false, verdict: { apply: false } };
  const [r] = shadowRows({ changes: [c], snapshot, state, learnings, now: NOW });
  assert.equal(r.landlord_edited, true);
  assert.equal(r.ledger_apply, false);
});

test("specs on a unit the landlord made stay the landlord's", () => {
  const c = { kind: "spec_mismatch", unitKey: "n:pershing", unitId: "u1", field: "area", old: { area: 900 }, new: { area: 950 }, verdict: { apply: false } };
  const [r] = shadowRows({ changes: [c], snapshot, state, learnings, now: NOW });
  assert.equal(r.ledger_apply, false);
});

test("a read whose units jump by more than half adds nothing (another building)", () => {
  const units = ["a", "b", "c"].map((n) => ({ kind: "unit_new", unitKey: `n:${n}`, field: "unit", old: null, new: { name: n }, verdict: { apply: true } }));
  const rows = shadowRows({ changes: units, snapshot, state, learnings, now: NOW });
  assert.ok(rows.every((r) => !r.ledger_apply));
});

test("descriptions and specials wait for the weekly read", () => {
  const [r] = shadowRows({ changes: [{ kind: "property_updated", field: "description", old: null, new: { description: "x" }, verdict: { apply: false } }], snapshot, state, learnings, now: NOW });
  assert.equal(r.ledger_apply, false);
});

test("a lease with no synced record (from before 11/11) is not the landlord's", () => {
  const c = { kind: "rent_change", unitKey: "n:pershing", unitId: "u1", leaseId: "l1", field: "rent", old: { rent: 1500 }, new: { rent: 1450 }, facts: { rentExact: true }, verdict: { apply: true } };
  const [r] = shadowRows({ changes: [c], snapshot: { ...snapshot, trace: { reader: "g5" } }, state, learnings: { synced: new Map() }, now: NOW });
  assert.equal(r.landlord_edited, false);
  assert.equal(r.ledger_apply, true);
});

test("the listing gate stands whatever the score", () => {
  const c = { kind: "lease_new", gated: true, note: "waiting for the landlord to publish", unitKey: "n:pershing", unitId: "u1", field: "lease", old: null, new: { rent: 1400 }, verdict: { apply: false } };
  const [r] = shadowRows({ changes: [c], snapshot: { ...snapshot, trace: { reader: "g5" } }, state, learnings, now: NOW });
  assert.equal(r.ledger_apply, false);
  assert.equal(r.ledger_reason, "waiting for the landlord to publish");
});

test("a landlord edit loses only once the website has said something different before", () => {
  const edits = new Map([["l1", "2026-08-01T00:00:00Z"]]);
  const c = rent({ new: { rent: 1450 } });
  const none = { synced: new Map() };
  const [first] = shadowRows({ changes: [c], snapshot: { ...snapshot, trace: { reader: "g5" } }, state, learnings: none, landlordEdits: edits, now: NOW });
  assert.equal(first.ledger_apply, false); // first sighting: the landlord may have just edited away from it
  const before = new Map([["l1", [{ field: "rent", value: { rent: 1500 } }]]]);
  const [moved] = shadowRows({ changes: [c], snapshot: { ...snapshot, trace: { reader: "g5" } }, state, learnings: none, landlordEdits: edits, priorValues: before, now: NOW });
  assert.equal(moved.ledger_apply, true); // the site said $1,500 before and now says $1,450; the edit is 115 days old
});

test("a duplicate unit's lease is withdrawn on the second read, whatever the read missed", () => {
  const w = { kind: "lease_withdrawn", unitId: "u1", leaseId: "l1", field: "unavailable", old: null, new: { unavailable: true }, verdict: { apply: false }, note: "a duplicate of 7350 Lindell Blvd. -302", detail: { duplicateOf: "u9" } };
  const [first] = shadowRows({ changes: [w], snapshot, state, learnings, now: NOW });
  assert.equal(first.ledger_apply, false);
  const [second] = shadowRows({ changes: [w], snapshot, state, learnings, priorRuns: new Map([[streakKey(changeKey(w)), 1]]), now: NOW });
  assert.equal(second.ledger_apply, true);
  assert.equal(second.trust, 0.9);
});

test("the website saying the same thing in another key order has not moved", () => {
  const prior = new Map([["l1", [{ field: "availableFrom,leaseTermMonths", value: { availableFrom: "2027-08-01", leaseTermMonths: [12] } }]]]);
  assert.equal(saidOtherwiseBefore(prior, "l1", "leaseTermMonths,availableFrom", { leaseTermMonths: [12], availableFrom: "2027-08-01" }), false);
  assert.equal(saidOtherwiseBefore(prior, "l1", "leaseTermMonths,availableFrom", { leaseTermMonths: [12], availableFrom: "2027-09-01" }), true);
});

test("a landlord's edit to a unit does not block a new lease on it", () => {
  const edits = new Map([["u1", "2026-11-20T00:00:00Z"]]);
  const c = { kind: "lease_new", unitKey: "n:pershing", unitId: "u1", field: "rent", old: null, new: { rent: 1400 }, verdict: { apply: true } };
  const [r] = shadowRows({ changes: [c], snapshot, state, learnings, landlordEdits: edits, now: NOW });
  assert.equal(r.landlord_edited, false);
  assert.equal(r.ledger_apply, true);
});

test("a starting-at price can replace the sync's own starting-at price", () => {
  const rough = { ...snapshot, trace: { reader: "g5" }, units: [{ ...snapshot.units[0], offers: [{ rent: 1450, rentExact: false }] }] };
  const [r] = shadowRows({ changes: [rent({ facts: { rentExact: false } })], snapshot: rough, state, learnings, now: NOW });
  assert.equal(r.read_quality, 1);
  assert.equal(r.ledger_apply, true);
});

test("a unit that may be a new one renamed is not withdrawn by the scores", () => {
  const c = { kind: "lease_withdrawn", lookalike: true, note: "the draft may be this unit renamed", unitId: "u1", leaseId: "l1", field: "unavailable", old: false, new: true, detail: { unitGone: true }, verdict: { apply: false } };
  const [r] = shadowRows({ changes: [c], snapshot: { ...snapshot, unitListComplete: true }, state, learnings, priorRuns: new Map([[changeKey(c), 3]]), now: NOW });
  assert.equal(r.ledger_apply, false);
});

test("Zillow and Apartments.com reads carry the listing-site trust (PR 483 review)", () => {
  const s = sourceOf({ detail: {} }, { fromModel: true }, { sourceUrl: "https://www.apartments.com/the-place-st-louis-mo/abc/", platform: "generic" });
  assert.equal(s.source, "portalSite");
  assert.equal(s.trust, TRUST.portalSite);
  assert.equal(sourceOf({ detail: {} }, { fromModel: true }, { sourceUrl: "https://example.com", platform: "generic" }).source, "model");
});

test("a unit page's lease lengths read from the landlord's prose go to Jev; its page-data facts do not (2026-12-09)", () => {
  const c = (field, kind = "lease_updated") => ({ kind, field, detail: { fromUnitPage: "https://www.zillow.com/homedetails/x/1_zpid/" } });
  const textUnit = { key: "unit-page:u1", textFacts: true };
  assert.equal(sourceOf(c("leaseTermMonths"), textUnit, {}).source, "unit_page_text");
  assert.equal(sourceOf(c("availableFrom"), textUnit, {}).source, "unit_page_text");
  assert.ok(PAGE_READ_SOURCES.has("unit_page_text"));
  // A price on the same page is page data: no Jev.
  assert.equal(sourceOf(c("rent", "rent_change"), textUnit, {}).source, "unit_page");
  // A rent change carrying lengths read from the text, a new lease and a new unit: Jev (PR 512 review).
  assert.equal(sourceOf(c("rent, leaseTermMonths", "rent_change"), textUnit, {}).source, "unit_page_text");
  assert.equal(sourceOf(c("lease", "lease_new"), textUnit, {}).source, "unit_page_text");
  // From the landlord's list rather than a unit's own page: still Jev, at structured trust.
  const fromList = sourceOf({ kind: "unit_new", field: "unit", detail: {} }, textUnit, { platform: "link-index" });
  assert.equal(fromList.source, "unit_page_text");
  assert.equal(fromList.trust, TRUST.structured);
  // Lengths from Zillow's own field: no Jev.
  assert.equal(sourceOf(c("leaseTermMonths"), { key: "unit-page:u1" }, {}).source, "unit_page");
});

test("a lease's change keeps its streak whichever unit key a read gave it (Union, 2026-12-08)", () => {
  const sunday = changeKey({ kind: "lease_withdrawn", unitKey: "n:ivas1", leaseId: "l9", field: "unavailable", new: true });
  const weekday = changeKey({ kind: "lease_withdrawn", unitKey: null, leaseId: "l9", field: "unavailable", new: true });
  assert.notEqual(sunday, weekday);
  assert.equal(streakKey(sunday), streakKey(weekday));
  // No lease: the unit key is the change's identity and stays.
  const unit = changeKey({ kind: "unit_new", unitKey: "n:tokyo", field: "unit", new: { name: "Tokyo|x" } });
  assert.equal(streakKey(unit), unit);
  // A new value holding "|" survives.
  assert.ok(streakKey(changeKey({ kind: "lease_updated", unitKey: "n:a", leaseId: "l1", field: "apartments", new: { apartments: "A|B" } })).endsWith('"A|B"}'));
});

// PR 508 review fixes.
test("unnamed plan notes are not a unit jump", () => {
  const notes = ["Floor Plan C", "Floor Plan F"].map((name) => ({ kind: "unit_new", unitKey: `n:${name}`, field: "unit", unnamedPlan: true, old: null, new: { name }, detail: { op: "none", draft: true } }));
  const rent = { kind: "rent_change", unitKey: "n:pershing", unitId: "u1", leaseId: "l1", field: "rent", old: { rent: 1500 }, new: { rent: 1450 }, facts: { rentExact: true }, verdict: { apply: true } };
  const rows = shadowRows({ changes: [rent, ...notes], snapshot, state, learnings: { synced: new Map([["lease:l1", { rent: 1500 }]]) }, now: NOW });
  assert.equal(rows[0].right_thing, 1);
});

test("a partial read that missed the unit neither counts nor breaks a withdrawal streak", () => {
  const gone = "lease_withdrawn|||l9|unavailable|true".replace("|||", "||");
  const row = (run, extra = {}) => ({ run_id: run, change_key: gone, unit_key: null, unit_id: "u9", ...extra });
  const marker = (run, complete, seenUnits = []) => ({ run_id: run, change_key: RUN_MARKER, new_value: { complete, seenUnits } });
  // Newest first: three partial weekday reads that missed u9, then a full Sunday read.
  const data = [row("r3"), marker("r3", false), row("r2"), marker("r2", false), row("r1"), marker("r1", false), row("r0"), marker("r0", true)];
  assert.equal(streaksFrom(data).priorRuns.get(streakKey(gone)), 1);
  // A partial read that saw u9 priced breaks it.
  const seen = [row("r1"), marker("r1", false), marker("r2", false, ["u9"]), row("r0"), marker("r0", true)];
  assert.equal(streaksFrom([...seen.slice(2)]).priorRuns.get(streakKey(gone)), undefined);
  // A read that saw the unit with its price gone counts whatever its list.
  assert.equal(streaksFrom([row("r1", { unit_key: "n:u9" }), marker("r1", false), row("r0"), marker("r0", true)]).priorRuns.get(streakKey(gone)), 2);
});

test("streaks on other changes still count every run", () => {
  const key = "rent_change|n:a|l1|rent|{\"rent\":1225}";
  const data = [{ run_id: "r2", change_key: key }, { run_id: "r2", change_key: RUN_MARKER, new_value: { complete: false, seenUnits: [] } }, { run_id: "r1", change_key: key }];
  assert.equal(streaksFrom(data).priorRuns.get(streakKey(key)), 2);
});

// Reader-type rollout (2026-12-10).
test("drafted units are not a unit jump", () => {
  const drafts = ["CLE-1TA", "CLE-1TB", "CLE-1TC", "CLE-1TD", "CLE-1TE"].map((name) => ({ kind: "unit_new", unitKey: `n:${name}`, field: "availability", old: null, new: { name }, detail: { op: "unit_insert", draft: true }, verdict: { apply: true } }));
  const rows = shadowRows({ changes: [rent(), ...drafts], snapshot, state, learnings, now: NOW });
  assert.equal(rows[0].right_thing, 1);
});

test("live new units past the cap still count as a jump", () => {
  const live = ["A", "B", "C", "D", "E"].map((name) => ({ kind: "unit_new", unitKey: `n:${name}`, field: "availability", old: null, new: { name }, detail: { op: "unit_insert", draft: false }, verdict: { apply: true } }));
  const rows = shadowRows({ changes: [rent(), ...live], snapshot, state, learnings, now: NOW });
  assert.ok(rows[0].right_thing < 1);
});

test("new units the reader confirmed at the listing's address are not a jump", () => {
  const names = ["G2", "F12", "F13", "S2", "S9"];
  const live = names.map((name) => ({ kind: "unit_new", unitKey: `n:${name}`, field: "availability", old: null, new: { name }, detail: { op: "unit_insert", draft: false }, verdict: { apply: true } }));
  const confirmed = { ...snapshot, units: [...(snapshot.units ?? []), ...names.map((name) => ({ key: `n:${name}`, name, offers: [], addressConfirmed: true }))] };
  const rows = shadowRows({ changes: [rent(), ...live], snapshot: confirmed, state, learnings, now: NOW });
  assert.equal(rows[0].right_thing, 1);
  // One unconfirmed unit among them is not enough for a jump on its own.
  const mixed = { ...confirmed, units: confirmed.units.map((u) => (u.key === "n:S9" ? { ...u, addressConfirmed: undefined } : u)) };
  assert.equal(shadowRows({ changes: [rent(), ...live], snapshot: mixed, state, learnings, now: NOW })[0].right_thing, 1);
});

test("an AppFolio unit keeps its address mark through the snapshot", () => {
  const snap = makeSnapshot({ sourceUrl: "https://x.appfolio.com/listings", units: [{ name: "G2", bedrooms: 1, bathrooms: 1, offers: [], addressConfirmed: true }, { name: "G3", bedrooms: 1, bathrooms: 1, offers: [] }] });
  assert.equal(snap.units.find((u) => u.name === "G2").addressConfirmed, true);
  assert.equal(snap.units.find((u) => u.name === "G3").addressConfirmed, undefined);
});

test("a run is on the approved platforms only when every change is", () => {
  const ok = ["sightmap", "rentcafe-embedded+securecafe"];
  assert.equal(onPlatforms(["sightmap", "sightmap"], ok), true);
  assert.equal(onPlatforms(["Sightmap"], ok), true);
  assert.equal(onPlatforms(["sightmap", "realpage-oll"], ok), false);
  assert.equal(onPlatforms([RUN_MARKER], ok), false);
  assert.equal(onPlatforms([], ok), false);
  assert.equal(onPlatforms(["sightmap"], []), false);
});

test("a held batch goes ahead on an approved reader, or once seen twice", () => {
  const rows = (platform, rir) => Array.from({ length: 6 }, () => ({ platform, ledger_apply: true, reads_in_row: rir }));
  assert.equal(releasesBatch(rows("sightmap", 1), ["sightmap"]), true);
  // Lofts at Forest Park, 12/7: 67 portal rents on their first read stay held.
  assert.equal(releasesBatch(rows("realpage-oll", 1), ["sightmap"]), false);
  assert.equal(releasesBatch(rows("realpage-oll", 2), ["sightmap"]), true);
  const mixed = [...rows("realpage-oll", 1).slice(0, 4), ...rows("realpage-oll", 2).slice(0, 2)];
  assert.equal(releasesBatch(mixed, []), false);
  // Nothing the ledger would apply: the hold stays, so its protections stay on.
  assert.equal(releasesBatch([{ platform: "realpage-oll", ledger_apply: false, reads_in_row: 1 }], []), false);
});

test("a held batch on its first read asks for a second read of an unchanged page", () => {
  const held = "run held: churn_hold";
  const row = (o) => ({ platform: "realpage-oll", ledger_apply: true, reads_in_row: 1, score: 0.9, need: 0.8, policy_reason: held, ...o });
  assert.equal(heldForSecondRead([row({})]), true);
  // Scored enough but waiting on its second read.
  assert.equal(heldForSecondRead([row({ ledger_apply: false })]), true);
  // Already read twice, or never close: nothing a second read would change.
  assert.equal(heldForSecondRead([row({ reads_in_row: 2 })]), false);
  assert.equal(heldForSecondRead([row({ ledger_apply: false, score: 0.2 })]), false);
  // Not held, or only a run marker.
  assert.equal(heldForSecondRead([row({ policy_reason: null })]), false);
  assert.equal(heldForSecondRead([row({ policy_reason: "run held: low_confidence" })]), false);
  assert.equal(heldForSecondRead([{ platform: RUN_MARKER, policy_reason: held, reads_in_row: 0, score: 0, need: 0 }]), false);
});
