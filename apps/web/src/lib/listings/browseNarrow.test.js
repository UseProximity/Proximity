/*
 * Run with: npm test (from apps/web).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { encodeLeaseFilters, decodeLeaseFilters, narrowFromParams, narrowLeaseGroups } from "./browseNarrow.js";

// University Square as Esther saw it (2026-12-01): one unit, a student's 4 or 6
// month sublease beside the company's 12 month lease.
const unit = { id: "u1", bedrooms: 2, bathrooms: 2 };
const sublease = { id: "sub", rent: 1000, sublease: true, furnished: true, leaseTermMonths: [4, 6], availableFrom: "2026-12-19" };
const company = { id: "co", rent: null, sublease: false, furnished: null, leaseTermMonths: [12], availableFrom: null };
const unstated = { id: "open", rent: null, sublease: false, furnished: true, leaseTermMonths: [], availableFrom: null };
const groups = [{ unit, leases: [company, sublease] }];
const ids = (r) => r.groups.flatMap((g) => g.leases.map((l) => l.id));

test("only lease filters go in the URL, and come back out", () => {
  const text = encodeLeaseFilters({ leaseAvailability: ["semester-term"], bedrooms: "2", maxBedrooms: "2", distance: "20", amenities: ["gym"], furnished: "", savedOnly: true });
  assert.deepEqual(JSON.parse(text), { leaseAvailability: ["semester-term"], bedrooms: "2", maxBedrooms: "2" });
  assert.deepEqual(decodeLeaseFilters(text), { leaseAvailability: ["semester-term"], bedrooms: "2", maxBedrooms: "2" });
  assert.equal(encodeLeaseFilters({ distance: "20" }), null);
  assert.equal(encodeLeaseFilters(null), null);
});

test("a malformed ?lf= is ignored", () => {
  assert.equal(decodeLeaseFilters("not json"), null);
  assert.equal(decodeLeaseFilters("[1,2]"), null);
  assert.equal(decodeLeaseFilters('{"distance":"20"}'), null);
  assert.deepEqual(decodeLeaseFilters('{"maxRent":{"x":1},"furnished":"furnished"}'), { furnished: "furnished" });
  assert.equal(narrowFromParams(new URLSearchParams("")), null);
});

test("a semester search lists only the sublease", () => {
  const narrow = narrowFromParams(new URLSearchParams({ lf: encodeLeaseFilters({ leaseAvailability: ["semester-term"] }) }));
  const r = narrowLeaseGroups(groups, groups, narrow);
  assert.deepEqual(ids(r), ["sub"]);
  assert.equal(r.narrowed, true);
  assert.equal(r.shown, 1);
  assert.equal(r.total, 2);
});

test("a lease with no stated length stays, after the ones that fit", () => {
  const g = [{ unit, leases: [unstated, company, sublease] }];
  const r = narrowLeaseGroups(g, g, { filters: { leaseAvailability: ["semester-term"] } });
  assert.deepEqual(ids(r), ["sub", "open"]);
});

test("nothing fits any more: every lease is shown, flagged", () => {
  const r = narrowLeaseGroups(groups, groups, { filters: { leaseAvailability: ["academic-year"] } });
  assert.deepEqual(ids(r), ["co", "sub"]);
  assert.equal(r.noFit, true);
  assert.equal(r.narrowed, false);
});

test("nothing fits: every lease, not just the saved picks' cut", () => {
  const picked = [{ unit, leases: [company] }];
  const r = narrowLeaseGroups(picked, groups, { filters: { leaseAvailability: ["academic-year"] } });
  assert.deepEqual(ids(r), ["co", "sub"]);
  assert.equal(r.noFit, true);
  assert.equal(r.shown, 2);
});

test("saved picks that hide the search's lease give way to it", () => {
  const picked = [{ unit, leases: [company] }];
  const r = narrowLeaseGroups(picked, groups, { filters: { leaseAvailability: ["semester-term"] } });
  assert.deepEqual(ids(r), ["sub"]);
});

test("bedrooms narrow by unit", () => {
  const studio = { id: "u0", bedrooms: 0 };
  const g = [{ unit: studio, leases: [{ id: "s", rent: 900, leaseTermMonths: [12] }] }, ...groups];
  const r = narrowLeaseGroups(g, g, { filters: { bedrooms: "2", maxBedrooms: "2" } });
  assert.deepEqual(ids(r), ["co", "sub"]);
});

test("no search: the list is untouched", () => {
  const r = narrowLeaseGroups(groups, null, null);
  assert.equal(r.groups, groups);
  assert.equal(r.narrowed, false);
  assert.equal(r.noFit, false);
});

test("every lease fits: no note", () => {
  const r = narrowLeaseGroups(groups, groups, { filters: { bedrooms: "2" } });
  assert.equal(r.narrowed, false);
  assert.deepEqual(ids(r), ["co", "sub"]);
});
