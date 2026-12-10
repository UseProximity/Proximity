// node --test apps/web/src/lib/sourceSync/givenSiteRules.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { offSiteFileAllowed, onGivenSite } from "./givenSiteRules.js";

const given = ["https://clocktowercompany.com/products/university-square"];
const pdf = "https://cdn.shopify.com/s/files/1/0670/1350/9412/files/UNIVERSITY_SQUARE_-_FLOORPLANS.pdf?v=1793808380";

test("a floor plan PDF on a file host, linked from the given page, is read", () => {
  assert.equal(onGivenSite(pdf, given), false);
  assert.equal(offSiteFileAllowed({ url: pdf, from: given[0], given, name: "University Square" }), true);
  // A trailing slash or www on the linking page is still the given page.
  assert.equal(offSiteFileAllowed({ url: pdf, from: "https://www.clocktowercompany.com/products/university-square/", given, name: "" }), true);
});

test("linked from another page of the site, the file must name the building", () => {
  const company = "https://clocktowercompany.com/collections/buildings";
  assert.equal(offSiteFileAllowed({ url: pdf, from: company, given, name: "University Square" }), true);
  const other = "https://cdn.shopify.com/s/files/1/0670/1350/9412/files/KINGSLAND_COURTYARD_-_FLOORPLANS.pdf";
  assert.equal(offSiteFileAllowed({ url: other, from: company, given, name: "University Square" }), false);
  // The link's words count too.
  const plain = "https://cdn.shopify.com/s/files/1/files/plans.pdf";
  assert.equal(offSiteFileAllowed({ url: plain, from: company, text: "(linked file) University Square floor plans", given, name: "University Square" }), true);
});

test("never a file linked from a page off the given sites, or kept on an unknown host", () => {
  assert.equal(offSiteFileAllowed({ url: pdf, from: "https://elsewhere.com/university-square", given, name: "University Square" }), false);
  assert.equal(offSiteFileAllowed({ url: "https://randomhost.net/UNIVERSITY_SQUARE.pdf", from: given[0], given, name: "University Square" }), false);
  assert.equal(offSiteFileAllowed({ url: pdf, from: null, given, name: "University Square" }), false);
});

test("a published Google Doc given as a source allows that doc alone (Roberts Realty, 2026-12-09)", () => {
  const doc = "https://docs.google.com/document/d/e/2PACX-1vT5Bk2AYouCrfKwqYVDrxN1DihOjUWNOF-y5ALhjKgDkiVAEPhmj9UfzHTQCq8MzOrgrnlECI-UqDIk/pub";
  assert.equal(onGivenSite(doc, [doc]), true);
  assert.equal(onGivenSite("https://docs.google.com/document/d/e/2PACX-somebodyelsesdoc0000000000/pub", [doc]), false);
  assert.equal(onGivenSite("https://www.google.com/url?q=https://www.zillow.com/", [doc]), false);
});

test("a company's list page given as index_url does not vouch for every building's files (release 514 review)", () => {
  const index = "https://www.acmeproperties.com/properties/";
  const own = "https://www.acmeproperties.com/properties/maple-court/";
  const given = [own, index];
  const other = "https://cdn.shopify.com/s/files/1/plans/oak-tower-2br.pdf";
  // Linked from the shared list page and naming another building: out.
  assert.equal(offSiteFileAllowed({ url: other, from: index, text: "Oak Tower 2BR", given, shared: [index], name: "Maple Court" }), false);
  // The same list page linking this building's own plan by name: in.
  assert.equal(offSiteFileAllowed({ url: "https://cdn.shopify.com/s/files/1/plans/maple-court-2br.pdf", from: index, text: "Maple Court 2BR", given, shared: [index], name: "Maple Court" }), true);
  // The building's own page still vouches for its files.
  assert.equal(offSiteFileAllowed({ url: other, from: own, text: "Floor plan", given, shared: [index], name: "Maple Court" }), true);
});
