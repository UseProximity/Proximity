/*
 * Run with: npm test (from apps/web).
 *
 * listingRentRanges is the one listing price every card, dashboard and the
 * listing page's description show, so they must agree, and a listing that is
 * all whole-unit must read as the browse card always has.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { getRentRangeLabel, listingRentRanges, rentRanges } from "@proximity/shared";

const lease = (rent, rentIsPerPerson = null, extra = {}) => ({ rent, rentIsPerPerson, ...extra });
const unit = (leases, extra = {}) => ({ leases, ...extra });
const view = (ranges) => ranges.map((r) => `${r.label}${r.perPerson ? "/person" : "/mo"}`);

test("a whole-unit listing reads as the browse card always has", () => {
  const units = [
    unit([lease(1000, false), lease(1500, false)]),
    unit([lease(1200, null), lease(2100, false)]),
    unit([lease(null, false)]),
  ];
  // The feed's old card: each unit's cheapest live lease, then the range.
  const cheapestPerUnit = [{ rent: 1000 }, { rent: 1200 }, { rent: null }];
  assert.deepEqual(view(listingRentRanges(units)), [`${getRentRangeLabel(cheapestPerUnit)}/mo`]);
  assert.deepEqual(view(listingRentRanges(units)), ["$1,000-$1,200/mo"]);
});

test("729 Westgate: a 4 bed at $900 per person", () => {
  assert.deepEqual(listingRentRanges([unit([lease(900, true)], { bedrooms: 4 })]), [
    { min: 900, max: 900, label: "$900", perPerson: true },
  ]);
});

test("a unit with leases in both bases counts in both ranges", () => {
  const units = [unit([lease(675, true), lease(725, false), lease(850, true)])];
  assert.deepEqual(view(listingRentRanges(units)), ["$725/mo", "$675/person"]);
});

test("mixed across units (The ICON): one range per basis, whole-unit first", () => {
  const units = [
    unit([lease(675, true), lease(1300, true), lease(725, false)]),
    unit([lease(795, true), lease(920, true)]),
    unit([lease(2700, false)]),
    unit([lease(1450, false)]),
  ];
  assert.deepEqual(view(listingRentRanges(units)), ["$725-$2,700/mo", "$675-$795/person"]);
});

test("a rent with no basis recorded counts as whole-unit", () => {
  assert.deepEqual(view(listingRentRanges([unit([lease(900, null)]), unit([lease(1100)])])), ["$900-$1,100/mo"]);
});

test("the dashboard shape gives the same price as the feed shape", () => {
  // The feed sends live leases only; the dashboard also sends withdrawn and
  // draft leases, and draft units.
  const feed = [unit([lease(900, true), lease(2400, false)]), unit([lease(1100, false)])];
  const dashboard = [
    unit([lease(500, true, { unavailable: true }), lease(900, true), lease(600, false, { isDraft: true }), lease(2400, false)]),
    unit([lease(1100, false, { unavailable: false, isDraft: false })]),
    unit([lease(300, false)], { isDraft: true }),
  ];
  assert.deepEqual(listingRentRanges(dashboard), listingRentRanges(feed));
  assert.deepEqual(view(listingRentRanges(feed)), ["$1,100-$2,400/mo", "$900/person"]);
});

test("nothing priced gives no range", () => {
  assert.deepEqual(listingRentRanges([]), []);
  assert.deepEqual(listingRentRanges(undefined), []);
  assert.deepEqual(listingRentRanges([unit([lease(null), lease(0, true)]), unit()]), []);
  assert.deepEqual(rentRanges([lease(null, true)]), []);
});
