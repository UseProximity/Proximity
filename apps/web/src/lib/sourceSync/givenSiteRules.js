/*
 * The pure rules behind givenSites.js: which pages and files a sync may
 * open, given the URLs a landlord gave us. No database, so they can be
 * tested on their own.
 */
// A relative path, not "@/lib/sourceSync/classify": givenSiteRules.test.js runs under node --test, which does not know the alias.
import { registrableDomain, isPortalHost, isSharedSiteHost, sharedSiteRoot, isPublishedDocUrl } from "./classify.js";

function parse(url) {
  try {
    const u = new URL(String(url).trim());
    if (!/^https?:$/.test(u.protocol)) return null;
    return u;
  } catch {
    return null;
  }
}

const trimPath = (p) => p.replace(/\/+$/, "");

/* Pure: does `url` fall under one of the `given` URLs? */
export function onGivenSite(url, given) {
  const u = parse(url);
  if (!u) return false;
  for (const g of given ?? []) {
    const gu = parse(g);
    if (!gu) continue;
    // A published Google Doc: that doc and nothing else on google.com.
    if (isPublishedDocUrl(g)) {
      if (u.hostname === gu.hostname && trimPath(u.pathname) === trimPath(gu.pathname)) return true;
      continue;
    }
    if (isPortalHost(gu.hostname)) {
      if (u.hostname.replace(/^www\./, "") !== gu.hostname.replace(/^www\./, "")) continue;
      const base = trimPath(gu.pathname);
      const path = trimPath(u.pathname);
      if (path === base || path.startsWith(`${base}/`)) return true;
      continue;
    }
    // A site on a shared host (Google Sites): only its own pages.
    if (isSharedSiteHost(gu.hostname) || isSharedSiteHost(u.hostname)) {
      if (u.hostname.replace(/^www\./, "") !== gu.hostname.replace(/^www\./, "")) continue;
      const root = sharedSiteRoot(gu.pathname);
      if (root && (u.pathname.toLowerCase() === root || u.pathname.toLowerCase().startsWith(`${root}/`))) return true;
      continue;
    }
    if (registrableDomain(u.hostname) === registrableDomain(gu.hostname)) return true;
  }
  return false;
}

/*
 * Where websites keep their uploaded files: a floor plan PDF on a Shopify
 * site lives on cdn.shopify.com, not on the site's own domain (University
 * Square, 2026-11-28). Only files, never web pages, are read from these.
 */
const FILE_HOST_RE =
  /(^|\.)(cdn\.shopify\.com|squarespace-cdn\.com|static1\.squarespace\.com|wixstatic\.com|usrfiles\.com|cloudfront\.net|amazonaws\.com|googleusercontent\.com|drive\.google\.com|docs\.google\.com|dropbox\.com|dropboxusercontent\.com|website-files\.com|webflow\.com|cdn-website\.com|wsimg\.com|entrata\.com|rentcafe\.com|wp\.com)$/i;
const NAME_STOP = new Set(["the", "and", "at", "on", "of", "apartments", "apartment", "apts", "lofts", "loft", "residences", "flats", "homes", "st", "louis", "mo"]);
const nameWords = (t) => String(t ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").split(" ").filter((w) => w.length >= 3 && !NAME_STOP.has(w));
const samePage = (a, b) => {
  const pa = parse(a);
  const pb = parse(b);
  return !!pa && !!pb && pa.hostname.replace(/^www\./, "") === pb.hostname.replace(/^www\./, "") && trimPath(pa.pathname) === trimPath(pb.pathname);
};

/*
 * Pure: may a sync open a file kept off the given sites (Wyatt, 2026-11-28)?
 * Only a file on a known file host, linked from a page of the given sites,
 * and about this building: linked from the very page the landlord gave us,
 * or naming the building in its file name or link text. A company page
 * listing every building links every building's floor plans; those stay out.
 *   url    the file          from   the page that links it
 *   text   the link's words  name   the listing's title or address
 *   shared given pages many buildings share (a company's list page)
 */
export function offSiteFileAllowed({ url, from, text = "", given = [], name = "", shared = [] }) {
  const u = parse(url);
  if (!u || !FILE_HOST_RE.test(u.hostname)) return false;
  if (!from || !onGivenSite(from, given)) return false;
  /*
   * The very page given for this listing vouches for its files, unless it
   * is a page shared by many buildings (shared: the monitor's index_url, a
   * company list; or a landlord's published list): those link every
   * building's files, so the name must match (release 514 review).
   */
  const isShared = (g) => isPublishedDocUrl(g) || (shared ?? []).some((x) => samePage(x, g));
  if ((given ?? []).some((g) => !isShared(g) && samePage(g, from))) return true;
  const want = nameWords(name);
  if (!want.length) return false;
  let path = u.pathname;
  try {
    path = decodeURIComponent(path);
  } catch {
    // keep it as it is
  }
  const have = new Set([...nameWords(path), ...nameWords(text)]);
  return want.every((w) => have.has(w));
}

/* A predicate for one listing's given URLs. */
export function givenSiteFilter(given, { shared = [] } = {}) {
  const list = [...new Set((given ?? []).filter(Boolean))];
  const allow = (url) => onGivenSite(url, list);
  allow.given = list;
  // Given pages many buildings share (offSiteFileAllowed).
  allow.shared = (shared ?? []).filter(Boolean);
  return allow;
}
