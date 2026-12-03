/*
 * Student check-in email: who qualifies and what they get (Ben, 2026-12-03).
 *
 * A student who went quiet 14 to 60 days ago gets ONE short email, ever, from
 * info@useproximity.org. Two versions:
 *   A  never messaged a landlord: "checking in on your housing search".
 *   B  messaged at least one landlord: names every place they asked about and
 *      asks whether they toured or signed.
 * Both link to matchmaking through a registered campaign link
 * (/go/student-checkin-a or -b, see Marketing > Links), so clicks, accounts and
 * inquiries are counted per version, and ask for one line of feedback.
 *
 * The wording was approved by Ben on 2026-12-03. The first line and the A
 * subject follow the academic calendar (SEASONS), because "before you leave
 * for break" only makes sense in December.
 *
 * Pure: no database, no mail. Relative imports only, so the node test runner
 * can load it.
 */
import { escapeHtml } from "../escapeHtml.js"; // relative: loaded by node --test

export const MIN_QUIET_DAYS = 14;
export const MAX_QUIET_DAYS = 60;
// Anyone Proximity emailed this recently waits (they come back in a later run
// while still inside the quiet window).
export const RECENT_EMAIL_DAYS = 14;
// At most this many check-ins per run, to keep info@ a healthy sender.
export const DAILY_CAP = 40;

export const CAMPAIGN_LINKS = {
  A: "/go/student-checkin-a",
  B: "/go/student-checkin-b",
};

/*
 * Opening line and the subject for version A (and for B with several places),
 * by date. Each entry runs from its start (month, day) until the next one.
 */
export const SEASONS = [
  { from: [1, 1], opener: "Hope break is going well!", subject: "quick question about next year" },
  { from: [1, 15], opener: "Hope the semester is off to a good start!", subject: "did you find a place for next year?" },
  { from: [4, 20], opener: "Hope finals prep is going well!", subject: "before you leave for summer" },
  { from: [5, 16], opener: "Hope your summer is going well!", subject: "did you find a place for next year?" },
  { from: [8, 20], opener: "Hope the semester is off to a good start!", subject: "did you find a place for next year?" },
  { from: [11, 20], opener: "Hope finals prep is going well!", subject: "before you leave for break" },
  { from: [12, 21], opener: "Hope break is going well!", subject: "quick question about next year" },
];

// The season in force on `date`, read in St. Louis time.
export function seasonFor(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "numeric", day: "numeric" }).formatToParts(date);
  const m = Number(parts.find((p) => p.type === "month").value);
  const d = Number(parts.find((p) => p.type === "day").value);
  const key = m * 100 + d;
  let current = SEASONS[0];
  for (const s of SEASONS) if (s.from[0] * 100 + s.from[1] <= key) current = s;
  return current;
}

const EMAIL_RE = /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/;

export function firstName(name) {
  const first = String(name ?? "").trim().split(/\s+/)[0] ?? "";
  if (!first) return "there";
  return first.charAt(0).toUpperCase() + first.slice(1);
}

/*
 * Whether the student has graduated: class of an earlier year, or this year
 * once their graduation month has passed (May when the month is unknown).
 */
export function hasGraduated({ graduation_year: year, graduation_month: month }, now = new Date()) {
  if (!year) return false;
  const y = now.getUTCFullYear();
  if (year < y) return true;
  if (year > y) return false;
  return now.getUTCMonth() + 1 > (month || 5);
}

const STREET_TYPES = [
  ["Blvd", "Boulevard"],
  ["Ave", "Avenue"],
  ["St", "Street"],
  ["Pl", "Place"],
  ["Dr", "Drive"],
];
const STREET_WORDS = /\s+(Boulevard|Avenue|Street|Place|Drive|Road|Court|Lane|Terrace|Blvd|Ave|St|Pl|Dr|Rd|Ct|Ln)\.?$/i;
// Marketing words that mean a title is a listing headline, not a building name.
const HEADLINE_RE = /leasing|close to campus|utilities|included|apartment|studio|\bbed|\bbath|available|special|\s-\s|-\s|\s-/i;

// "605 Leland Ave, University City, MO" -> "605 Leland Avenue"
export function streetLine(address) {
  let s = String(address ?? "").split(",")[0].trim();
  s = s.replace(/\s+close to campus.*$/i, "").replace(/\.$/, "").trim();
  for (const [short, long] of STREET_TYPES) s = s.replace(new RegExp(`\\s${short}\\.?$`), ` ${long}`);
  return s;
}

/*
 * How a listing is named in the email: its building name when it has a real
 * one ("University Square", "The Delmonte"), otherwise its street address.
 * Titles that are an address or a sales headline ("MOSAIC - 732 Westgate
 * Avenue - Now Leasing 27/28") fall back to the address.
 */
export function listingName({ title, address }) {
  const t = String(title ?? "").trim();
  if (t && !/^\d/.test(t) && !HEADLINE_RE.test(t)) return t;
  return streetLine(address) || t;
}

// The name without "Boulevard", "Avenue" and the like, for the subject line.
export function shortName(name) {
  return String(name ?? "").replace(STREET_WORDS, "");
}

// ["a"] -> "a", ["a","b"] -> "a and b", ["a","b","c"] -> "a, b and c"
export function joinNames(names) {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/*
 * Which candidates get an email this run, in order, and why the rest do not.
 * `candidate` rows come from student_checkin_candidates(); the sets hold
 * lower-cased addresses (and user ids for `alreadySent`).
 */
export function selectRecipients(candidates, { alreadySent, unsubscribed, suppressed = new Set(), emailedRecently, now = new Date(), cap = DAILY_CAP }) {
  const skipped = {};
  const skip = (why) => { skipped[why] = (skipped[why] ?? 0) + 1; };
  const picked = [];
  const seen = new Set();
  const sorted = [...candidates].sort((a, b) => new Date(b.last_activity) - new Date(a.last_activity));
  for (const c of sorted) {
    const email = String(c.email ?? "").trim().toLowerCase();
    if (!EMAIL_RE.test(email)) { skip("bad_address"); continue; }
    if (email.endsWith("@useproximity.org")) { skip("team"); continue; }
    if (alreadySent.has(email) || alreadySent.has(c.user_id)) { skip("already_sent"); continue; }
    if (seen.has(email)) { skip("duplicate"); continue; }
    if (unsubscribed.has(email)) { skip("unsubscribed"); continue; }
    if (suppressed.has(email)) { skip("bounced_or_complained"); continue; }
    if (c.email_notifications === false) { skip("notifications_off"); continue; }
    if (hasGraduated(c, now)) { skip("graduated"); continue; }
    if (emailedRecently.has(email)) { skip("emailed_recently"); continue; }
    if (picked.length >= cap) { skip("over_daily_cap"); continue; }
    seen.add(email);
    picked.push({ ...c, email });
  }
  return { picked, skipped };
}

/*
 * The email for one student. `baseUrl` is the site origin; `unsubscribeUrl`
 * and `footerHtml` / `footerText` come from the caller (they need secrets).
 */
export function buildCheckinEmail(candidate, { baseUrl, now = new Date() }) {
  const season = seasonFor(now);
  const names = [];
  for (const l of candidate.inquired_listings ?? []) {
    const n = listingName(l);
    if (n && !names.includes(n)) names.push(n);
  }
  const version = names.length ? "B" : "A";
  const subject = names.length === 1 ? `still thinking about ${shortName(names[0])}?` : season.subject;
  const link = `${String(baseUrl).replace(/\/$/, "")}${CAMPAIGN_LINKS[version]}`;
  const first = firstName(candidate.name);

  const middle = version === "A"
    ? "Just checking in on your housing search. If you already signed somewhere, congrats!"
    : `I noticed you reached out about ${joinNames(names)} a few weeks ago. Did you end up touring or signing anywhere? If you did, congrats!`;
  const ask = version === "A" ? "Either way" : "Also";

  const text = [
    `Hey ${first},`,
    "",
    `${season.opener} ${middle} If you're still looking, try our matchmaking (${link}), backed by real WashU student reviews.`,
    "",
    `${ask}, what's one thing that would make Proximity better? Even one line helps.`,
    "",
    "Best,",
    "The Proximity Team",
  ].join("\n");

  const html =
    `<div style="font-family: Arial, Helvetica, sans-serif; font-size: 14px; color: #000;">` +
    `<p>Hey ${escapeHtml(first)},</p>` +
    `<p>${escapeHtml(season.opener)} ${escapeHtml(middle)} If you&#39;re still looking, try our ` +
    `<a href="${escapeHtml(link)}">matchmaking</a>, backed by real WashU student reviews.</p>` +
    `<p>${ask}, what&#39;s one thing that would make Proximity better? Even one line helps.</p>` +
    `<p>Best,<br>The Proximity Team</p></div>`;

  return { version, subject, html, text, listings: names, link };
}
