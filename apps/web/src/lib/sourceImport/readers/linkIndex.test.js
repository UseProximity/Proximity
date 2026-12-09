// node --test src/lib/sourceImport/readers/linkIndex.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { zillowLinksIn, linksAtAddress, unwrapGoogleRedirect, unitNameFromLinkText, streetOf, isPublishedDoc, bareName } from "./linkIndex.js";

// Roberts Realty's published doc, two lines of it, as Google serves it.
const link = (zillowPath, text) =>
  `<p><a href="https://www.google.com/url?q=https://www.zillow.com/homedetails/${zillowPath}/?view%3Dpublic&amp;sa=D&amp;source=editors&amp;ust=1&amp;usg=x">${text}</a></p>`;
const DOC = [
  link("6651-Kingsbury-Blvd-APT-1E-Saint-Louis-MO-63130/2100305448_zpid", "6651 Kingsbury - 1E - 3 Bed, 1 Bath"),
  link("6651-Kingsbury-Blvd-APT-1W-Saint-Louis-MO-63130/2099891168_zpid", "6651 Kingsbury - 1W - 3 bed, 1 Bath *"),
  link("6605-Kingsbury-Ave-2E-Saint-Louis-MO-63112/458176090_zpid", "6605 Kingsbury - 2 Bed, 1 Bath"),
  link("6633-Kingsbury-Blvd-Saint-Louis-MO-63130/2087032357_zpid", "6633 Kingsbury - 1W - 3 Bed, 1 Bath"),
  link("137-E-Lockwood-Ave-APT-1A-Saint-Louis-MO-63119/455761759_zpid", "137 E Lockwood 1-A - 2 Bed, 1Bath"),
  `<p><a href="https://www.google.com/url?q=https://robertsrealtystl.com/&amp;sa=D">our website</a></p>`,
].join("");

test("a published doc's Google-wrapped links come out as clean Zillow unit pages", () => {
  const links = zillowLinksIn(DOC);
  assert.equal(links.length, 5);
  assert.equal(links[0].url, "https://www.zillow.com/homedetails/6651-Kingsbury-Blvd-APT-1E-Saint-Louis-MO-63130/2100305448_zpid/");
  assert.equal(links[0].text, "6651 Kingsbury - 1E - 3 Bed, 1 Bath");
  assert.equal(unwrapGoogleRedirect("https://www.google.com/url?q=https://x.com/a&amp;sa=D"), "https://x.com/a");
});

test("links are kept to one listing's address: number and street name, whatever the street type or ZIP", () => {
  const links = zillowLinksIn(DOC);
  assert.deepEqual(linksAtAddress(links, "6651 Kingsbury Boulevard, University City, Missouri 63130").map((l) => l.text.slice(0, 19)), ["6651 Kingsbury - 1E", "6651 Kingsbury - 1W"]);
  // Zillow has 6605 as "Kingsbury Ave", 63112.
  assert.equal(linksAtAddress(links, "6605 Kingsbury Boulevard").length, 1);
  assert.equal(linksAtAddress(links, "137 East Lockwood Avenue").length, 1);
  assert.equal(linksAtAddress(links, "6629 Kingsbury Boulevard").length, 0);
  assert.deepEqual(streetOf("727 Leland Ave, University City"), { number: "727", street: "leland" });
});

test("a link's text names the apartment when the Zillow page does not", () => {
  assert.equal(unitNameFromLinkText("6633 Kingsbury - 1W - 3 Bed, 1 Bath", "6633 Kingsbury Boulevard"), "1W");
  assert.equal(unitNameFromLinkText("517 Kingsland 1N - 2 Bed, 1 Bath *", "517 Kingsland Avenue"), "1N");
  assert.equal(unitNameFromLinkText("727 Leland - 1st floor - 3 Bed, 1 Bath *", "727 Leland Ave"), null);
  assert.equal(unitNameFromLinkText("6605 Kingsbury - 2 Bed, 1 Bath", "6605 Kingsbury Boulevard"), null);
});

test("only a published doc counts", () => {
  assert.equal(isPublishedDoc("https://docs.google.com/document/d/e/2PACX-1vT5Bk2AYouCrfKwqYVDrxN1DihOjUWNOF/pub"), true);
  assert.equal(isPublishedDoc("https://docs.google.com/document/d/1abcdefghijklmnopqrstuvwxyz/edit"), false);
});

test("street names match across Saint and St., ranges and unit marks (PR 512 review)", () => {
  assert.deepEqual(streetOf("3910 St. Louis Ave"), { number: "3910", street: "saintlouis" });
  assert.deepEqual(streetOf("3910 Saint Louis Avenue"), { number: "3910", street: "saintlouis" });
  assert.deepEqual(streetOf("4440-4450 Manchester Ave"), { number: "4440", street: "manchester" });
  assert.deepEqual(streetOf("739 Leland Ave #1"), { number: "739", street: "leland" });
  assert.deepEqual(streetOf("3450 Wisconsin Avenue [Apt. #F13], St. Louis"), { number: "3450", street: "wisconsin" });
  assert.equal(streetOf(null), null);
  // A Zillow slug on Saint Louis Ave matches a listing on "St. Louis Ave".
  const links = [{ url: "https://www.zillow.com/homedetails/3910-Saint-Louis-Ave-APT-2-Saint-Louis-MO-63110/1_zpid/", text: "" }];
  assert.equal(linksAtAddress(links, "3910 St. Louis Ave, St. Louis").length, 1);
});

test("a unit's name matches with or without its Apt, Unit or # (PR 512 review)", () => {
  assert.equal(bareName("Apt 1E"), "1e");
  assert.equal(bareName("#2"), "2");
  assert.equal(bareName("Unit 2S"), "2s");
  assert.equal(bareName("1E"), bareName("n:1e".replace(/^n:/, "")));
});
