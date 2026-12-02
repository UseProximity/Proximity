/*
 * Run with: npm test (from apps/web).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { leaseSummary, leaseTermsPhrase, defaultListingInquiry, answeringAbout } from "./leaseSummary.js";

const TODAY = "2026-12-02";
const sublease = { sublease: true, rent: 1000, rentIsPerPerson: true, leaseTermMonths: [6, 4], availableFrom: "2026-12-19" };
const company = { sublease: false, rent: null, lease_term_months: [12], available_from: null };

test("the lease in words", () => {
  assert.equal(leaseTermsPhrase(sublease, TODAY), "4 or 6 month sublease starting Dec 19");
  assert.equal(leaseTermsPhrase(company, TODAY), "12 month lease");
  assert.equal(leaseTermsPhrase({ leaseTermMonths: [3, 6, 12] }, TODAY), "3, 6 or 12 month lease");
  assert.equal(leaseTermsPhrase({ leaseTermMonths: [1, 3, 6, 12, 18] }, TODAY), "1 to 18 month lease");
  assert.equal(leaseTermsPhrase({ sublease: true }, TODAY), "sublease");
  assert.equal(leaseTermsPhrase({ availableFrom: "2027-08-01" }, TODAY), "lease starting Aug 1, 2027");
  assert.equal(leaseTermsPhrase({ availableFrom: "2026-01-01" }, TODAY), null);
  assert.equal(leaseTermsPhrase({}, TODAY), null);
  assert.equal(leaseTermsPhrase(null, TODAY), null);
});

test("one line for the About box and the chat header", () => {
  assert.equal(leaseSummary(sublease, TODAY), "Sublease · 4 or 6 months · $1,000/month per person · from Dec 19");
  assert.equal(leaseSummary(company, TODAY), "Standard lease · 12 months");
  assert.equal(leaseSummary({ leaseTermMonths: [1] }, TODAY), "Standard lease · 1 month");
  assert.equal(leaseSummary({ rent: 1500, availableFrom: "2026-06-01" }, TODAY), "Standard lease · $1,500/month · available now");
  assert.equal(leaseSummary({ sublease: true }, TODAY), "Sublease");
  assert.equal(leaseSummary({}, TODAY), null);
});

test("the message starts by naming the lease", () => {
  assert.equal(defaultListingInquiry("Chloe Yang", sublease, TODAY), "Hi Chloe, I'm interested in the 4 or 6 month sublease starting Dec 19.");
  assert.equal(defaultListingInquiry("Isabella", company, TODAY), "Hi Isabella, I'm interested in the 12 month lease.");
  assert.equal(defaultListingInquiry("Isabella", {}, TODAY), "Hi Isabella, I'm interested in this listing.");
  assert.equal(defaultListingInquiry(null, null, TODAY), "Hi, I'm interested in this listing.");
});

test("what Proxy is answering about", () => {
  assert.equal(answeringAbout(sublease, TODAY), "Now answering about the sublease · 4 or 6 months · $1,000/month per person · from Dec 19");
  assert.equal(answeringAbout(company, TODAY), "Now answering about the standard lease · 12 months");
  assert.equal(answeringAbout({}, TODAY), null);
});
