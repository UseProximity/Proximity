import { test } from "node:test";
import assert from "node:assert/strict";
// Relative import: node does not know the "@/" alias.
import { parseLandlordLead, normalizePhone, normalizeUrl } from "./landlordLeads.js";

const base = { name: "Pat Owner", contact: "pat@example.com", propertyAddress: "6600 Kingsbury Blvd" };

test("accepts an email lead", () => {
  const { lead, error } = parseLandlordLead(base);
  assert.equal(error, undefined);
  assert.equal(lead.email, "pat@example.com");
  assert.equal(lead.phone, null);
});

test("accepts a phone lead in any format", () => {
  const { lead } = parseLandlordLead({ ...base, contact: "(314) 555-0199" });
  assert.equal(lead.phone, "+13145550199");
  assert.equal(lead.email, null);
});

test("rejects missing name, contact or address", () => {
  assert.ok(parseLandlordLead({ ...base, name: "" }).error);
  assert.ok(parseLandlordLead({ ...base, contact: "" }).error);
  assert.ok(parseLandlordLead({ ...base, propertyAddress: "x" }).error);
  assert.ok(parseLandlordLead({ ...base, contact: "12345" }).error);
  assert.ok(parseLandlordLead({ ...base, contact: "bad@" }).error);
});

test("only known units and roles are kept", () => {
  const { lead } = parseLandlordLead({ ...base, units: "25+", role: "manager" });
  assert.equal(lead.units, "25+");
  assert.equal(lead.role, "manager");
  const other = parseLandlordLead({ ...base, units: "999", role: "admin" }).lead;
  assert.equal(other.units, null);
  assert.equal(other.role, null);
});

test("urls get a scheme and junk is refused", () => {
  assert.equal(normalizeUrl("zillow.com/homedetails/1"), "https://zillow.com/homedetails/1");
  assert.equal(normalizeUrl("javascript:alert(1)"), null);
  assert.ok(parseLandlordLead({ ...base, listingUrl: "not a url" }).error);
});

test("page path must be same-site", () => {
  assert.equal(parseLandlordLead({ ...base, pagePath: "/landlords" }).lead.page_path, "/landlords");
  assert.equal(parseLandlordLead({ ...base, pagePath: "//evil.com" }).lead.page_path, null);
  assert.equal(parseLandlordLead({ ...base, pagePath: "https://evil.com" }).lead.page_path, null);
});

test("normalizePhone handles a leading 1", () => {
  assert.equal(normalizePhone("1-914-584-1003"), "+19145841003");
  assert.equal(normalizePhone("555"), null);
});
