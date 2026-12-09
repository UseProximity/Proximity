/*
 * A landlord's own list of available apartments, one link per apartment
 * (Roberts Realty, 2026-12-09).
 *
 * Andy Roberts keeps a published Google Doc ("updated automatically every 5
 * minutes") listing every apartment he has open, each linking to its own
 * Zillow page. The doc is the landlord's index: an apartment that appears on
 * it at one of a listing's addresses is a unit on offer there, and each link
 * is that unit's own page, read by code (readers/zillow.js).
 *
 * A published doc wraps every link in Google's redirect
 * (google.com/url?q=<the link>&sa=...), so the link is unwrapped first.
 */
import { isZillowUnitPage } from "./zillow.js";

import { isPublishedDocUrl } from "../../sourceSync/classify.js";

/* A published Google Doc: docs.google.com/document/d/e/<id>/pub (sourceSync/classify.js). */
export const isPublishedDoc = isPublishedDocUrl;

const decode = (s) => String(s).replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');

/* Google's redirect -> the link it wraps; anything else as it is. */
export function unwrapGoogleRedirect(href) {
  const raw = decode(href);
  try {
    const u = new URL(raw);
    if (/(^|\.)google\.com$/i.test(u.hostname) && u.pathname === "/url") return u.searchParams.get("q") ?? raw;
  } catch {
    return raw;
  }
  return raw;
}

/* A Zillow unit page with its tracking query dropped, so the same page is one URL. */
export function cleanZillowUrl(url) {
  try {
    const u = new URL(url);
    const path = u.pathname.endsWith("/") ? u.pathname : `${u.pathname}/`;
    return `https://www.zillow.com${path}`;
  } catch {
    return null;
  }
}

/* Every Zillow unit page the doc links to, with the link's own text. */
export function zillowLinksIn(html) {
  const out = [];
  const seen = new Set();
  for (const m of String(html ?? "").matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const url = unwrapGoogleRedirect(m[1]);
    if (!isZillowUnitPage(url)) continue;
    const clean = cleanZillowUrl(url);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push({ url: clean, text: decode(m[2].replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim() });
  }
  return out;
}

const DIRECTIONS = new Set(["n", "s", "e", "w", "north", "south", "east", "west"]);
const SAINT = new Set(["st", "saint"]);
const MOUNT = new Set(["mt", "mount"]);
const STREET_TYPES = new Set(["st", "street", "ave", "avenue", "blvd", "boulevard", "dr", "drive", "rd", "road", "pl", "place", "ct", "court", "ln", "lane", "way", "pkwy", "parkway", "ter", "terrace"]);

/*
 * A street's name from the words after its number: a direction is skipped,
 * and "St. Louis" and "Saint Louis" are one street ("saintlouis"), as are
 * "Mt." and "Mount". Null when there is no name word.
 */
export function streetName(words) {
  const w = words.map((x) => String(x).toLowerCase().replace(/[^a-z0-9]/g, "")).filter(Boolean);
  let i = 0;
  if (DIRECTIONS.has(w[i]) && w[i + 1] && !STREET_TYPES.has(w[i + 1])) i += 1;
  const first = w[i];
  if (!first) return null;
  const next = w[i + 1];
  if (next && !STREET_TYPES.has(next) && SAINT.has(first)) return `saint${next}`;
  if (next && !STREET_TYPES.has(next) && MOUNT.has(first)) return `mount${next}`;
  return first;
}

/*
 * "6651 Kingsbury Boulevard, University City, ..." -> { number: "6651", street: "kingsbury" }.
 * A range ("4440-4450 Manchester Ave") is its first number; "739 Leland Ave #1" is 739.
 */
export function streetOf(address) {
  const m = String(address ?? "").match(/^\s*(\d{1,6})(?:\s*-\s*\d{1,6})?[a-z]?\s+([^,#\[]+)/i);
  if (!m) return null;
  const street = streetName(m[2].split(/\s+/));
  return street ? { number: m[1], street } : null;
}

/*
 * The doc's links at one listing's address. A Zillow page's address is in
 * its URL ("6651-Kingsbury-Blvd-APT-1E-Saint-Louis-MO-63130"): the number and
 * the street's name must both match; the street type and ZIP may not (6605
 * Kingsbury is on Zillow as "Kingsbury Ave", 63112).
 */
export function linksAtAddress(links, address) {
  const at = streetOf(address);
  if (!at) return [];
  return links.filter((l) => {
    const slug = l.url.match(/\/homedetails\/([^/]+)\//i)?.[1] ?? "";
    const parts = slug.split("-");
    if (parts[0] !== at.number) return false;
    return streetName(parts.slice(1)) === at.street;
  });
}

/*
 * The apartment a link's text names, after the address: "6633 Kingsbury -
 * 1W" is 1W, "517 Kingsland 1N" is 1N. Used only when the Zillow page names
 * none (6633 Kingsbury is listed on Zillow as the whole building). Floors
 * ("1st floor", "3rd") are left alone: the page's own name wins for those.
 */
export function unitNameFromLinkText(text, address) {
  const at = streetOf(address);
  let rest = String(text ?? "");
  // The address part: the number and the street's words, up to the first dash or apartment token.
  if (at) rest = rest.replace(new RegExp(`^\\s*${at.number}\\s+(?:(?:[nsew]|st|mt)\\.?\\s+)?[a-z]+\\s*`, "i"), "");
  const m = rest.match(/^[\s-]*([0-9]{1,2}[A-Z]{1,2}|[A-Z]{1,2}[0-9]{0,2})\b(?!\s*(?:st|nd|rd|th|floor|bed|bath))/);
  return m && !/^(st|nd|rd|th)$/i.test(m[1]) ? m[1].toUpperCase() : null;
}

// A unit's name without its "Apt", "Unit" or "#", letters and digits only, lowercased ("Apt 1E" is 1E).
export const bareName = (name) => String(name ?? "").toLowerCase().replace(/^\s*(?:apt\.?|apartment|unit|suite|ste\.?|#)\s*#?\s*/, "").replace(/[^a-z0-9]/g, "");
