// node --test src/lib/listingDraft/notFound.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { isNotFoundPage } from "./notFound.js";

test("a not-found page says so in its title or opening text (release 514 review)", () => {
  // FrontDoor's 4220 Vista, 2026-12-09: Firecrawl's title for the dead page.
  assert.equal(isNotFoundPage({ title: "Page not found", text: "HOME AVAILABILITY RESIDENTS ..." }), true);
  assert.equal(isNotFoundPage({ title: "404 | Acme Properties", text: "" }), true);
  assert.equal(isNotFoundPage({ title: "Acme", text: "Sorry, this page could not be found. Go home." }), true);
});

test("an address with 404 in it, or a short page, is not a not-found page", () => {
  assert.equal(isNotFoundPage({ title: "404 N Euclid Apartments", text: "Two bedrooms at 404 N Euclid, $1,500." }), false);
  assert.equal(isNotFoundPage({ title: "My App", text: "Loading" }), false);
  assert.equal(isNotFoundPage({ title: "", text: "Units from $1,200. Call 314-404-1234." }), false);
});
