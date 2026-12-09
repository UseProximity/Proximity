// node --test src/lib/sourceImport/readers/appfolio.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { parseAppfolioListings, appfolioUnitsAt, appfolioUnitName, isAppfolioListings } from "./appfolio.js";

const TODAY = new Date("2026-12-09T12:00:00Z");
const item = ({ address, rent, bedBath, sqft, avail }) => `
<div class="listing-item result js-listing-item">
  <a href="/listings/detail/c1715bb1-b79c-43e9-b19c-588b6a6db46b">x</a>
  <h2 class="listing-item__title js-listing-title"><a>Apartment</a></h2>
  <p class="u-pad-rm js-listing-address">${address}</p>
  <h2 class="sidebar__price rent-banner__text js-listing-blurb-rent">${rent}</h2>
  <span class="rent-banner__text js-listing-blurb-bed-bath">${bedBath}</span>
  <span class="u-space-rm js-listing-square-feet desk-hidden tablet-hidden">Square Feet: ${sqft}</span>
  <dd class="detail-box__value js-listing-available">${avail}</dd>
</div>`;
const PAGE = [
  item({ address: "4440 Manchester Ave. - 214, St. Louis, MO 63110-3875", rent: "$1,275", bedBath: "1 bd / 1 ba", sqft: "572", avail: "2/10/27" }),
  item({ address: "4440 Manchester Ave. - 402, St. Louis, MO 63110-3875", rent: "$1,175", bedBath: "Studio / 1 ba", sqft: "455", avail: "NOW" }),
  item({ address: "4242 Chouteau Ave. - 4242, St. Louis, MO 63110", rent: "$1,900", bedBath: "2 bd / 2 ba", sqft: "1,000", avail: "2/10/27" }),
].join("");

test("an AppFolio vacancy list reads by code, kept to the listing's address", () => {
  const items = parseAppfolioListings(PAGE, { pageUrl: "https://frontdoor.appfolio.com/listings", today: TODAY });
  assert.equal(items.length, 3);
  assert.equal(items[0].detailUrl, "https://frontdoor.appfolio.com/listings/detail/c1715bb1-b79c-43e9-b19c-588b6a6db46b");
  const units = appfolioUnitsAt(items, "4440 Manchester Avenue, St. Louis, Missouri 63110", TODAY);
  assert.deepEqual(units.map((u) => [u.name, u.bedrooms, u.bathrooms, u.area, u.offers[0].rent, u.offers[0].availableFrom]), [
    ["214", 1, 1, 572, 1275, "2027-02-10"],
    ["402", 0, 1, 455, 1175, null],
  ]);
});

test("apartment names from AppFolio addresses and titles", () => {
  assert.equal(appfolioUnitName("3450 Wisconsin Avenue [Apt. #F13], St. Louis, MO 63118"), "F13");
  assert.equal(appfolioUnitName("3450 Wisconsin Avenue [#G2], St. Louis, MO 63118"), "G2");
  assert.equal(appfolioUnitName("4440 Manchester Ave. - 214, St. Louis, MO"), "214");
  assert.equal(appfolioUnitName("12 Main St, St. Louis", "Apartment #3B"), "3B");
});

test("only an account's listings page is an AppFolio list", () => {
  assert.equal(isAppfolioListings("https://frontdoor.appfolio.com/listings"), true);
  assert.equal(isAppfolioListings("https://shepardschool.appfolio.com/listings/"), true);
  assert.equal(isAppfolioListings("https://frontdoor.appfolio.com/listings/detail/abc"), false);
});
