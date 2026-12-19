/*
 * What a landlord offers here, in words (Wyatt, 2026-12-02). Contact is one
 * button per landlord, so a message is about everything that landlord has on
 * the listing, not one lease of theirs. A building can carry leases from
 * several owners, and a student who wrote "I'd love to learn more about this
 * unit" left a sublet owner and the building's company each guessing.
 *
 * The same words are read by the subtitle beside Contact, the message the
 * contact box starts with, Proxy's "Now answering about ...", the landlord's
 * email and the conversation header.
 *
 * The rules (Wyatt, 2026-12-02):
 *   count     "N leases" when there are two or more; one lease has none
 *   kind      "sublease" when every lease is one, "includes a sublease" when
 *             some are; a standard lease is never labelled
 *   beds      each size listed: "studio, 1, 2 bed"
 *   lengths   gaps listed, runs of 3 or more joined: "4, 6, 10 to 12 months"
 *   price     the priced leases' range, "$1,350 to $2,950/month", with "per
 *             person" on per-person rents. A landlord with both kinds gets
 *             one range each, whole-unit first: "$1,450/month, $725 to
 *             $850/month per person". Nothing when none is priced
 *   move-in   the earliest: "available now" once any has started, else
 *             "from Dec 19"; leases with no date are left out
 * Parts are joined with " · " and a part with nothing to say is left out.
 *
 * An offering is { lease, beds }: the lease as the listing panel has it
 * (camelCase) or as the database row (snake_case), and its unit's bedrooms.
 *
 * Pure on purpose: leaseSummary.test.js covers it.
 */
// Relative, not "@/": the node test runner loads this file directly.
import { dayText, stLouisDay } from "../../utils/calendarDate.js";

// Today in St. Louis, so "available now" turns over at local midnight and the
// server and the browser agree (PR #493 review).
const todayText = () => stLouisDay();
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const money = (n) => `$${Math.round(n).toLocaleString("en-US")}`;

function termsOf(lease) {
  const raw = lease?.leaseTermMonths ?? lease?.lease_term_months ?? [];
  return (Array.isArray(raw) ? raw : []).map(Number).filter((m) => Number.isInteger(m) && m > 0);
}
const startOf = (lease) => {
  const from = String(lease?.availableFrom ?? lease?.available_from ?? "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : null;
};
const perPersonOf = (lease) => !!(lease?.rentIsPerPerson ?? lease?.rent_is_per_person);
const uniqueSorted = (list) => [...new Set(list)].sort((a, b) => a - b);

// Runs of 3 or more consecutive numbers joined: [4, 6, 10, 11, 12] -> ["4", "6", "10 to 12"].
function collapseRuns(numbers) {
  const out = [];
  for (let i = 0; i < numbers.length; ) {
    let j = i;
    while (j + 1 < numbers.length && numbers[j + 1] === numbers[j] + 1) j++;
    if (j - i >= 2) out.push(`${numbers[i]} to ${numbers[j]}`);
    else for (let k = i; k <= j; k++) out.push(String(numbers[k]));
    i = j + 1;
  }
  return out;
}

// ["4", "6"] -> "4, 6" (a list) or "4 or 6" (in a sentence).
const joinList = (items, last = ", ") =>
  items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")}${last}${items[items.length - 1]}`;

// "4, 6 months", "6 to 15 months", "1 month", or null.
function lengthsText(months, last = ", ") {
  const list = uniqueSorted(months);
  if (!list.length) return null;
  return `${joinList(collapseRuns(list), last)} month${list.length === 1 && list[0] === 1 ? "" : "s"}`;
}

// "studio", "2 bed", "studio, 1, 2 bed", or null.
function bedsText(beds) {
  const list = uniqueSorted(beds.filter((b) => Number.isInteger(b) && b >= 0));
  if (!list.length) return null;
  const sizes = list.filter((b) => b > 0);
  return [list[0] === 0 ? "studio" : null, sizes.length ? `${sizes.join(", ")} bed` : null].filter(Boolean).join(", ");
}

// One range per rent basis, so a per-person rent never shares a range with a
// whole-unit one. A rent whose basis was never recorded reads as whole-unit.
function priceText(leases) {
  const ranges = [false, true].flatMap((perPerson) => {
    const rents = leases.filter((l) => Number(l?.rent) > 0 && perPersonOf(l) === perPerson).map((l) => Number(l.rent));
    if (!rents.length) return [];
    const [lo, hi] = [Math.min(...rents), Math.max(...rents)];
    return [`${lo === hi ? money(lo) : `${money(lo)} to ${money(hi)}`}/month${perPerson ? " per person" : ""}`];
  });
  return ranges.length ? ranges.join(", ") : null;
}

// The earliest start: "available now", "from Dec 19" (with the year when it is
// not this one), or null when no lease gave a date.
function moveInText(leases, today) {
  const starts = leases.map(startOf).filter(Boolean).sort();
  if (!starts.length) return null;
  if (starts[0] <= today) return "available now";
  return `from ${dayText(starts[0], { year: starts[0].slice(0, 4) !== today.slice(0, 4) })}`;
}

function kindOf(leases) {
  const subs = leases.filter((l) => l?.sublease).length;
  if (!subs) return null;
  return subs === leases.length ? "sublease" : "includes a sublease";
}

const offeringsOf = (offerings) => (offerings ?? []).filter((o) => o?.lease);

// The parts after the count and kind, shared by every form below.
function detailParts(offerings, today) {
  const leases = offerings.map((o) => o.lease);
  return [
    bedsText(offerings.map((o) => o.beds)),
    lengthsText(leases.flatMap(termsOf)),
    priceText(leases),
    moveInText(leases, today),
  ].filter(Boolean);
}

/**
 * The subtitle beside Contact: "2 leases · 2, 3 bed · 12 months", or
 * "Sublease · 2 bed · 4, 6 months · $1,000/month per person · from Dec 19".
 * Null when there is nothing to say.
 */
export function landlordSummary(offerings, today = todayText()) {
  const list = offeringsOf(offerings);
  if (!list.length) return null;
  const parts = [
    list.length > 1 ? `${list.length} leases` : null,
    kindOf(list.map((o) => o.lease)),
    ...detailParts(list, today),
  ].filter(Boolean);
  return parts.length ? cap(parts.join(" · ")) : null;
}

/*
 * A landlord's name as a reader would say it: a person's first name ("Isabella
 * Rossato" -> "Isabella"), a company's whole name ("The Medve Group"), or
 * null (none, or only an email address). A name of two or three words reads
 * as a person unless it has a word like Group or Apartments in it.
 */
const COMPANY_WORDS = /\b(the|group|llc|inc|co|company|companies|apartments?|properties|property|management|mgmt|realty|real estate|rentals?|homes|housing|living|lofts|residences?|partners|holdings|leasing|investments?|capital|at|on)\b/i;
export function displayName(name) {
  const clean = String(name ?? "").trim().replace(/\s+/g, " ");
  if (!clean || clean.includes("@")) return null;
  const words = clean.split(" ");
  if (words.length >= 2 && words.length <= 3 && !COMPANY_WORDS.test(clean)) return words[0];
  return clean;
}

// The name for a greeting: one word ("Isabella", "Expo"). A company with a
// longer name gets a plain "Hi," rather than "Hi The,".
export function greetingName(name) {
  const shown = displayName(name);
  return shown && !shown.includes(" ") ? shown : null;
}

const possessive = (name) => (/s$/i.test(name) ? `${name}'` : `${name}'s`);

/**
 * Whose leases Proxy is answering about, with what they offer: the line under
 * the latest message, "Now answering about Expo's 14 leases · studio, 1, 2
 * bed · ...", "Now answering about Chloe's sublease · 2 bed · ...". Without a
 * name: "Now answering about 2 leases · ...". Null with nothing to say.
 * `lead` replaces "Now answering about": the subtitle beside Contact uses
 * "About" (aboutLandlord).
 */
export function answeringAboutLandlord(name, offerings, today = todayText(), lead = "Now answering about") {
  const list = offeringsOf(offerings);
  if (!list.length) return null;
  const leases = list.map((o) => o.lease);
  const kind = kindOf(leases);
  const head =
    list.length > 1 ? `${list.length} leases` : kind === "sublease" ? "sublease" : "lease";
  const who = displayName(name);
  const subject = who ? `${possessive(who)} ${head}` : list.length > 1 ? head : `the ${head}`;
  const rest = [list.length > 1 && kind ? kind : null, ...detailParts(list, today)].filter(Boolean);
  return [`${lead} ${subject}`, ...rest].join(" · ");
}

/** Proxy's subtitle beside Contact: "About Taylor's 2 leases · 1, 2 bed · ...". */
export const aboutLandlord = (name, offerings, today = todayText()) => answeringAboutLandlord(name, offerings, today, "About");

/**
 * The line a switch to another landlord leaves in a Proxy conversation:
 * "Now answering about Expo's leases", "... Chloe's sublease".
 */
export function landlordSwitchLine(name, leases) {
  const list = (leases ?? []).filter(Boolean);
  const head = list.length > 1 ? "leases" : list[0]?.sublease ? "sublease" : "lease";
  const who = displayName(name);
  return `Now answering about ${who ? possessive(who) : "another landlord's"} ${head}`;
}

/**
 * "4 or 6 month sublease starting Dec 19", "12 month lease", "sublease", or
 * null when the lease says nothing about its length, kind or start.
 */
export function leaseTermsPhrase(lease, today = todayText()) {
  if (!lease) return null;
  const terms = lengthsText(termsOf(lease), " or ");
  const kind = lease.sublease ? "sublease" : "lease";
  const start = startOf(lease);
  const startText = start && start > today ? dayText(start, { year: start.slice(0, 4) !== today.slice(0, 4) }) : null;
  if (!terms && !lease.sublease && !startText) return null;
  return [terms ? `${terms.replace(/ months?$/, " month")} ${kind}` : kind, startText ? `starting ${startText}` : null].filter(Boolean).join(" ");
}

/**
 * The message the contact box starts with: "Hi Isabella, I'm interested in
 * your 12 month leases." One lease is named as it is ("your 4 or 6 month
 * sublease starting Dec 19"). With no lengths on file, "this listing".
 */
export function landlordInquiry(ownerName, offerings, today = todayText()) {
  const first = greetingName(ownerName);
  const hi = first ? `Hi ${first},` : "Hi,";
  const list = offeringsOf(offerings);
  if (list.length === 1) {
    const phrase = leaseTermsPhrase(list[0].lease, today);
    return phrase ? `${hi} I'm interested in your ${phrase}.` : `${hi} I'm interested in this listing.`;
  }
  const leases = list.map((o) => o.lease);
  const lengths = lengthsText(leases.flatMap(termsOf), " or ");
  if (!lengths) return `${hi} I'm interested in this listing.`;
  const kind = leases.every((l) => l?.sublease) ? "subleases" : "leases";
  return `${hi} I'm interested in your ${lengths.replace(/ months?$/, " month")} ${kind}.`;
}
