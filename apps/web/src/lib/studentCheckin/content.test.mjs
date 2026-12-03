import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildCheckinEmail,
  firstName,
  hasGraduated,
  joinNames,
  listingName,
  seasonFor,
  selectRecipients,
  shortName,
} from "./content.js";

const DEC3 = new Date("2026-12-03T18:00:00Z");
const BASE = "https://useproximity.org";

describe("listing names", () => {
  it("keeps real building names and falls back to the street for headlines", () => {
    assert.equal(listingName({ title: "University Square", address: "605 Leland Ave, University City, MO" }), "University Square");
    assert.equal(listingName({ title: "MOSAIC - 732 Westgate Avenue - Now Leasing 27/28", address: "732 Westgate Avenue, St. Louis" }), "732 Westgate Avenue");
    assert.equal(listingName({ title: "Apartment Close to Campus", address: "7208 Forsyth Blvd. Close to Campus, St. Louis" }), "7208 Forsyth Boulevard");
    assert.equal(listingName({ title: "6115 Pershing Avenue, First Floor", address: "6115 Pershing Avenue, St. Louis" }), "6115 Pershing Avenue");
    assert.equal(listingName({ title: null, address: "7350 Lindell Blvd, St. Louis, MO" }), "7350 Lindell Boulevard");
  });

  it("drops the street type in the subject", () => {
    assert.equal(shortName("7350 Lindell Boulevard"), "7350 Lindell");
    assert.equal(shortName("The Delmonte"), "The Delmonte");
  });

  it("joins names in plain English", () => {
    assert.equal(joinNames(["a"]), "a");
    assert.equal(joinNames(["a", "b"]), "a and b");
    assert.equal(joinNames(["a", "b", "c"]), "a, b and c");
  });
});

describe("the email", () => {
  it("version A for someone who never messaged a landlord", () => {
    const e = buildCheckinEmail({ name: "casper boll", inquired_listings: [] }, { baseUrl: BASE, now: DEC3 });
    assert.equal(e.version, "A");
    assert.equal(e.subject, "before you leave for break");
    assert.match(e.html, /Hey Casper,/);
    assert.match(e.html, /Hope finals prep is going well! Just checking in on your housing search\./);
    assert.match(e.html, /href="https:\/\/useproximity\.org\/go\/student-checkin-a">matchmaking<\/a>, backed by real WashU student reviews/);
    assert.match(e.html, /The Proximity Team/);
  });

  it("version B names the one place in the subject", () => {
    const e = buildCheckinEmail(
      { name: "Ella Marvin", inquired_listings: [{ title: null, address: "7350 Lindell Blvd, St. Louis, MO" }] },
      { baseUrl: BASE, now: DEC3 }
    );
    assert.equal(e.version, "B");
    assert.equal(e.subject, "still thinking about 7350 Lindell?");
    assert.match(e.text, /I noticed you reached out about 7350 Lindell Boulevard a few weeks ago\./);
    assert.match(e.text, /\/go\/student-checkin-b/);
  });

  it("version B with several places lists them all and uses the season subject", () => {
    const e = buildCheckinEmail(
      { name: "Sydney", inquired_listings: [{ title: null, address: "7024 Forsyth Boulevard, X" }, { title: "University Square", address: "605 Leland" }] },
      { baseUrl: BASE, now: DEC3 }
    );
    assert.equal(e.subject, "before you leave for break");
    assert.match(e.text, /about 7024 Forsyth Boulevard and University Square a few/);
  });

  it("escapes names", () => {
    const e = buildCheckinEmail({ name: "<b>x", inquired_listings: [{ title: "A<script>", address: "1 A St" }] }, { baseUrl: BASE, now: DEC3 });
    assert.doesNotMatch(e.html, /<script>|<b>x/);
  });

  it("follows the calendar", () => {
    assert.equal(seasonFor(new Date("2026-12-26T18:00:00Z")).subject, "quick question about next year");
    assert.equal(seasonFor(new Date("2027-02-10T18:00:00Z")).opener, "Hope the semester is off to a good start!");
    assert.equal(seasonFor(new Date("2027-04-28T18:00:00Z")).subject, "before you leave for summer");
  });
});

describe("who gets it", () => {
  const base = { alreadySent: new Set(), unsubscribed: new Set(), emailedRecently: new Set(), now: DEC3 };
  const c = (over) => ({ user_id: over.email, name: "A B", email: "a@wustl.edu", last_activity: "2026-11-10T00:00:00Z", inquired_listings: [], ...over });

  it("never twice: by address or by account", () => {
    const { picked, skipped } = selectRecipients(
      [c({ email: "a@wustl.edu" }), c({ email: "b@wustl.edu", user_id: "u2" })],
      { ...base, alreadySent: new Set(["a@wustl.edu", "u2"]) }
    );
    assert.equal(picked.length, 0);
    assert.equal(skipped.already_sent, 2);
  });

  it("skips unsubscribed, bounced, recently emailed, graduated, team and broken addresses", () => {
    const { picked, skipped } = selectRecipients(
      [
        c({ email: "unsub@wustl.edu" }),
        c({ email: "bounced@wustl.edu" }),
        c({ email: "recent@wustl.edu" }),
        c({ email: "grad@wustl.edu", graduation_year: 2026, graduation_month: 5 }),
        c({ email: "me@useproximity.org" }),
        c({ email: "not-an-address" }),
        c({ email: "off@wustl.edu", email_notifications: false }),
        c({ email: "ok@wustl.edu", graduation_year: 2028 }),
      ],
      { ...base, unsubscribed: new Set(["unsub@wustl.edu"]), suppressed: new Set(["bounced@wustl.edu"]), emailedRecently: new Set(["recent@wustl.edu"]) }
    );
    assert.deepEqual(picked.map((p) => p.email), ["ok@wustl.edu"]);
    assert.deepEqual(skipped, { unsubscribed: 1, bounced_or_complained: 1, emailed_recently: 1, graduated: 1, team: 1, bad_address: 1, notifications_off: 1 });
  });

  it("caps a run and picks the most recently active first", () => {
    const rows = [c({ email: "old@x.edu", last_activity: "2026-10-10T00:00:00Z" }), c({ email: "new@x.edu", last_activity: "2026-11-15T00:00:00Z" })];
    const { picked, skipped } = selectRecipients(rows, { ...base, cap: 1 });
    assert.deepEqual(picked.map((p) => p.email), ["new@x.edu"]);
    assert.equal(skipped.over_daily_cap, 1);
  });

  it("handles graduation dates", () => {
    assert.equal(hasGraduated({ graduation_year: 2026 }, DEC3), true);
    assert.equal(hasGraduated({ graduation_year: 2027, graduation_month: 5 }, DEC3), false);
    assert.equal(hasGraduated({ graduation_year: null }, DEC3), false);
    assert.equal(firstName(""), "there");
  });
});
