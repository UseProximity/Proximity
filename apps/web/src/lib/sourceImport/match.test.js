import { test } from "node:test";
import assert from "node:assert/strict";
import { nameMatchAliases, naturalName, matchUnits, stableJson, namesAUnit, planLetter, unitTag } from "./match.js";

const db = [
  { id: "u1", name: "Pershing", bedrooms: 2, bathrooms: 2, area: 900 },
  { id: "u2", name: "London", bedrooms: 1, bathrooms: 1, area: 600 },
  { id: "u3", name: null, bedrooms: 3, bathrooms: 2, area: 1200 },
];

test("a unit matched by name is pinned to its key", () => {
  const rows = nameMatchAliases([{ key: "n:pershing", name: "Pershing", bedrooms: 2, bathrooms: 2, area: 900 }], db);
  assert.deepEqual(rows.map((r) => [r.source_key, r.unit_id]), [["n:pershing", "u1"]]);
});

test("a layout-only match is a guess and is never pinned", () => {
  const rows = nameMatchAliases([{ key: "l:3-2-1200", name: null, bedrooms: 3, bathrooms: 2, area: 1200 }], db);
  assert.equal(rows.length, 0);
});

test("a key already pinned to that unit is not saved again", () => {
  const rows = nameMatchAliases([{ key: "n:london", name: "London", bedrooms: 1, bathrooms: 1, area: 600 }], db, new Map([["n:london", "u2"]]));
  assert.equal(rows.length, 0);
});

test("a key the read lists twice is ambiguous and never pinned", () => {
  const u = { key: "n:london", name: "London", bedrooms: 1, bathrooms: 1, area: 600 };
  assert.equal(nameMatchAliases([u, { ...u }], db).length, 0);
});

test("a unit read off its own page is pinned to that unit", () => {
  const rows = nameMatchAliases([{ key: "n:apt4", name: "Apt 4", pinnedUnitId: "u3", bedrooms: 3, bathrooms: 2, area: 1200 }], db);
  assert.deepEqual(rows.map((r) => r.unit_id), ["u3"]);
});

test("of two names for one plan, the word wins over the code", () => {
  assert.equal(naturalName("A012", "London"), "London");
  assert.equal(naturalName("Pershing", "B.22"), "Pershing");
  assert.equal(naturalName("Plan 3", "The Musial"), "The Musial");
  assert.equal(naturalName("London", "Paris"), "London");
});

test("a name that is the other plus the address is the same unit", async () => {
  const { nameWithin, matchUnits, genericName } = await import("./match.js");
  const place = "7350 Lindell Blvd, St. Louis, MO 63130";
  assert.equal(nameWithin("302", "7350 Lindell Blvd. -302", place), true);
  assert.equal(nameWithin("307", "7350 Lindell -307", place), true);
  assert.equal(nameWithin("302", "7350 Lindell Blvd. -307", place), false);
  assert.equal(nameWithin("A1", "A1 Renovated", place), false);
  assert.equal(nameWithin("A1", "A10", place), false);
  const units = [{ id: "a", name: "302", bedrooms: 0, bathrooms: 1 }, { id: "b", name: "307", bedrooms: 1, bathrooms: 1 }];
  const { pairs, unmatched } = matchUnits([{ name: "7350 Lindell Blvd. -302", bedrooms: 0, bathrooms: 1 }], units, { place });
  assert.equal(pairs[0].db.id, "a");
  assert.deepEqual(unmatched.map((u) => u.id), ["b"]);
  // With both on the listing, the exact name wins and the short one is left over.
  const both = matchUnits([{ name: "7350 Lindell Blvd. -302", bedrooms: 0, bathrooms: 1 }], [units[0], { id: "c", name: "7350 Lindell Blvd. -302", bedrooms: 0, bathrooms: 1 }], { place });
  assert.equal(both.pairs[0].db.id, "c");
  assert.deepEqual(both.unmatched.map((u) => u.id), ["a"]);
  assert.equal(genericName("1 Bedroom"), true);
  assert.equal(genericName("Studio"), true);
  assert.equal(genericName("Ruby"), false);
});

test("a plan renamed by a merge still pairs with the unit under its other name", () => {
  const { pairs } = matchUnits([{ key: "n:london", name: "London", aka: ["A012"], bedrooms: 1, bathrooms: 1 }], [{ id: "a12", name: "A012", bedrooms: 1, bathrooms: 1, unit_leases: [] }, { id: "a14", name: "A014", bedrooms: 1, bathrooms: 1, unit_leases: [] }]);
  assert.equal(pairs.find((p) => p.snap?.name === "London")?.db?.id, "a12");
});

test("stableJson ignores key order", () => {
  assert.equal(stableJson({ b: 1, a: [{ d: 2, c: 3 }] }), stableJson({ a: [{ c: 3, d: 2 }], b: 1 }));
});

test("a website name that tells one home or plan apart", () => {
  const place = "7350 Lindell Blvd, St. Louis, MO 63130 ";
  for (const n of [null, "", "Studio", "1 bed / 1 bath", "2 Bedroom", "7350 Lindell Blvd Studio"]) assert.equal(namesAUnit(n, place), false, String(n));
  for (const n of ["302", "7350 Lindell Blvd. -302", "Tokyo", "BlakeA1", "Unit 4B"]) assert.equal(namesAUnit(n, place), true, n);
});

/* "Floor Plan C" style names (Wyatt, 2026-12-08: 3620 Texas, The Lange). */
test("a generic word and one letter is a lettered plan, not a unit name", () => {
  assert.equal(planLetter("Floor Plan C"), "C");
  assert.equal(planLetter("Plan 2"), "2");
  assert.equal(planLetter("Type-b"), "B");
  assert.equal(planLetter("Apt B"), null);
  assert.equal(planLetter("Unit 5548"), null);
  assert.equal(planLetter("Floor Plan C2"), null);
  assert.equal(namesAUnit("Floor Plan C"), false);
  assert.equal(namesAUnit("3620 Texas Floor Plan C", "3620 Texas Ave"), false);
  assert.equal(namesAUnit("Apt B"), true);
  assert.equal(unitTag("Apt B"), "B");
  assert.equal(unitTag("Unit 5548"), null);
});

const texas = [
  { id: "b", name: "Apt B", bedrooms: 2, bathrooms: 1, area: 900 },
  { id: "f", name: "Apt F", bedrooms: 1, bathrooms: 1, area: 600 },
];

test("same letter and same layout is that unit", () => {
  const { pairs } = matchUnits([{ key: "n:floorplanb", name: "Floor Plan B", bedrooms: 2, bathrooms: 1, area: 850 }], texas);
  assert.equal(pairs[0].db?.id, "b");
});

test("a different letter is never paired, even at the same layout and size", () => {
  const { pairs, unmatched } = matchUnits([{ key: "n:floorplanc", name: "Floor Plan C", bedrooms: 2, bathrooms: 1, area: 900 }], texas);
  assert.equal(pairs[0].db, null);
  assert.equal(unmatched.length, 2);
});

test("the same letter with another layout is not that unit", () => {
  const { pairs } = matchUnits([{ key: "n:floorplanf", name: "Floor Plan F", bedrooms: 2, bathrooms: 2 }], texas);
  assert.equal(pairs[0].db, null);
});

// PR 508 review fixes.
test("a lettered plan still pairs by size with a unit that has no letter of its own", () => {
  const db = [
    { id: "a", name: "2 Bedroom", bedrooms: 2, bathrooms: 1, area: 900 },
    { id: "b", name: "1 Bedroom", bedrooms: 1, bathrooms: 1, area: 600 },
  ];
  const { pairs, unmatched } = matchUnits([
    { key: "n:plana", name: "Plan A", bedrooms: 2, bathrooms: 1, area: 900 },
    { key: "n:planb", name: "Plan B", bedrooms: 1, bathrooms: 1, area: 600 },
  ], db);
  assert.deepEqual(pairs.map((p) => p.db?.id), ["a", "b"]);
  assert.equal(unmatched.length, 0);
});

test("a lettered plan never pairs by size with a unit tagged another letter", () => {
  const { pairs } = matchUnits([{ key: "n:plana", name: "Plan A", bedrooms: 2, bathrooms: 1, area: 900 }], [{ id: "c", name: "Apt C", bedrooms: 2, bathrooms: 1, area: 900 }]);
  assert.equal(pairs[0].db, null);
});

test("longer layout-only names are not unit names", () => {
  for (const n of ["Studio / 1 Bath", "Two Bedroom", "2 Bed 2 Bath Townhome", "1 Bedroom Apartment", "3 Bed / 2.5 Bath", "Two Bedroom Two Bath"]) {
    assert.equal(namesAUnit(n), false, n);
  }
  for (const n of ["Tokyo", "BlakeA1", "302", "The Aspen"]) assert.equal(namesAUnit(n), true, n);
});

test("a short number that is also a word of the address is still a unit's name", () => {
  assert.equal(namesAUnit("302", "302 N Euclid Ave Euclid Lofts"), true);
  assert.equal(namesAUnit("7350 Lindell Blvd Studio", "7350 Lindell Blvd"), false);
  assert.equal(namesAUnit("Euclid Lofts", "302 N Euclid Ave Euclid Lofts"), false);
  assert.equal(namesAUnit("Tokyo", "Tokyo Lofts"), false);
});
