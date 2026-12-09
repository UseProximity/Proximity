// node --test src/lib/sourceImport/readers/zillow.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { parseZillowListing, zillowUnitName, leaseFactsFromText, utilitiesFromText, isZillowUnitPage, zillowDate } from "./zillow.js";

const TODAY = new Date("2026-12-09T12:00:00Z");

/* A Zillow page reduced to its data script, the way the reader sees it. */
function page(property, { stringCache = false, query = "ForRentShopperPlatformFullRenderQuery" } = {}) {
  const cache = { [`${query}{"zpid":${property.zpid}}`]: { property } };
  const data = { props: { pageProps: { componentProps: { gdpClientCache: stringCache ? JSON.stringify(cache) : cache } } } };
  return `<html><head></head><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script></body></html>`;
}

// 6651 Kingsbury 1E as Zillow showed it on 2026-12-09.
const KINGSBURY_1E = {
  zpid: 2100305448,
  homeStatus: "FOR_RENT",
  price: 2700,
  bedrooms: 3,
  bathrooms: 1,
  livingArea: 1400,
  streetAddress: "6651 Kingsbury Blvd APT 1E",
  brokerageName: "Roberts Realty",
  hdpUrl: "/homedetails/6651-Kingsbury-Blvd-APT-1E-Saint-Louis-MO-63130/2100305448_zpid/",
  description: "Available January 1st,2027 or June 1, 2027\n\nUpdated 3 Bedroom Unit Near Campus!\n\nYear lease.\nNon Smoking.\nbuilding pay for water/sewer/trash.\ntenants pay for gas/electricity/cable/internet.",
  resoFacts: { availabilityDate: 1798761600000, leaseTerm: "1 Year", allowedPets: ["No Pets"] },
};

test("a unit on offer reads its rent, layout, move-in date and lease length by code", () => {
  const r = parseZillowListing(page(KINGSBURY_1E), { today: TODAY });
  assert.equal(r.status, "for_rent");
  assert.equal(r.unit.name, "1E");
  assert.equal(r.unit.bedrooms, 3);
  assert.equal(r.unit.bathrooms, 1);
  assert.equal(r.unit.area, 1400);
  assert.equal(r.unit.available, true);
  assert.deepEqual(r.unit.offers, [{ rent: 2700, rentIsPerPerson: false, rentIsExact: true, leaseTermMonths: [12], availableFrom: "2027-01-01", dateStated: true, apartments: [] }]);
  assert.deepEqual(r.property.utilities, ["water", "sewer", "trash"]);
  assert.equal(r.property.petsAllowed, false);
  assert.equal(r.property.broker, "Roberts Realty");
});

test("the page data may come as a JSON string", () => {
  assert.equal(parseZillowListing(page(KINGSBURY_1E, { stringCache: true }), { today: TODAY }).status, "for_rent");
});

test("a let apartment (homeStatus OTHER, price 0) is off the market, with no offers", () => {
  const let_ = { ...KINGSBURY_1E, zpid: 2095025252, homeStatus: "OTHER", price: 0, streetAddress: "6623 Kingsbury Blvd APT 1E", description: "2 Bed, 1 Bath Unit Available now!" };
  const r = parseZillowListing(page(let_, { query: "NotForSalePriorityQuery" }), { today: TODAY });
  assert.equal(r.status, "off_market");
  assert.equal(r.unit.available, false);
  assert.deepEqual(r.unit.offers, []);
  assert.equal(r.unit.name, "1E");
});

test("a bot check is blocked, not a let unit; an unknown page is unreadable", () => {
  assert.equal(parseZillowListing('<html><div id="px-captcha"></div>Press &amp; Hold</html>').status, "blocked");
  assert.equal(parseZillowListing("").status, "blocked");
  assert.equal(parseZillowListing("<html><body>Some other page</body></html>").status, "unreadable");
});

test("a move-in date already past reads as available now", () => {
  const r = parseZillowListing(page({ ...KINGSBURY_1E, description: "Year lease.", resoFacts: { availabilityDate: Date.parse("2026-11-01"), leaseTerm: "1 Year" } }), { today: TODAY });
  assert.equal(r.unit.offers[0].availableFrom, null);
});

test("the apartment's name comes from the address, else the URL; none when the address names none", () => {
  assert.equal(zillowUnitName("6651 Kingsbury Blvd APT 1E"), "1E");
  assert.equal(zillowUnitName("727 Leland Ave # 2"), "2");
  assert.equal(zillowUnitName("735 Interdrive UNIT 2S"), "2S");
  assert.equal(zillowUnitName("710 Westgate Ave", "https://www.zillow.com/homedetails/710-Westgate-Ave-3-Saint-Louis-MO-63130/2118150422_zpid/"), "3");
  assert.equal(zillowUnitName("6605 Kingsbury Ave", "https://www.zillow.com/homedetails/6605-Kingsbury-Ave-2E-Saint-Louis-MO-63112/458176090_zpid/"), "2E");
  assert.equal(zillowUnitName("6633 Kingsbury Blvd", "https://www.zillow.com/homedetails/6633-Kingsbury-Blvd-Saint-Louis-MO-63130/2087032357_zpid/"), null);
});

test("lease lengths and move-in dates from a landlord's own words (Andy Roberts' listings)", () => {
  const read = (text, opts) => leaseFactsFromText(text, TODAY, opts);
  // 517 Kingsland
  assert.deepEqual(read("Leases available from June 1, 2027 - May 31, 2028\nYear lease starting June 1, 2027\nShorter lease from January - May 31, 2027 available too.").terms, [5, 12]);
  // 6829 Kingsbury
  assert.deepEqual(read("Lease from June 1, 2027 through May 31, 2028\nShorter lease from Jan 1, 2027 through May 31, 2027 available too.").terms, [5, 12]);
  // 6605 Kingsbury: a window of move-in dates is not a lease; the August lease is 10 months
  assert.deepEqual(read("Leases available from May - August 2027\nLease from August 1, 2027 through May 31, 2028").terms, [10]);
  // 6633 Kingsbury
  assert.deepEqual(read("Year lease June 1, 2027 to May 31, 2028. A 10-month lease option too.").terms, [10, 12]);
  // 727 Leland 1
  assert.deepEqual(read("Lease for a year starting June 1, 2027\nLease January through May 31, 2027 available too.").terms, [5, 12]);
  // 6655 Kingsbury: "now" is the first move-in the page states
  assert.deepEqual(read("Year Lease.\nLease from now through May, 2027 available too.", { firstMoveIn: "2027-01-01" }).terms, [5, 12]);
  // Move-in dates are taken from sentences about availability only.
  assert.deepEqual(read("Available January 1st,2027 or June 1, 2027\nBuilt in 1920, renovated March 3, 2019").dates, ["2027-01-01", "2027-06-01"]);
});

test("utilities are the building's share only", () => {
  assert.deepEqual(utilitiesFromText("Building pays water, sewer & trash - you just pay gas + electric"), ["water", "sewer", "trash"]);
  assert.deepEqual(utilitiesFromText("Building pays for water/sewer/trash and hot water.\nTenants pay for gas and electric."), ["water", "sewer", "trash"]);
  assert.deepEqual(utilitiesFromText("Tenants pay all utilities."), []);
});

test("isZillowUnitPage knows a homedetails page", () => {
  assert.equal(isZillowUnitPage("https://www.zillow.com/homedetails/739-Leland-Ave-1-Saint-Louis-MO-63130/2100305364_zpid/"), true);
  assert.equal(isZillowUnitPage("https://www.zillow.com/b/6623-kingsbury-blvd-saint-louis-mo-5fvnpw"), false);
});

test("a missing or unknown homeStatus is unreadable, never off the market (PR 512 review)", () => {
  const { homeStatus: _s, ...noStatus } = KINGSBURY_1E;
  assert.equal(parseZillowListing(page(noStatus), { today: TODAY }).status, "unreadable");
  assert.equal(parseZillowListing(page({ ...KINGSBURY_1E, homeStatus: "COMING_SOON" }), { today: TODAY }).status, "unreadable");
});

test("a past date in the text never makes a later unit available now; Zillow's date wins (PR 512 review)", () => {
  const r = parseZillowListing(page({ ...KINGSBURY_1E, description: "Renovated starting May 1, 2024. Year lease.", resoFacts: { availabilityDate: Date.parse("2027-06-01"), leaseTerm: "1 Year" } }), { today: TODAY });
  assert.equal(r.unit.offers[0].availableFrom, "2027-06-01");
  // No Zillow date: a future date from the text fills it, and Jev checks it.
  const t = parseZillowListing(page({ ...KINGSBURY_1E, description: "Available June 1, 2027. Renovated starting May 1, 2024.", resoFacts: { leaseTerm: "1 Year" } }), { today: TODAY });
  assert.equal(t.unit.offers[0].availableFrom, "2027-06-01");
  assert.equal(t.unit.textFacts, true);
});

test("availabilityDate as milliseconds or a date string; nonsense is no date (PR 512 review)", () => {
  assert.equal(zillowDate(1798761600000), "2027-01-01");
  assert.equal(zillowDate("2027-06-01"), "2027-06-01");
  assert.equal(zillowDate("soon"), null);
  assert.equal(parseZillowListing(page({ ...KINGSBURY_1E, resoFacts: { availabilityDate: "2027-06-01", leaseTerm: "1 Year" } }), { today: TODAY }).unit.offers[0].availableFrom, "2027-06-01");
});
