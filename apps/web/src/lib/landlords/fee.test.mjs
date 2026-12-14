import { test } from "node:test";
import assert from "node:assert/strict";
// Relative import: node does not know the "@/" alias.
import { marketingFee, tierFor } from "./fee.js";

test("12 month lease is 25% with a $300 minimum", () => {
  assert.equal(marketingFee(1400, 12), 350);
  assert.equal(marketingFee(1000, 12), 300);
  assert.equal(marketingFee(2000, 10), 500);
});

test("5 to under 10 months is 20% with a $240 minimum", () => {
  assert.equal(marketingFee(1500, 9), 300);
  assert.equal(marketingFee(1000, 5), 240);
});

test("under 5 months is 15% with a $180 minimum", () => {
  assert.equal(marketingFee(2000, 4), 300);
  assert.equal(marketingFee(800, 3), 180);
});

test("tier edges", () => {
  assert.equal(tierFor(10).rate, 0.25);
  assert.equal(tierFor(9.9).rate, 0.2);
  assert.equal(tierFor(4.9).rate, 0.15);
  assert.equal(tierFor(undefined).rate, 0.15);
});
