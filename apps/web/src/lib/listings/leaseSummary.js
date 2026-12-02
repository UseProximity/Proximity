/*
 * One lease in words, so every message says which lease it is about (Wyatt,
 * 2026-12-02). A building can carry leases from several owners, and a student
 * who wrote "I'd love to learn more about this unit" left a sublet owner and
 * the building's company each guessing which one she meant.
 *
 * Read by the "About" line over the contact box, the message it starts with,
 * the landlord's email and the conversation header, so all four say the same
 * thing. Takes a lease as the listing panel has it (camelCase) or as the
 * database row (snake_case).
 *
 * Pure on purpose: leaseSummary.test.js covers it.
 */
// Relative, not "@/": the node test runner loads this file directly.
import { dayText } from "../../utils/calendarDate.js";

const todayText = () => new Date().toISOString().slice(0, 10);

function termsOf(lease) {
  const raw = lease?.leaseTermMonths ?? lease?.lease_term_months ?? [];
  return [...new Set((Array.isArray(raw) ? raw : []).map(Number).filter((m) => Number.isInteger(m) && m > 0))].sort((a, b) => a - b);
}

// [6] -> "6", [4, 6] -> "4 or 6", [3, 6, 12] -> "3, 6 or 12", more -> "3 to 18".
function termsText(months) {
  if (!months.length) return null;
  if (months.length === 1) return String(months[0]);
  if (months.length <= 3) return `${months.slice(0, -1).join(", ")} or ${months[months.length - 1]}`;
  return `${months[0]} to ${months[months.length - 1]}`;
}

// "Dec 19" for a start still ahead (with the year when it is not this one), or
// null for one already here or never given.
function startText(lease, today) {
  const from = String(lease?.availableFrom ?? lease?.available_from ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || from <= today) return null;
  return dayText(from, { year: from.slice(0, 4) !== today.slice(0, 4) });
}

function rentText(lease) {
  const rent = Number(lease?.rent);
  if (!(rent > 0)) return null;
  const perPerson = lease?.rentIsPerPerson ?? lease?.rent_is_per_person;
  return `$${rent.toLocaleString("en-US")}/month${perPerson ? " per person" : ""}`;
}

/**
 * "4 or 6 month sublease starting Dec 19", "12 month lease", "sublease", or
 * null when the lease says nothing about its length, kind or start.
 */
export function leaseTermsPhrase(lease, today = todayText()) {
  if (!lease) return null;
  const terms = termsText(termsOf(lease));
  const kind = lease.sublease ? "sublease" : "lease";
  const start = startText(lease, today);
  if (!terms && !lease.sublease && !start) return null;
  return [terms ? `${terms} month ${kind}` : kind, start ? `starting ${start}` : null].filter(Boolean).join(" ");
}

/**
 * The lease as one line: "Sublease · 4 or 6 months · $1,000/month per person ·
 * from Dec 19". Null when there is nothing to say.
 */
export function leaseSummary(lease, today = todayText()) {
  if (!lease) return null;
  const terms = termsText(termsOf(lease));
  const start = startText(lease, today);
  const from = lease.availableFrom ?? lease.available_from;
  const parts = [
    lease.sublease ? "Sublease" : "Standard lease",
    terms ? `${terms} month${terms === "1" ? "" : "s"}` : null,
    rentText(lease),
    start ? `from ${start}` : from ? "available now" : null,
  ].filter(Boolean);
  // "Standard lease" alone says nothing.
  return parts.length > 1 || lease.sublease ? parts.join(" · ") : null;
}

/**
 * The message the contact box starts with. Names the lease when it can, so the
 * owner knows which one the student means without asking.
 */
export function defaultListingInquiry(ownerName, lease = null, today = todayText()) {
  const firstName = String(ownerName ?? "").trim().split(/\s+/)[0];
  const hi = firstName ? `Hi ${firstName},` : "Hi,";
  const phrase = leaseTermsPhrase(lease, today);
  return phrase ? `${hi} I'm interested in the ${phrase}.` : `${hi} I'm interested in this listing.`;
}

/**
 * "Now answering about the sublease · 4 or 6 months · ...": the Proxy subtitle
 * and the line a lease switch leaves in the conversation (Wyatt, 2026-12-02).
 * Null when the lease has nothing to say.
 */
export function answeringAbout(lease, today = todayText()) {
  const summary = leaseSummary(lease, today);
  return summary ? `Now answering about the ${summary.charAt(0).toLowerCase()}${summary.slice(1)}` : null;
}
