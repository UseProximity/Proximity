/*
 * Run with: npm test (from apps/web).
 *
 * The examples are the real landlords the format was agreed on with (Wyatt,
 * 2026-12-02), as they stood in the dev database.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  landlordSummary,
  answeringAboutLandlord,
  aboutLandlord,
  landlordSwitchLine,
  landlordInquiry,
  leaseTermsPhrase,
  displayName,
  greetingName,
} from "./leaseSummary.js";

const TODAY = "2026-12-02";
const o = (beds, lease) => ({ beds, lease });

// University Square: Chloe's sublease, and Isabella's two 12 month leases.
const chloe = [o(2, { sublease: true, rent: 1000, rentIsPerPerson: true, leaseTermMonths: [6, 4], availableFrom: "2026-12-19" })];
const isabella = [o(2, { rent: null, lease_term_months: [12] }), o(3, { rent: null, lease_term_months: [12] })];
// 299 DeBaliviere: Expo, studio to 2 bed, 6/10/12 months, started Oct 30.
const expo = [
  o(0, { rent: 1350, leaseTermMonths: [6, 12], availableFrom: "2026-10-30" }),
  o(1, { rent: 1800, leaseTermMonths: [10, 12], availableFrom: "2026-10-30" }),
  o(2, { rent: 2950, leaseTermMonths: [12], availableFrom: "2026-10-30" }),
];
// Lofts at Forest Park: Medve, every length from 6 to 15.
const medve = [
  o(1, { rent: 1437, leaseTermMonths: [6, 7, 8, 9, 10], availableFrom: "2026-11-06" }),
  o(2, { rent: 2200, leaseTermMonths: [11, 12, 13], availableFrom: "2027-01-31" }),
  o(3, { rent: 3381, leaseTermMonths: [14, 15], availableFrom: null }),
];

test("the subtitle beside Contact", () => {
  assert.equal(landlordSummary(chloe, TODAY), "Sublease · 2 bed · 4, 6 months · $1,000/month per person · from Dec 19");
  assert.equal(landlordSummary(isabella, TODAY), "2 leases · 2, 3 bed · 12 months");
  assert.equal(landlordSummary(expo, TODAY), "3 leases · studio, 1, 2 bed · 6, 10, 12 months · $1,350 to $2,950/month · available now");
  assert.equal(landlordSummary(medve, TODAY), "3 leases · 1, 2, 3 bed · 6 to 15 months · $1,437 to $3,381/month · available now");
  assert.equal(landlordSummary([], TODAY), null);
  assert.equal(landlordSummary([o(null, {})], TODAY), null);
});

test("lengths: gaps listed, runs of three or more joined", () => {
  const len = (months) => landlordSummary([o(null, { leaseTermMonths: months })], TODAY);
  assert.equal(len([6, 12]), "6, 12 months");
  assert.equal(len([4, 6, 10, 11, 12]), "4, 6, 10 to 12 months");
  assert.equal(len([10, 11]), "10, 11 months");
  assert.equal(len([1]), "1 month");
});

test("beds, kind, price and move-in edge cases", () => {
  assert.equal(landlordSummary([o(0, { leaseTermMonths: [12] })], TODAY), "Studio · 12 months");
  const mixed = [o(2, { sublease: true, rent: 900, rentIsPerPerson: true }), o(2, { rent: 2400 })];
  // A per-person rent never shares a range with a whole-unit one.
  assert.equal(landlordSummary(mixed, TODAY), "2 leases · includes a sublease · 2 bed · $2,400/month, $900/month per person");
  // The ICON as the database rows have it: per-person rooms beside whole-unit studios.
  const icon = [
    o(4, { rent: 675, rent_is_per_person: true }),
    o(4, { rent: 725, rent_is_per_person: false }),
    o(2, { rent: 920, rent_is_per_person: true }),
    o(0, { rent: 2700, rent_is_per_person: false }),
    o(0, { rent: 1450, rent_is_per_person: null }),
  ];
  assert.equal(landlordSummary(icon, TODAY), "5 leases · studio, 2, 4 bed · $725 to $2,700/month, $675 to $920/month per person");
  const somePriced = [o(1, { rent: 1500 }), o(1, { rent: null })];
  assert.equal(landlordSummary(somePriced, TODAY), "2 leases · 1 bed · $1,500/month");
  const nextYear = [o(1, { availableFrom: "2027-08-01" }), o(1, { availableFrom: "2027-09-01" })];
  assert.equal(landlordSummary(nextYear, TODAY), "2 leases · 1 bed · from Aug 1, 2027");
});

test("Proxy's subtitle names whose leases", () => {
  assert.equal(answeringAboutLandlord("Chloe Yang", chloe, TODAY), "Now answering about Chloe's sublease · 2 bed · 4, 6 months · $1,000/month per person · from Dec 19");
  assert.equal(answeringAboutLandlord("Isabella Rossato", isabella, TODAY), "Now answering about Isabella's 2 leases · 2, 3 bed · 12 months");
  assert.equal(answeringAboutLandlord("Expo at Forest Park", expo, TODAY), "Now answering about Expo at Forest Park's 3 leases · studio, 1, 2 bed · 6, 10, 12 months · $1,350 to $2,950/month · available now");
  assert.equal(answeringAboutLandlord(null, isabella, TODAY), "Now answering about 2 leases · 2, 3 bed · 12 months");
  assert.equal(answeringAboutLandlord("The Medve Group", [], TODAY), null);
  assert.equal(aboutLandlord("Isabella Rossato", isabella, TODAY), "About Isabella's 2 leases · 2, 3 bed · 12 months");
});

test("today is St. Louis's date, not UTC's", () => {
  // 8pm in St. Louis on Dec 18 is already Dec 19 in UTC.
  const RealDate = Date;
  const at = new RealDate("2026-12-19T02:00:00Z").getTime();
  globalThis.Date = class extends RealDate {
    constructor(...a) { super(...(a.length ? a : [at])); }
    static now() { return at; }
  };
  try {
    const tomorrow = [o(2, { availableFrom: "2026-12-19" })];
    assert.equal(landlordSummary(tomorrow), "2 bed · from Dec 19");
  } finally {
    globalThis.Date = RealDate;
  }
});

test("the line a landlord switch leaves in the chat", () => {
  assert.equal(landlordSwitchLine("Chloe Yang", [{ sublease: true }]), "Now answering about Chloe's sublease");
  assert.equal(landlordSwitchLine("Lisa McKeever", [{}, {}]), "Now answering about Lisa's leases");
  assert.equal(landlordSwitchLine("The Medve Group", [{}]), "Now answering about The Medve Group's lease");
  assert.equal(landlordSwitchLine(null, [{}]), "Now answering about another landlord's lease");
});

test("names", () => {
  assert.equal(displayName("Isabella Rossato"), "Isabella");
  assert.equal(displayName("Sarah Moran Moran"), "Sarah");
  assert.equal(displayName("The Medve Group"), "The Medve Group");
  assert.equal(displayName("Expo at Forest Park"), "Expo at Forest Park");
  assert.equal(displayName("leasing@clocktowercompany.com"), null);
  assert.equal(greetingName("Chloe Yang"), "Chloe");
  assert.equal(greetingName("Expo"), "Expo");
  assert.equal(greetingName("The Medve Group"), null);
});

test("the message starts by naming what they offer", () => {
  assert.equal(landlordInquiry("Chloe Yang", chloe, TODAY), "Hi Chloe, I'm interested in your 4 or 6 month sublease starting Dec 19.");
  assert.equal(landlordInquiry("Isabella Rossato", isabella, TODAY), "Hi Isabella, I'm interested in your 12 month leases.");
  assert.equal(landlordInquiry("Expo", expo, TODAY), "Hi Expo, I'm interested in your 6, 10 or 12 month leases.");
  assert.equal(landlordInquiry("The Medve Group", medve, TODAY), "Hi, I'm interested in your 6 to 15 month leases.");
  assert.equal(landlordInquiry("Isabella", [o(2, {})], TODAY), "Hi Isabella, I'm interested in this listing.");
  assert.equal(landlordInquiry(null, [], TODAY), "Hi, I'm interested in this listing.");
});

test("one lease in words", () => {
  assert.equal(leaseTermsPhrase({ sublease: true, leaseTermMonths: [4, 6], availableFrom: "2026-12-19" }, TODAY), "4 or 6 month sublease starting Dec 19");
  assert.equal(leaseTermsPhrase({ lease_term_months: [12] }, TODAY), "12 month lease");
  assert.equal(leaseTermsPhrase({ leaseTermMonths: [1] }, TODAY), "1 month lease");
  assert.equal(leaseTermsPhrase({ sublease: true }, TODAY), "sublease");
  assert.equal(leaseTermsPhrase({}, TODAY), null);
});
