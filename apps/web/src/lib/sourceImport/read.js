/*
 * Read a landlord's website into a snapshot.
 *
 * Two entry points:
 *
 *   discoverSite(url)       what the pasted page is: a PMS portal to steer to,
 *                           a list of properties for the picker, or one
 *                           property (then its snapshot is returned too)
 *   readProperty(target)    one property, read to the apartment where the site
 *                           allows, as a snapshot the writer can apply
 *
 * The order of work inside readProperty is deliberate. Deterministic readers
 * go first and own the numbers: the SightMap feed on RealPage sites, Entrata's
 * floor plan cards, RentCafe's floor plan pages, a small landlord's per-unit
 * pages. The model (Haiku, Sonnet when Haiku is unsure) is then asked for
 * what needs reading rather than parsing: the description, amenities, which
 * photos are the building's, and, only on a site no reader understood, the
 * units themselves. The same function serves the first import and the weekly
 * sync, so a sync sees exactly what an import would.
 */
import {
  fetchPageSmart,
  tryRenderPage,
  renderPageWaited,
  renderPage,
  htmlToText,
  extractImageCandidates,
  extractLinks,
  extractAllLinks,
  normalizeLinkUrl,
  extractJsonLd,
  extractSiteBrand,
  detectPmsPortal,
  isListingPortal,
  findPropertyOwnSite,
  hostOf,
  SYNCABLE_PMS,
  sameSite,
  DraftFetchError,
  readCounters,
  setSharedPageCache,
  extractDocumentLinks,
} from "@/lib/listingDraft/fetchSite";
import { pageCacheStore } from "./pageCache.js";
import { isDocumentUrl, readDocument } from "./readers/document.js";
import { collectEvidence } from "./evidence.js";
import { naturalName } from "./match.js";
import { startingAtTerm } from "./score.js";
import { induceRecipe, replayRecipe, compareReads, recipeBroken, platformRecipeFits, detectPlatform, deeperLinks, deepenUnits } from "./recipe.js";

// A saved recipe that read its site within the last two days.
const recentlyOk = (row) => !!row?.last_ok_at && Date.now() - new Date(row.last_ok_at).getTime() < 2 * 86400000;

// Every read shares fetched pages with the rest of its batch
// (IMPORT_PAGE_CACHE=0 turns it off, for measuring or debugging).
if (process.env.IMPORT_PAGE_CACHE !== "0") setSharedPageCache(pageCacheStore);
import {
  SIGHTMAP_HINT_RE,
  findSightmapEmbed,
  fetchSightmapInventory,
} from "@/lib/listingDraft/sightmap";
import {
  findFloorPlanPages,
  chooseFloorPlansToRead,
  fetchFloorPlanUnits,
} from "@/lib/listingDraft/floorPlanUnits";
import { ENTRATA_HINT_RE, parseEntrataFloorPlans } from "./readers/entrata.js";
import { findLeaseTerms } from "@/lib/listingDraft/floorPlanUnits";
import { findFlyerCandidates, readInclusionsFlyer } from "./readers/flyer.js";
import { sanitizeDescription } from "./sanitize.js";
import { isNeverSourceUrl } from "@/lib/sourceSync/classify";
import { offSiteFileAllowed } from "@/lib/sourceSync/givenSiteRules";
import { EMBEDDED_HINT_RE, parseEmbeddedFloorPlans } from "./readers/rentcafeEmbedded.js";
import { G5_HINT_RE, findG5Urns, fetchG5Locations, fetchG5Inventory } from "./readers/g5.js";
import { parseEmbeddedProperties } from "./readers/embeddedProperties.js";
import { findSecureCafe, readSecureCafe } from "./readers/securecafe.js";
import { walkPortal, MIN_PORTAL_RUN_MS, PORTAL_RUN_MS } from "./readers/portalWalk.js";
import { WALKED_PORTALS, isWalkedPortal } from "./readers/portals.js";
import { confirmFloorPlans } from "./readers/floorPlanVision.js";
import { ZILLOW_HOST_RE, parseZillowGallery, parseZillowListing, isZillowUnitPage } from "./readers/zillow.js";
import { isAppfolioListings, parseAppfolioListings, appfolioUnitsAt } from "./readers/appfolio.js";
import { isPublishedDoc, zillowLinksIn, linksAtAddress, unitNameFromLinkText, cleanZillowUrl } from "./readers/linkIndex.js";
import { readWithModel, sortPhotosByUnit, choosePagesToExplore, reviewNotes, judgeSamePlan } from "./model.js";
import { isoDate, makeSnapshot, money, num, unitKey } from "./snapshot.js";

export { DraftFetchError };

// Display names for PMS portals named in landlord-facing messages.
export const PMS_DISPLAY = {
  propertyware: "Propertyware",
  showmojo: "ShowMojo",
  rentcafe: "RentCafe",
  appfolio: "AppFolio",
  buildium: "Buildium",
  rentecdirect: "Rentec Direct",
  doorloop: "DoorLoop",
};

const LISTINGS_LINK_RE = /listing|apartment|rent|avail|propert|floor|unit|home|residen/i;
const THIN_TEXT_CHARS = 800;
// The page a single building keeps its actual units on.
const FLOORPLAN_LINK_RE =
  /floor[\s_-]*plans?|availabilit|available\s+(units|apartments)|rates\s*(and|&)?\s*floor|pricing\s*(and|&)?\s*floor/i;
// A management company's "see everything" link.
const INVENTORY_LINK_RE =
  /search\s*(listing|apartment|rental|propert|home)|\b(all|our|available|browse)\s+(propert|listing|rental|apartment|communit|home)|find\s+(a\s+|your\s+)?(home|apartment|rental)|\bvacanc/i;
// A page per apartment, the small-landlord shape.
const UNIT_PAGE_LINK_RE = /\b(unit|apt|apartment|suite|residence|flat)s?\b|floor[\s_-]*plan|\b\d\s*(bed|br|bd)\b/i;
const UNIT_PAGE_CAP = 6;
const LINK_CAP = 140;
const IMAGE_CAP = 120;

// ---------------------------------------------------------------- helpers

class Crawl {
  /*
   * allowUrl: when set, the only pages this read may open (a sync reads the
   * sites a landlord gave us and nothing else, lib/sourceSync/givenSites.js).
   */
  constructor({ allowUrl = null, name = null } = {}) {
    this.allowUrl = allowUrl;
    // The building's name, for files kept off its site (offSiteFileAllowed).
    this.name = name;
    this.refused = [];
    this.pages = []; // [{ url, text }] for the model, first = main
    this.fetched = []; // raw fetched pages, same order
    this.imageMap = new Map(); // url -> { alt, pages:Set }
    this.links = [];
  }
  structureOf(fetched) {
    return fetched.linkHtml ?? fetched.html;
  }
  entry(fetched) {
    const jsonLd = extractJsonLd(fetched.html);
    return {
      url: fetched.finalUrl,
      text: htmlToText(fetched.html) + (jsonLd ? `\n\nSTRUCTURED DATA (JSON-LD):\n${jsonLd}` : ""),
    };
  }
  addImages(fetched, pageNum) {
    for (const im of extractImageCandidates(this.structureOf(fetched), fetched.finalUrl)) {
      const cur = this.imageMap.get(im.url);
      if (cur) {
        cur.pages.add(pageNum);
        if (!cur.alt && im.alt) cur.alt = im.alt;
      } else {
        this.imageMap.set(im.url, { alt: im.alt, pages: new Set([pageNum]) });
      }
    }
  }
  add(fetched) {
    this.pages.push(this.entry(fetched));
    this.fetched.push(fetched);
    this.addImages(fetched, this.pages.length);
    this.mergeLinks(fetched);
    return fetched;
  }
  replaceMain(fetched) {
    this.pages[0] = this.entry(fetched);
    this.fetched[0] = fetched;
    this.imageMap.clear();
    this.fetched.forEach((f, i) => this.addImages(f, i + 1));
    this.links = [];
    this.fetched.forEach((f) => this.mergeLinks(f));
  }
  mergeLinks(fetched) {
    const seen = new Set(this.links.map((l) => l.url));
    this.links = [
      ...this.links,
      ...extractAllLinks(this.structureOf(fetched), fetched.finalUrl, LINK_CAP).filter((l) => !seen.has(l.url)),
      // Linked files and embedded frames, from the page as served (frames
      // are stripped from its text), for the page hunt to choose.
      ...extractDocumentLinks(fetched.html, fetched.finalUrl).filter((l) => !seen.has(l.url)).map((l) => ({ ...l, from: fetched.finalUrl })),
    ].slice(0, LINK_CAP * 2);
  }
  has(url) {
    return this.fetched.some((f) => f.finalUrl === url);
  }
  async follow(url) {
    if (!url) return null;
    // Already read: hand back the page rather than nothing, so a floor plans
    // link that points at the page we are on still counts as found.
    if (this.has(url)) return this.fetched.find((f) => f.finalUrl === url) ?? null;
    if (this.allowUrl && !this.allowUrl(url) && !this.fileOffSite(url)) return this.refuse(url);
    if (isDocumentUrl(url)) return this.readFile(url);
    try {
      const sub = await fetchPageSmart(url);
      // A redirect off the given sites counts as leaving them.
      if (this.allowUrl && !this.allowUrl(sub.finalUrl)) return this.refuse(sub.finalUrl);
      if (this.has(sub.finalUrl)) return sub;
      return this.add(sub);
    } catch (err) {
      // A link that turned out to be a PDF or a picture.
      if (err?.code === "document") return this.readFile(url);
      return null;
    }
  }
  /*
   * A file a page of the given sites links to, kept on a file host (a floor
   * plan PDF on cdn.shopify.com): read like a page of the site when it is
   * about this building (givenSites.offSiteFileAllowed).
   */
  fileOffSite(url) {
    if (!isDocumentUrl(url)) return false;
    const link = this.links.find((l) => l.url === url && l.kind === "file" && l.from);
    return !!link && offSiteFileAllowed({ url, from: link.from, text: link.text, given: this.allowUrl?.given ?? [], shared: this.allowUrl?.shared ?? [], name: this.name });
  }
  refuse(url) {
    if (this.refused.length < 50 && !this.refused.includes(url)) this.refused.push(url);
    return null;
  }
  /* A linked file, read into text (readers/document.js); four per read. */
  async readFile(url) {
    if ((this.filesRead ?? 0) >= 4) return null;
    this.filesRead = (this.filesRead ?? 0) + 1;
    const doc = await readDocument(url);
    if (!doc) return null;
    this.fileCost = (this.fileCost ?? 0) + doc.cost;
    return this.add(doc.page);
  }
  /*
   * Image candidates taken from every page rather than the first two, the
   * front page first and a bigger share, so room photos on the plan pages
   * further down the list still get offered.
   */
  images(cap = IMAGE_CAP) {
    const byPage = new Map();
    for (const [url, v] of this.imageMap) {
      const page = Math.min(...v.pages);
      if (!byPage.has(page)) byPage.set(page, []);
      byPage.get(page).push({ url, alt: v.alt, pages: [...v.pages].sort() });
    }
    const pages = [...byPage.keys()].sort((a, b) => a - b);
    const out = [];
    for (let i = 0; out.length < cap; i++) {
      let addedAny = false;
      for (const page of pages) {
        const list = byPage.get(page);
        const take = i === 0 && page === pages[0] ? 12 : 1;
        for (let k = 0; k < take && out.length < cap; k++) {
          const next = list.shift();
          if (!next) break;
          out.push(next);
          addedAny = true;
        }
      }
      if (!addedAny) break;
    }
    return out;
  }
  textLength() {
    return this.pages.reduce((n, p) => n + p.text.length, 0);
  }
}

// A picked property's URL is fetched, so it has to be one the landlord's own
// site actually points at: same-site, or linked from the page we read.
function resolveTargetUrl(rawUrl, pastedUrl, pageUrl, pageLinks) {
  const url = normalizeLinkUrl(rawUrl, pageUrl);
  if (!url || isNeverSourceUrl(url)) return null;
  if (sameSite(url, pastedUrl)) return url;
  return pageLinks.some((l) => l.url === url) ? url : null;
}

function inventoryGroups(links, properties, pageUrl) {
  const taken = new Set(properties.map((p) => p.url).filter(Boolean));
  return links
    .filter((l) => l.internal && l.url !== pageUrl && !taken.has(l.url) && INVENTORY_LINK_RE.test(`${l.text} ${l.url}`))
    .slice(0, 2)
    .map((l) => ({ name: "All properties on your website", address: "", url: l.url, kind: "group", source: "inventory" }));
}

/*
 * "6219-6221 Rosebury Ave" is two buildings, and the database stores them
 * that way (one listing per street address). A site that markets a range as
 * one page still gets one picker row per number, each pointing at the same
 * page; the read then keeps only the floor plans carrying its number.
 */
const RANGE_RE = /^\s*(\d{1,6})\s*[-\u2013\/&]\s*(?:and\s*)?(\d{1,6})\s+(.+)$/;
function splitAddressRange(entry) {
  const m = String(entry.address || entry.name || "").match(RANGE_RE);
  if (!m) return [entry];
  const [, a, b, rest] = m;
  const lo = Number(a);
  const hi = Number(b);
  // Only a short run of numbers is a pair of buildings; "100-400 Main" is a block.
  if (!(hi > lo) || hi - lo > 8 || !/[A-Za-z]/.test(rest)) return [entry];
  const numbers = [lo, hi];
  const numberedName = (n) => (RANGE_RE.test(entry.name ?? "") ? `${n} ${entry.name.match(RANGE_RE)[3]}` : `${n} ${rest.split(",")[0]}`);
  return numbers.map((n) => ({ ...entry, name: numberedName(n), address: `${n} ${rest}` }));
}

const withScheme = (raw) => (/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);

// ---------------------------------------------------------------- readers

/* SightMap inventory -> raw units, one offer per apartment and per term price. */
function unitsFromSightmap(inv) {
  const byPlan = new Map();
  for (const u of inv.units) {
    if (!byPlan.has(u.planId)) byPlan.set(u.planId, []);
    byPlan.get(u.planId).push(u);
  }
  const units = [];
  for (const list of byPlan.values()) {
    const f = list[0];
    const offers = [];
    for (const u of list) {
      const apartments = u.unitNumber ? [String(u.unitNumber)] : [];
      const terms = u.planTerms ?? (u.leaseTerm ? [num(String(u.leaseTerm).match(/\d+/)?.[0])].filter(Boolean) : []);
      if (u.termPricing?.length) {
        for (const o of u.termPricing) {
          if (o.price == null) continue;
          offers.push({ rent: o.price, rentIsPerPerson: false, leaseTermMonths: [o.months], availableFrom: u.availableOn, apartments });
        }
      } else {
        offers.push({ rent: u.price, rentIsPerPerson: false, leaseTermMonths: terms, availableFrom: u.availableOn, apartments });
      }
    }
    units.push({
      name: f.planName,
      bedrooms: f.bedrooms,
      bathrooms: f.bathrooms,
      area: Math.max(...list.map((u) => u.area ?? 0)) || null,
      floorPlanImageUrl: f.floorPlanImageUrl,
      available: true,
      photos: [],
      offers,
    });
  }
  return units;
}

/* RentCafe-style floor plan pages -> raw units. */
function unitsFromFloorPlans(result) {
  const { plans, termRange } = result;
  const reflects = Number(termRange?.reflects) || null;
  const houseTerms = (termRange?.offered ?? []).length ? termRange.offered : reflects ? [reflects] : [];
  return plans.map((p) => {
    const terms = (p.leaseTermMonths ?? []).length ? p.leaseTermMonths : houseTerms;
    const offers = p.apartments.map((a) => ({
      rent: a.rent,
      rentIsPerPerson: false,
      leaseTermMonths: terms,
      availableFrom: a.availableOn === "now" ? null : a.availableOn,
      apartments: a.number ? [a.number] : [],
    }));
    return {
      name: p.name,
      bedrooms: p.bedrooms,
      bathrooms: p.bathrooms,
      area: p.area,
      floorPlanImageUrl: p.image ?? null,
      available: !p.waitlist,
      photos: [],
      offers,
    };
  });
}

/* Model units -> raw units. */
/*
 * The pasted address. A landlord may paste their availability PDF or Google
 * Sheet itself rather than a page that links to it: read it as a file.
 */
async function fetchMain(url) {
  // A Zillow rental page: one raw render serves the page data, the gallery and the text.
  if (isZillowUnitPage(url)) {
    const raw = await renderPage(url, { waitMs: 2000, raw: true });
    // A deleted page: Zillow answers the render 404 or 410.
    if (raw?.status === 404 || raw?.status === 410) throw new DraftFetchError(`http_${raw.status}`);
    if (!raw?.html) throw new DraftFetchError("unreachable");
    return { html: raw.html, finalUrl: url, zillowRaw: true };
  }
  if (isDocumentUrl(url)) {
    const doc = await readDocument(url);
    if (doc) return doc.page;
    throw new DraftFetchError("document_unreadable");
  }
  try {
    return await fetchPageSmart(url);
  } catch (err) {
    if (err?.code !== "document") throw err;
    const doc = await readDocument(url);
    if (doc) return doc.page;
    throw new DraftFetchError("document_unreadable");
  }
}

// Links never worth opening while hunting for a building's facts.
const SKIP_LINK_RE = /^mailto:|^tel:|facebook\.com|instagram\.com|twitter\.com|\/\/x\.com|linkedin\.com|tiktok\.com|youtube\.com|pinterest\.|google\.[a-z.]+\/maps|maps\.apple|logout|log-out|sign-?out|\.(zip|docx?|xlsx?)(\?|$)/i;

/*
 * What the read knows and does not know about the building yet, stated
 * from the data itself (not guessed), for the model choosing pages to open
 * and for the notes review. Missing means a student would see a blank.
 */
export function factsAbout({ units = [], flyers = [], listing = null, readerNotes = [] }) {
  // What the platform readers reported in words (a portal's monthly fees,
  // its lease-term range) is known too.
  const known = [...readerNotes];
  const missing = [];
  const offers = units.flatMap((u) => u.offers ?? []);
  if (!units.length) {
    missing.push("the floor plans or apartments and their rents");
    missing.push("lease lengths offered");
    missing.push("when apartments are available");
  } else {
    known.push(`${units.length} floor plan${units.length === 1 ? "" : "s"}: ${units.slice(0, 15).map((u) => `${u.name ?? "unnamed"} (${u.bedrooms ?? "?"} bed, ${u.bathrooms ?? "?"} bath)`).join("; ")}${units.length > 15 ? "; ..." : ""}`);
    const priced = offers.filter((o) => o.rent != null).length;
    const termed = offers.filter((o) => (o.leaseTermMonths ?? []).length).length;
    const dated = offers.filter((o) => o.availableFrom || o.availableNow).length;
    const terms = [...new Set(offers.flatMap((o) => o.leaseTermMonths ?? []))].sort((a, b) => a - b);
    if (priced) known.push(`rent for ${priced} of ${offers.length} lease${offers.length === 1 ? "" : "s"}`);
    if (priced < offers.length || !offers.length) missing.push(`rent for ${offers.length ? offers.length - priced : "every"} lease${offers.length - priced === 1 ? "" : "s"}`);
    if (termed) known.push(`lease lengths ${terms.join(", ")} months on ${termed} of ${offers.length} leases`);
    if (termed < offers.length || !offers.length) missing.push(`lease lengths offered${termed ? ` for ${offers.length - termed} lease${offers.length - termed === 1 ? "" : "s"}` : ""}`);
    if (dated) known.push(`an availability date (or "available now") on ${dated} of ${offers.length} leases`);
    if (dated < offers.length || !offers.length) missing.push(`when apartments are available${dated ? ` for ${offers.length - dated} lease${offers.length - dated === 1 ? "" : "s"}` : ""}`);
  }
  const utilities = [...new Set([...(listing?.utilities_included ?? []), ...flyers.flatMap((f) => f.utilities ?? [])])];
  if (utilities.length) known.push(`utilities included in rent: ${utilities.join(", ")}`);
  else missing.push("which utilities, if any, the rent includes");
  if (flyers.length) known.push(`a "what's included" or fee flyer was read (${flyers.map((f) => f.url).join(", ")})`);
  return { known, missing };
}

function unitsFromModel(listing) {
  return (listing?.units ?? []).map((u) => {
    // "unknown" stays unknown (null), so a sync never flips a lease the
    // landlord states per person to a whole-unit rent at the same number.
    const perPerson = u.rentBasis === "per_person" ? true : u.rentBasis === "total" ? false : null;
    const apartments = (u.apartments ?? []).map((a) => String(a).trim()).filter(Boolean);
    const rents = (u.apartmentRents ?? []).length === apartments.length ? u.apartmentRents : null;
    const dates = (u.apartmentDates ?? []).length === apartments.length ? u.apartmentDates : null;
    // "now" is a stated fact; null is the site saying nothing.
    const saysNow = (d) => typeof d === "string" && /^(now|immediately|today|available now)$/i.test(d.trim());
    // A per-apartment rent is that apartment's price; a plan's own figure can be a "starting at".
    const offers = apartments.length
      ? apartments.map((a, i) => ({
          rent: rents ? rents[i] : u.rent,
          rentIsPerPerson: perPerson,
          rentIsExact: rents ? true : u.rentIsExact !== false,
          leaseTermMonths: u.leaseTermMonths ?? [],
          availableFrom: dates ? dates[i] : u.availableFrom,
          availableNow: saysNow(dates ? dates[i] : u.availableFrom),
          apartments: [a],
        }))
      : [{ rent: u.rent, rentIsPerPerson: perPerson, rentIsExact: u.rentIsExact !== false, leaseTermMonths: u.leaseTermMonths ?? [], availableFrom: u.availableFrom, availableNow: saysNow(u.availableFrom), apartments: [] }];
    return {
      name: u.name,
      bedrooms: u.bedrooms,
      bathrooms: u.bathrooms,
      area: u.area,
      floorPlanImageUrl: u.floorPlanImageUrl,
      available: u.available !== false,
      photos: [],
      offers: offers.filter((o) => o.rent != null || o.apartments.length),
      rentUnknown: u.rentBasis === "unknown" && u.rent != null,
      fromModel: true,
    };
  });
}

/*
 * The model's units fill the gaps in the reader's: bed and bath counts the
 * plan page did not print, matched by name and then by size.
 */
/*
 * One key for a floor plan's name across sources: SightMap says "Unit 04",
 * the portal "04", the website "Plan 04".
 */
// Word order does not matter: a leasing portal's "Highland - A3" is the
// website's "A3-Highland" (Mansions on the Plaza, 2026-11-11).
export const planKey = (s) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/\b(floor\s*plan|floorplan|plan|unit|the|apartment|apt)\b/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .sort()
    .join("");

/* Same layout: equal beds and baths, sizes within 2 sq ft. */
const sameLayout = (a, b) =>
  a.bedrooms != null && a.bedrooms === b.bedrooms && Number(a.bathrooms) === Number(b.bathrooms) && a.area && b.area && Math.abs(a.area - b.area) <= 2;

/* Equal beds and baths, sizes within 3%. */
const closeLayout = (a, b) =>
  a.bedrooms != null && a.bedrooms === b.bedrooms && Number(a.bathrooms) === Number(b.bathrooms) && a.area && b.area && Math.abs(a.area - b.area) / Math.max(a.area, b.area) <= 0.03;

/* The same set of prices on both, and at least one. */
function sameOfferings(a, b) {
  const set = (u) => [...new Set((u.offers ?? []).map((o) => o.rent).filter((n) => n != null))].sort((x, y) => x - y);
  const x = set(a);
  const y = set(b);
  return x.length > 0 && x.length === y.length && x.every((n, i) => n === y[i]);
}

/*
 * One entry per floor plan. Two entries with the same name (after "Unit",
 * "Plan" and punctuation are set aside) are one plan, their leases pooled.
 * Two with different names are different plans, even with the same beds,
 * baths and size: the Barton's Musial and Cassily are both 1 bed, 1 bath,
 * 750 sq ft, at different rents. Only when the two come from different
 * sources (a feed and the website, or two feeds), where one plan can be
 * listed under two names, does the model look at both (drawings included)
 * and decide. An entry with no name and the same layout is a duplicate.
 */
function mergeInto(twin, u) {
  const have = new Set(twin.offers.flatMap((o) => o.apartments ?? []));
  for (const o of u.offers ?? []) {
    const apts = o.apartments ?? [];
    if (apts.length ? apts.some((a) => !have.has(a)) : !twin.offers.some((t) => t.rent === o.rent)) twin.offers.push(o);
  }
  twin.floorPlanImageUrl ??= u.floorPlanImageUrl;
  if (!(twin.photos ?? []).length && (u.photos ?? []).length) twin.photos = u.photos;
  twin.available = twin.available !== false || u.available !== false;
}

// A daily sync asks no model whether two entries are one plan (Wyatt, 2026-11-20).
export const codeJudge = async () => ({ same: false, reason: "decided by code on a daily sync" });

export async function dedupeLayouts(units, { judge = judgeSamePlan } = {}) {
  const out = [];
  const src = (x) => x.source ?? "website";
  /*
   * Two named plans from two sources are one plan by price alone only when
   * the match is unique (PR 483 review): exactly one entry on the other
   * source fits, and it has not already taken in a plan from this source.
   * Two 4x4s at $725 on both sources stay four entries rather than two
   * wrong pairs; matching then pairs each with the listing's own units.
   */
  const priceTwin = (u, fits) => {
    const c = out.filter((o) => planKey(o.name) && src(o) !== src(u) && fits(o, u) && sameOfferings(o, u));
    if (c.length !== 1 || (c[0].absorbed ?? []).includes(src(u))) return null;
    const rivals = units.filter((x) => x !== u && planKey(x.name) && src(x) === src(u) && fits(c[0], x) && sameOfferings(c[0], x));
    return rivals.length ? null : c[0];
  };
  for (const u of units) {
    const named = planKey(u.name);
    let twin = named ? out.find((o) => planKey(o.name) === named) : null;
    if (!twin) {
      for (const o of out.filter((x) => sameLayout(x, u))) {
        if (!named || !planKey(o.name)) {
          twin = o;
          break;
        }
        if ((o.source ?? "website") === (u.source ?? "website")) continue;
        // Same layout and the same prices from two sources: one plan, by code, when no other plan fits as well.
        if (sameOfferings(o, u)) {
          if (priceTwin(u, sameLayout) !== o) continue;
          twin = o;
          break;
        }
        const verdict = await judge(o, u);
        console.log(`[source-import] same plan? "${o.name}" (${o.source ?? "website"}) and "${u.name}" (${u.source ?? "website"}): ${verdict.same ? "yes" : "no"}, ${verdict.reason}`);
        if (verdict.same) {
          twin = o;
          break;
        }
      }
    }
    // Two sources, two names, the same layout (within 3%) and the same prices:
    // one plan under two names (Wyatt, 2026-11-24).
    if (!twin && named) twin = priceTwin(u, closeLayout);
    if (twin) {
      if (src(twin) !== src(u)) twin.absorbed = [...new Set([...(twin.absorbed ?? []), src(u)])];
      const keep = naturalName(twin.name, u.name);
      mergeInto(twin, u);
      // The name not kept stays with the plan, so a listing that already
      // has the plan under that name still pairs with it (PR 483 review).
      const dropped = [twin.name, u.name, ...(u.aka ?? [])].filter((n) => n && planKey(n) !== planKey(keep));
      if (dropped.length) twin.aka = [...new Set([...(twin.aka ?? []), ...dropped])];
      twin.name = keep;
    } else out.push(u);
  }
  for (const o of out) delete o.absorbed;
  return out;
}

async function fillFromModel(readerUnits, modelUnits) {
  const norm = planKey;
  const used = new Set();
  for (const ru of readerUnits) {
    const i = modelUnits.findIndex(
      (mu, n) =>
        !used.has(n) &&
        (ru.name && mu.name ? norm(ru.name) === norm(mu.name) : !!(ru.area && mu.area && Math.abs(ru.area - mu.area) <= 2))
    );
    if (i < 0) continue;
    used.add(i);
    const mu = modelUnits[i];
    ru.bedrooms ??= mu.bedrooms;
    ru.bathrooms ??= mu.bathrooms;
    ru.area ??= mu.area;
    ru.floorPlanImageUrl ??= mu.floorPlanImageUrl;
    if (!ru.offers.length && mu.offers.length) ru.offers = mu.offers;
    // Lease lengths and dates the plan page did not carry but the site's text
    // did (an FAQ, a pricing page): lent to every offer still missing them.
    const terms = mu.offers.find((o) => (o.leaseTermMonths ?? []).length)?.leaseTermMonths ?? [];
    const date = mu.offers.find((o) => o.availableFrom)?.availableFrom ?? null;
    for (const o of ru.offers) {
      if (!(o.leaseTermMonths ?? []).length && terms.length) o.leaseTermMonths = terms;
      if (!o.availableFrom && date && !o.apartments?.length) o.availableFrom = date;
    }
  }
  /*
   * Plans the website shows that no feed carried: a plan with nothing free
   * right now ("Call for details", a waitlist) is missing from a feed of
   * available apartments but is still a floor plan of the building.
   */
  const extra = modelUnits.filter((mu, n) => !used.has(n)).map((mu) => ({ ...mu, source: "the website's text" }));
  return dedupeLayouts([...readerUnits, ...extra]);
}

// ---------------------------------------------------------------- discovery

/*
 * What the pasted URL is. Returns one of:
 *   { kind: "pms", pms }
 *   { kind: "error", code, status, message }
 *   { kind: "properties", sourceUrl, properties: [{ name, address, url, kind }] }
 *   { kind: "property", sourceUrl, snapshot, properties }
 */
export function discoverSite(args) {
  // The picker's own counters, with a lower render ceiling than a building.
  return readCounters.run({ render: {}, cache: {}, cap: Number(process.env.IMPORT_PICKER_RENDER_CAP) > 0 ? Number(process.env.IMPORT_PICKER_RENDER_CAP) : 20 }, () => discoverSiteInner(args));
}

async function discoverSiteInner({ url: rawUrl, skipPmsSteer = false, readSingle = false, onStep = () => {} }) {
  const pastedUrl = withScheme(rawUrl.trim());
  const pastedPortal = detectPmsPortal(pastedUrl);
  if (!skipPmsSteer && pastedPortal && SYNCABLE_PMS.has(pastedPortal)) {
    return { kind: "pms", pms: pastedPortal };
  }

  onStep("Reading your website");
  const crawl = new Crawl();
  let main;
  try {
    main = await fetchMain(pastedUrl);
  } catch (err) {
    if (err instanceof DraftFetchError) return { kind: "error", code: err.code };
    throw err;
  }
  crawl.add(main);

  /*
   * A G5-hosted site names its company and building in the page. The
   * inventory service lists every building the company has, with addresses
   * and each one's own website, which beats rendering a location-finder
   * widget and asking a model to read the cards. A building's own site is
   * one property; the corporate site (whose "location" is the head office,
   * absent from the list) is the list.
   */
  if (G5_HINT_RE.test(main.html)) {
    const { client, location } = findG5Urns(main.html);
    const locations = client ? await fetchG5Locations(client) : null;
    if (locations?.length) {
      const own = location ? locations.find((l) => l.g5LocationUrn === location) : null;
      if (own) {
        onStep("Reading the property");
        return { kind: "single", sourceUrl: main.finalUrl, property: { ...own, url: main.finalUrl }, properties: [] };
      }
      console.log(`[source-import] g5: ${locations.length} buildings for ${client}`);
      return { kind: "properties", sourceUrl: main.finalUrl, properties: locations.map((l) => ({ name: l.name, address: l.address, url: l.url, kind: "property" })) };
    }
  }

  /*
   * A property list embedded as JSON (Mac's search page): every building
   * with its address and coordinates, nearest to campus first. The
   * homepage usually hides this behind a "Search Apartments" link, so that
   * link is tried too.
   */
  {
    let embedded = parseEmbeddedProperties(main.html, main.finalUrl);
    if (!embedded) {
      const inv = crawl.links.find((l) => l.internal && l.url !== main.finalUrl && (INVENTORY_LINK_RE.test(`${l.text} ${l.url}`) || /\/search\b/i.test(l.url)));
      const page = inv ? await crawl.follow(inv.url) : null;
      if (page) embedded = parseEmbeddedProperties(page.html, page.finalUrl);
    }
    if (embedded?.length) {
      console.log(`[source-import] embedded property list: ${embedded.length} buildings (nearest ${embedded[0].name}, ${embedded[0].distanceKm ?? "?"} km)`);
      // distanceKm rides along: the picker places a building by it when it has one.
      return { kind: "properties", sourceUrl: main.finalUrl, properties: embedded };
    }
  }

  const linkedPortal = detectPmsPortal(main.finalUrl, main.html);
  if (linkedPortal && (skipPmsSteer || !SYNCABLE_PMS.has(linkedPortal)) && crawl.pages[0].text.length < 3000) {
    const rendered = await tryRenderPage(main.finalUrl);
    if (rendered && htmlToText(rendered.html).length > crawl.pages[0].text.length) {
      main = rendered;
      crawl.replaceMain(main);
    }
  }

  /*
   * A page whose list of buildings is drawn by a script after load: Mills'
   * "Our Properties" is 616 characters of footer until a location finder has
   * fetched its data, then 5,000 characters naming every building with its
   * address and its own website. One waited render, only when the quick
   * reads came back this thin.
   */
  if (crawl.pages[0].text.length < 1500) {
    const waited = await renderPageWaited(main.finalUrl);
    if (waited && htmlToText(waited.html).length > crawl.pages[0].text.length * 1.5) {
      console.log(`[source-import] waited render of ${main.finalUrl}: ${htmlToText(waited.html).length} chars`);
      main = waited;
      crawl.replaceMain(main);
    }
  }

  // A thin marketing shell: follow up to two links that look like listings.
  if (crawl.pages[0].text.length < THIN_TEXT_CHARS) {
    const followUrls = crawl.links.filter((l) => LISTINGS_LINK_RE.test(`${l.url} ${l.text}`) && l.url !== main.finalUrl).slice(0, 2);
    for (const l of followUrls) await crawl.follow(l.url);
  }

  const portalResponse = () => {
    if (!linkedPortal) return null;
    if (!skipPmsSteer && SYNCABLE_PMS.has(linkedPortal)) return { kind: "pms", pms: linkedPortal };
    return {
      kind: "error",
      code: "pms_widget",
      message: `Your listings appear to live inside ${PMS_DISPLAY[linkedPortal] ?? "your property-management system"}, which we can't read from your website. You can still fill out the form manually.`,
    };
  };

  if (crawl.textLength() < 200) {
    return portalResponse() ?? { kind: "error", code: "no_text" };
  }

  onStep("Finding your properties");
  const portalPage = isListingPortal(main.finalUrl);
  const brandName = extractSiteBrand(main.html);
  let { draft } = await readWithModel({
    pages: crawl.pages,
    images: crawl.images(60),
    links: portalPage ? [] : crawl.links,
    targetProperty: null,
    brandName,
    discover: true,
  });

  const draftEmpty = (d) => !d || (!d.listing && (d.properties ?? []).length === 0);
  // Nothing on an un-rendered page: the content only exists after JS runs.
  if (draftEmpty(draft)) {
    const rendered = await tryRenderPage(main.finalUrl);
    if (rendered && htmlToText(rendered.html).length > crawl.pages[0].text.length) {
      main = rendered;
      crawl.replaceMain(main);
      ({ draft } = await readWithModel({ pages: crawl.pages, images: crawl.images(60), links: crawl.links, targetProperty: null, brandName, discover: true }));
    }
  }
  // Still nothing, but the page points at the site's inventory: follow it once.
  if (draftEmpty(draft)) {
    const onward = inventoryGroups(crawl.links, [], main.finalUrl)[0];
    if (onward && (await crawl.follow(onward.url))) {
      ({ draft } = await readWithModel({ pages: crawl.pages, images: crawl.images(60), links: crawl.links, targetProperty: null, brandName, discover: true }));
    }
  }
  if (!draft) return portalResponse() ?? { kind: "error", code: "unreadable" };

  const properties = portalPage ? [] : (draft.properties ?? []).filter((p) => p.kind !== "group" || p.url);
  if (draft.listing) {
    const looksLikeUrl = (t) => /^(https?:\/\/|www\.)|\.(com|org|net|co)\b/i.test(String(t ?? ""));
    const title = draft.listing.title && !looksLikeUrl(draft.listing.title) ? draft.listing.title : null;
    // A building's own site names the building in its brand ("Everly on the
    // Loop"); an address-shaped title is the model falling back.
    const brand = extractSiteBrand(main.html);
    const addressLike = (t) => /^\s*\d+\s+\S/.test(String(t ?? ""));
    const name = title && !addressLike(title) ? title : brand && !looksLikeUrl(brand) ? brand : title ?? draft.listing.address ?? pastedUrl;
    const single = { name, address: draft.listing.address ?? "", url: main.finalUrl, kind: "property" };
    const split = splitAddressRange(single);
    if (split.length > 1) return { kind: "properties", sourceUrl: main.finalUrl, properties: [...split, ...properties] };
    // The picker only needs to know it is one property; the job reads it.
    if (!readSingle) return { kind: "single", sourceUrl: main.finalUrl, property: single, properties };
    // One property on the page: read it fully.
    const snapshot = await readProperty({
      pastedUrl,
      target: { name: draft.listing.title ?? draft.listing.address ?? pastedUrl, address: draft.listing.address ?? "", url: main.finalUrl, levelUrl: null },
      onStep,
      _crawl: crawl,
      _brandName: brandName,
      _modelDraft: draft.listing,
    });
    return { kind: "property", sourceUrl: main.finalUrl, snapshot, properties };
  }
  if (!properties.length) {
    if (portalPage) return { kind: "error", code: "portal_gone", site: hostOf(main.finalUrl).replace(/^www\./, "") };
    return portalResponse() ?? { kind: "error", code: "no_properties" };
  }
  const expanded = properties.flatMap((p) => (p.kind === "group" ? [p] : splitAddressRange(p)));
  return {
    kind: "properties",
    sourceUrl: main.finalUrl,
    properties: [...expanded, ...inventoryGroups(crawl.links, expanded, main.finalUrl)],
  };
}

// ---------------------------------------------------------------- property

/*
 * One property, read as far as the site allows. `target` is what the picker
 * (or the monitor) knows: { name, address, url, levelUrl }. url is the
 * property's own page when there is one; levelUrl is the company page it was
 * listed on, which is where we start when there is no url.
 *
 * onStep(text) is called as the read moves, for the workspace's progress line.
 */
export function readProperty(args) {
  // Its own credit counters, whatever else runs beside it.
  return readCounters.run({ render: {}, cache: {} }, () => readPropertyInner(args));
}

/*
 * allowUrl: the only pages the read may open (the sync passes the sites the
 * landlord gave us, lib/sourceSync/givenSites.js); refused ones are listed
 * in trace.refused.
 *
 * onlyThisPage: a unit's own page (listing_unit_pages). The landlord told us
 * where that unit's data lives, so nothing else is opened: no own-site hop,
 * no floor plan index, no per-apartment pages, no exploring for gaps.
 */
async function readPropertyInner({ pastedUrl: rawPasted, target, onStep = () => {}, knownPortal = null, onlyThisPage = false, allowUrl = null, deep = false, deadline = null, stopWhenPending = false, daily = false, recipeFor = null, skipUrls = null, _crawl = null, _brandName = null, _modelDraft = null }) {
  const pastedUrl = withScheme(String(rawPasted ?? target.levelUrl ?? target.url).trim());
  const startUrl = withScheme(String(target.levelUrl ?? pastedUrl).trim());
  const notes = [];
  // A server function lives five minutes: the read keeps to the time it was
  // given (deadline, set by the sync), exploring less and walking a portal
  // on the next run rather than running out of time.
  const timeLeft = () => (deadline ? deadline - Date.now() : Infinity);
  const crawl = _crawl ?? new Crawl({ allowUrl, name: target?.name ?? null });
  let main = crawl.fetched[0] ?? null;
  let modelCost = 0;

  if (!main) {
    onStep("Reading your website");
    main = await fetchMain(startUrl); // throws DraftFetchError
    // The given page now redirects to another site: the team decides whether
    // that site is the landlord's, the sync does not follow it on its own.
    if (allowUrl && !allowUrl(main.finalUrl)) throw new DraftFetchError("redirected_off_site");
    crawl.add(main);
  }
  const brandName = _brandName ?? extractSiteBrand(main.html);
  // A landlord's list of open apartments, or a Zillow unit page: read by its
  // own reader below, with nothing else on the site opened first.
  const ownReaderPage = isPublishedDoc(main.finalUrl) || isZillowUnitPage(main.finalUrl) || isAppfolioListings(main.finalUrl);

  // The property's own page, then its own website if the company page only
  // points at it (Keeley's buildings each have one), then its floor plans.
  let propPage = main;
  let floorPlanIndex = null;
  let targetUrl = target.url ? resolveTargetUrl(target.url, pastedUrl, main.finalUrl, crawl.links) : null;
  /*
   * A building's own website that the company page never links to in plain
   * HTML (the inventory feed named it, or a widget would have). It is still
   * worth opening, on one condition: the page has to name the property.
   * That is what keeps a mis-resolved link from importing the wrong building.
   */
  let unverified = null;
  if (!targetUrl && target.url) {
    const url = normalizeLinkUrl(target.url, main.finalUrl);
    if (url && !isListingPortal(url) && !detectPmsPortal(url) && !isNeverSourceUrl(url)) unverified = url;
  }
  console.log(`[source-import] ${target.name}: start ${startUrl}, target ${targetUrl ?? unverified ?? "(none)"}${unverified ? " (unlinked, will verify)" : ""}`);
  if (!ownReaderPage && (targetUrl ?? unverified) && (targetUrl ?? unverified) !== main.finalUrl) {
    onStep(`Opening ${target.name}`);
    const page = await crawl.follow(targetUrl ?? unverified);
    if (page && unverified) {
      const text = htmlToText(page.html).toLowerCase();
      const words = String(target.name ?? "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !["apartments", "apartment", "the", "and"].includes(w));
      const number = String(target.address ?? "").match(/^\s*(\d{2,6})\b/)?.[1];
      const named = (words.length && words.filter((w) => text.includes(w)).length >= Math.min(2, words.length)) || (number && text.includes(number));
      if (named) targetUrl = unverified;
      else console.log(`[source-import] ${target.name}: ${unverified} does not name the property, ignored`);
    }
    if (page && targetUrl) propPage = page;
    else if (!page) console.log(`[source-import] ${target.name}: could not open ${targetUrl ?? unverified}`);
  }
  if (propPage && !onlyThisPage && !ownReaderPage) {
    const ownSite = findPropertyOwnSite(crawl.structureOf(propPage), propPage.finalUrl, target.name);
    if (ownSite) {
      const ownPage = await crawl.follow(ownSite);
      if (ownPage && htmlToText(ownPage.html).length > 300) {
        console.log(`[source-import] ${target.name}: following its own site ${hostOf(ownPage.finalUrl)}`);
        propPage = ownPage;
      }
    }
    const fp = extractAllLinks(crawl.structureOf(propPage), propPage.finalUrl, LINK_CAP).find(
      (l) => l.internal && l.url !== propPage.finalUrl && FLOORPLAN_LINK_RE.test(`${l.text} ${l.url}`)
    );
    if (fp) {
      onStep("Reading floor plans");
      floorPlanIndex = await crawl.follow(fp.url) ?? crawl.fetched.find((f) => f.finalUrl === fp.url) ?? null;
    }
    console.log(
      `[source-import] ${target.name}: property page ${propPage.finalUrl} (${htmlToText(propPage.html).length} chars), ` +
        `floor plans ${floorPlanIndex ? floorPlanIndex.finalUrl : fp ? `link ${fp.url} failed` : "no link found"}`
    );
    // Which other pages to open (FAQ, fees, availability, a leasing
    // portal) is the model's choice, made below once the readers have said
    // what they found (explore()).
  }

  // A small landlord's page per apartment, only the ones carrying this
  // property's street number when a number is known.
  if (!onlyThisPage && !ownReaderPage && (!targetUrl || targetUrl === main.finalUrl)) {
    const readable = (l) => {
      try {
        return `${l.text} ${decodeURIComponent(l.url)}`;
      } catch {
        return `${l.text} ${l.url}`;
      }
    };
    let unitLinks = crawl.links.filter((l) => l.internal && !crawl.has(l.url) && UNIT_PAGE_LINK_RE.test(readable(l)));
    const number = `${target.address ?? ""} ${target.name ?? ""}`.match(/\b\d{2,6}\b/)?.[0];
    if (number) unitLinks = unitLinks.filter((l) => new RegExp(`\\b${number}\\b`).test(readable(l)));
    if (unitLinks.length) onStep("Reading unit pages");
    for (const l of unitLinks.slice(0, UNIT_PAGE_CAP)) await crawl.follow(l.url);
  }

  // ---- deterministic readers, in order of fidelity
  let platform = "generic";
  let readerUnits = [];
  let confidence = "low";
  // A feed or portal lists every plan; a reader that stopped short does not.
  let readerComplete = true;

  /*
   * 0z. A Zillow rental page, read from its page data (readers/zillow.js).
   * Code reads it every day, so a landlord who reprices on Zillow daily is
   * kept current. A bot check says nothing about the unit and fails the read
   * (the sync leaves the unit as it is); an apartment off the market is a
   * unit the landlord has let.
   */
  let zillowRead = null;
  if (isZillowUnitPage(main.finalUrl) || isZillowUnitPage(startUrl)) {
    zillowRead = parseZillowListing(main.html, { url: main.finalUrl });
    if (zillowRead.status === "blocked") throw new DraftFetchError("bot_check");
    if (zillowRead.status === "unreadable" && daily) throw new DraftFetchError("unreadable_page");
    if (zillowRead.unit) {
      platform = "zillow";
      readerUnits = [zillowRead.unit];
      confidence = "high";
      console.log(`[source-import] ${target.name}: zillow page ${zillowRead.status}${zillowRead.unit.offers[0] ? `, $${zillowRead.unit.offers[0].rent}` : ""}`);
    }
  }

  /*
   * 0a. An AppFolio vacancy page (<account>.appfolio.com/listings,
   * readers/appfolio.js): the company's open apartments in plain HTML, kept
   * to the ones at this listing's address. Its own site loads the same list
   * by script, which a read never saw (Ben, 2026-12-09).
   */
  if (!readerUnits.length && isAppfolioListings(main.finalUrl)) {
    const items = parseAppfolioListings(main.html, { pageUrl: main.finalUrl });
    readerUnits = appfolioUnitsAt(items, target.address);
    platform = "appfolio";
    // The page lists every apartment the company has open: a read of it is the whole list.
    confidence = items.length ? "high" : "low";
    readerComplete = items.length > 0;
    console.log(`[source-import] ${target.name}: appfolio list has ${items.length} apartment(s), ${readerUnits.length} at this address`);
    /*
     * Read by code alone, every day and on the weekly read. The page is the
     * company's whole list, so on the weekly read an apartment not on it is
     * let; a daily read leaves that to the weekly one (Wyatt, 2026-11-25).
     * A list that held apartments, none of them here, is a real read, not an
     * empty one (sync.js does not retry it).
     */
    if (items.length) {
      const snapshot = makeSnapshot({ sourceUrl: main.finalUrl, indexUrl: null, platform: "appfolio", confidence: "high", unitListComplete: !daily, property: { name: target.name ?? null, address: target.address ?? null }, units: readerUnits, notes: [] });
      snapshot.trace = { pages: [{ url: main.finalUrl }], refused: crawl.refused, reader: "appfolio", codeOnly: true };
      snapshot.evidence = collectEvidence([{ url: main.finalUrl, text: htmlToText(main.html) }], snapshot.units, target.address ?? null);
      snapshot.listRead = true;
      return snapshot;
    }
  }

  /*
   * 0i. The landlord's own list of open apartments (a published Google Doc,
   * readers/linkIndex.js): each link at this listing's address is one
   * apartment's Zillow page, read by code. Pages the listing already has as
   * a unit's own page are left to that page (mergeUnitPages), so each is
   * read once. The links are the landlord's own, so they are read even
   * though the sync otherwise keeps to the sites the landlord gave us.
   */
  let indexDoc = null;
  if (!readerUnits.length && isPublishedDoc(main.finalUrl)) {
    const links = linksAtAddress(zillowLinksIn(main.html), target.address);
    const skip = new Set((skipUrls ?? []).map((u) => cleanZillowUrl(u)).filter(Boolean));
    indexDoc = { url: main.finalUrl, links: links.map((l) => l.url), read: [], failed: [] };
    for (const l of links) {
      if (skip.has(l.url)) continue;
      if (timeLeft() < 60000) break;
      onStep("Reading an apartment's Zillow page");
      try {
        const page = await renderPage(l.url, { waitMs: 2000, raw: true });
        const z = parseZillowListing(page?.html, { url: l.url });
        if (!z.unit || z.status !== "for_rent") {
          indexDoc.failed.push({ url: l.url, status: page?.html ? z.status : "unreachable" });
          continue;
        }
        indexDoc.read.push(l.url);
        readerUnits.push({ ...z.unit, name: z.unit.name ?? unitNameFromLinkText(l.text, target.address), zillowUrl: l.url, evidenceText: [z.property?.factsLine, z.property?.description].filter(Boolean).join("\n\n"), source: "the landlord's list of open apartments" });
      } catch (err) {
        indexDoc.failed.push({ url: l.url, status: err?.code ?? "failed" });
      }
    }
    platform = "link-index";
    // Read by code; what is not on the list is left to each unit's own page.
    confidence = "high";
    readerComplete = !indexDoc.failed.length;
    console.log(`[source-import] ${target.name}: landlord's list has ${links.length} apartment(s) here, ${indexDoc.read.length} read, ${links.length - indexDoc.read.length - indexDoc.failed.length} left to their unit pages, ${indexDoc.failed.length} not read`);
  }
  /*
   * The list is read by code alone, every day and on the weekly read: it is
   * a list of links, with nothing for the model to read about the building
   * (and every other building of the landlord's on it).
   */
  if (indexDoc) {
    const snapshot = makeSnapshot({
      sourceUrl: main.finalUrl,
      indexUrl: null,
      platform: "link-index",
      confidence: "high",
      // What is not on the list is decided by each unit's own page, not by its absence here.
      unitListComplete: false,
      property: { name: target.name ?? null, address: target.address ?? null },
      units: readerUnits,
      notes: [],
    });
    snapshot.trace = { pages: crawl.fetched.map((f) => ({ url: f.finalUrl })), refused: crawl.refused, reader: "link-index", codeOnly: true };
    snapshot.evidence = collectEvidence([], snapshot.units, target.address ?? null);
    // Each apartment's own Zillow page, as its evidence: Jev checks lease facts read from its text.
    snapshot.evidence.units ??= {};
    for (const u of readerUnits) if (u.evidenceText) snapshot.evidence.units[unitKey(u)] = { url: u.zillowUrl, text: u.evidenceText.slice(0, 4000) };
    snapshot.indexDoc = indexDoc;
    // Each new apartment's Zillow page, by unit key, so the sync can make it that unit's own page.
    snapshot.indexDoc.pageByKey = Object.fromEntries(readerUnits.filter((u) => u.zillowUrl).map((u) => [unitKey(u), u.zillowUrl]));
    return snapshot;
  }

  // 0. G5 inventory service (Mills and other G5-hosted estates).
  let g5Concessions = [];
  {
    // The building's pages were fetched after the company's, so try the
    // URNs from the last page back: the corporate site names the head
    // office, which has no floor plans, and must not win over the building.
    const urns = [...new Set([...crawl.fetched].reverse().map((f) => (G5_HINT_RE.test(f.html) ? findG5Urns(f.html).location : null)).filter(Boolean))];
    for (const location of urns) {
      onStep("Reading live availability");
      const inv = await fetchG5Inventory(location, { vlsHost: crawl.fetched.map((f) => f.html?.match(/"vlsHost"\s*:\s*"(https?:[^"]+)"/)?.[1]).find(Boolean) });
      if (!inv) continue;
      {
        platform = "g5";
        readerUnits = inv.units.map((u) => ({ ...u, source: "the G5 feed" }));
        g5Concessions = inv.concessions;
        notes.push(...inv.notes);
        confidence = "high";
        console.log(`[source-import] g5 inventory ${location}: ${inv.units.length} plans, ${inv.apartments} apartments`);
        break;
      }
    }
  }

  // 1. SightMap feed (RealPage estates).
  if (!readerUnits.length) {
    let token = null;
    for (const f of crawl.fetched) {
      token = findSightmapEmbed(f.html);
      if (token) break;
    }
    if (!token) {
      const candidate = crawl.fetched.find((f) => SIGHTMAP_HINT_RE.test(f.html));
      if (candidate) {
        onStep("Reading live availability");
        const waited = await renderPageWaited(candidate.finalUrl);
        token = waited ? findSightmapEmbed(waited.html) : null;
      }
    }
    if (token) {
      onStep("Reading live availability");
      const inv = await fetchSightmapInventory(token);
      if (inv?.units?.length) {
        platform = "sightmap";
        readerUnits = unitsFromSightmap(inv).map((u) => ({ ...u, source: "the SightMap feed" }));
        confidence = "high";
        console.log(`[source-import] sightmap: ${inv.units.length} apartments on ${readerUnits.length} plans`);
      }
    }
  }

  // 2. A floor plan feed embedded in the page (Mac's Storyblok site).
  let embeddedConcessions = [];
  if (!readerUnits.length) {
    for (const f of crawl.fetched) {
      if (!EMBEDDED_HINT_RE.test(f.html)) continue;
      const parsed = parseEmbeddedFloorPlans(f.html);
      if (!parsed) continue;
      platform = "rentcafe-embedded";
      readerUnits = parsed.units.map((u) => ({ ...u, source: "the floor plan data in the page" }));
      embeddedConcessions = parsed.concessions;
      notes.push(...parsed.notes);
      confidence = "high";
      console.log(`[source-import] embedded floor plans on ${f.finalUrl}: ${parsed.units.length} plans`);
      break;
    }
  }

  // 2b. The SecureCafe leasing portal behind a RentCafe site: every apartment
  // with its price, date and special, and the lease terms behind each. It
  // outranks the embedded feed for offers; the feed keeps the diagrams,
  // photos and sizes for the plans it also knows.
  let learned = null;
  {
    const portal = crawl.fetched.map((f) => findSecureCafe(f.html)).find(Boolean);
    if (portal) {
      const sc = await readSecureCafe(portal, { known: knownPortal?.propertyId === portal.propertyId ? knownPortal : null, onStep });
      if (sc?.units?.length) {
        const norm = planKey;
        const byName = new Map(readerUnits.map((u) => [norm(u.name), u]));
        for (const u of sc.units) {
          const e = byName.get(norm(u.name));
          if (!e) continue;
          u.floorPlanImageUrl ??= e.floorPlanImageUrl;
          u.area ??= e.area;
          u.bedrooms ??= e.bedrooms;
          u.bathrooms ??= e.bathrooms;
          if (!(u.photos ?? []).length) u.photos = e.photos ?? [];
        }
        platform = readerUnits.length ? `${platform}+securecafe` : "securecafe";
        // The portal's apartments win where both list them; plans and
        // apartments only another reader found (SightMap, the website's own
        // feed) are kept, not dropped.
        readerUnits = await dedupeLayouts([...sc.units.map((u) => ({ ...u, source: "the leasing portal" })), ...readerUnits], daily ? { judge: codeJudge } : {});
        embeddedConcessions = [...new Set([...embeddedConcessions, ...sc.concessions])];
        notes.push(...sc.notes);
        confidence = "high";
        learned = sc.learned;
        console.log(`[source-import] securecafe ${portal.host}/${portal.slug}: ${sc.units.length} plans, ${sc.apartments} apartments, ${sc.quoted} quoted, ${sc.reused} reused from the last read`);
      }
    }
  }

  // 2c. A leasing portal walked like a renter would (readers/portals.js:
  // RealPage behind Apartments247 sites so far): every apartment, priced for
  // each lease length the landlord sells. The marketing site shows one rent
  // range per apartment; only the portal says which length costs what. Its
  // link is often added by script, so a page that hints at the portal gets
  // the pages that state it plainly (RealPage: the site's /application/).
  //
  // The portal's link is often only on a page the explorer opens later (the
  // site's application or FAQ page: Mansions on the Plaza, 2026-11-11), so
  // this runs again after each round of exploring, until a portal is tried.
  let portalMissed = false;
  let portalPending = false;
  // Why a portal that was found and walked gave no apartments, for the team.
  let portalUnread = null;
  // Whether that left the listing's prices alone (the website read is then
  // held), or the website's own prices were read in their place.
  let portalUnreadKept = false;
  let walkedKind = null;
  const tryWalkedPortals = async () => {
    if (learned || walkedKind) return false;
    for (const def of WALKED_PORTALS) {
      const known = knownPortal?.kind === def.kind ? knownPortal : null;
      let portal = crawl.fetched.map((f) => def.find(f.html)).find(Boolean) ?? def.find(crawl.links.map((l) => l.url).join("\n")) ?? null;
      let linked = !!portal;
      if (!portal && !known && crawl.fetched.some((f) => def.hintRe.test(f.html))) {
        for (const url of def.extraPages(main.finalUrl)) {
          const page = await crawl.follow(url).catch(() => null);
          portal = page ? def.find(page.html) : null;
          if (portal) break;
        }
        linked = !!portal;
      }
      portal ??= known ? def.fromKnown(known) : null;
      if (!portal) continue;
      walkedKind = def.kind;
      const runMs = Math.min(PORTAL_RUN_MS, timeLeft() - 50000);
      if (runMs < MIN_PORTAL_RUN_MS) {
        // Found with too little time left to walk it: remembered, and the
        // next read walks it first. Nothing is applied from this one.
        const target = await def.resolve(portal, known).catch(() => null);
        learned = { kind: def.kind, ...(target?.learned ?? {}), progress: null };
        portalMissed = true;
        portalPending = true;
        console.log(`[source-import] ${def.kind} portal found late; walked on the next read`);
        return true;
      }
      const rp = await walkPortal(def, portal, { known, linked, onStep, runMs });
      if (rp?.pending) {
        // The walk ran out of time with apartments still to price. What it
        // has is kept on the monitor and the next read carries on; until
        // then the listing keeps the prices it has.
        portalMissed = true;
        portalPending = true;
        learned = rp.learned;
        console.log(`[source-import] ${def.kind} portal: ${rp.quoted} of ${rp.apartments} apartments priced so far, to be continued`);
      } else if (rp?.units?.length) {
        const byName = new Map(readerUnits.map((u) => [planKey(u.name), u]));
        for (const u of rp.units) {
          const e = byName.get(planKey(u.name));
          if (!e) continue;
          u.floorPlanImageUrl ??= e.floorPlanImageUrl;
          u.area ??= e.area;
          u.bedrooms ??= e.bedrooms;
          u.bathrooms ??= e.bathrooms;
          if (!(u.photos ?? []).length) u.photos = e.photos ?? [];
        }
        platform = readerUnits.length ? `${platform}+${def.kind}` : def.kind;
        readerUnits = await dedupeLayouts([...rp.units.map((u) => ({ ...u, source: "the leasing portal" })), ...readerUnits], daily ? { judge: codeJudge } : {});
        notes.push(...rp.notes);
        // A walk the portal cut short is not the whole building: a sync
        // must not withdraw the apartments it never reached.
        confidence = rp.complete ? "high" : "low";
        portalMissed = !rp.complete;
        learned = rp.learned;
        console.log(`[source-import] ${def.kind} portal: ${rp.units.length} plans, ${rp.apartments} apartments, ${rp.quoted} priced by lease length${rp.complete ? "" : " (incomplete)"}`);
      } else if (known) {
        // The portal priced this building before and gave nothing today.
        // The marketing site alone would read as every lease withdrawn.
        portalMissed = true;
        notes.push("The leasing portal could not be read this time, so prices and lease lengths were not refreshed.");
      }
      if (rp?.reason || (!rp?.units?.length && !rp?.pending)) {
        // Said where the team sees it (the sync's summary), not only in the
        // logs: an outage on the portal's side once went unnoticed for days.
        // So is a portal that listed apartments and priced none of them.
        portalUnread = rp?.reason ?? "the leasing portal gave no apartments";
        portalUnreadKept = portalMissed;
        console.warn(`[source-import] ${target.name}: ${def.kind} portal read nothing: ${portalUnread}`);
      }
      return true;
    }
    return false;
  };
  /*
   * A sync whose portal walk is part way through stops here. Nothing in this
   * read would be applied (the sync keeps the listing as it is until the walk
   * is done), and reading the website on with the model would cost money and
   * eat the time the next walk needs: one Mansions on the Plaza run spent
   * over two minutes on it and hit the five minute limit (2026-11-17).
   */
  // A portal walked screen by screen (readers/portalWalk.js) is the
  // landlord's own price list: its weekly repricing is not churn.
  const portalFor = (p) => (p && isWalkedPortal(p) ? { ...p, walked: true } : p);
  const pendingSnapshot = () => {
    const snapshot = makeSnapshot({
      sourceUrl: propPage?.finalUrl ?? main.finalUrl,
      indexUrl: null,
      platform: walkedKind ?? "generic",
      confidence: "low",
      unitListComplete: false,
      property: { name: target.name ?? null, address: target.address ?? null },
      units: [],
      notes: [],
    });
    snapshot.trace = { pages: crawl.fetched.map((f) => ({ url: f.finalUrl })), refused: crawl.refused, stoppedForPortal: true };
    snapshot.portal = portalFor(learned);
    snapshot.portalPending = true;
    return snapshot;
  };
  // Look for a portal to walk; the snapshot to stop with when its walk is
  // part way through, or null to read on.
  const walkPortalsOrStop = async () => {
    await tryWalkedPortals();
    return stopWhenPending && portalPending ? pendingSnapshot() : null;
  };
  const stoppedAtStart = await walkPortalsOrStop();
  if (stoppedAtStart) return stoppedAtStart;

  // 3. Entrata floor plan cards.
  if (!readerUnits.length) {
    const page = crawl.fetched.find((f) => ENTRATA_HINT_RE.test(f.html) && parseEntrataFloorPlans(f.html, f.finalUrl));
    const parsed = page ? parseEntrataFloorPlans(page.html, page.finalUrl) : null;
    if (parsed) {
      platform = "entrata";
      readerUnits = parsed.units.map((u) => ({ ...u, source: "the floor plan data in the page" }));
      notes.push(...parsed.notes);
      confidence = "high";
      console.log(`[source-import] entrata: ${parsed.units.length} plans`);
    }
  }

  // 4. RentCafe-style floor plan pages, one level below the index.
  if (!readerUnits.length && floorPlanIndex) {
    const planUrls = findFloorPlanPages(crawl.structureOf(floorPlanIndex), floorPlanIndex.finalUrl);
    console.log(`[source-import] ${target.name}: ${planUrls.length} floor plan pages under ${floorPlanIndex.finalUrl}`);
    if (planUrls.length) {
      onStep(`Reading ${Math.min(planUrls.length, 16)} floor plan pages`);
      const chosen = chooseFloorPlansToRead(planUrls);
      if (chosen.length < planUrls.length) readerComplete = false;
      const result = await fetchFloorPlanUnits(chosen);
      if (result.plans.length) {
        platform = "rentcafe";
        readerUnits = unitsFromFloorPlans(result).map((u) => ({ ...u, source: "the floor plan pages" }));
        confidence = "high";
        if (result.termRange?.min) {
          notes.push(`This building quotes lease terms from ${result.termRange.min} to ${result.termRange.max} months and publishes one rate per apartment. Check the term before you publish.`);
        }
        console.log(`[source-import] floor plans: ${result.plans.length} plans, ${result.plans.reduce((n, p) => n + p.apartments.length, 0)} apartments`);
      }
    }
  }

  /*
   * The listing's recipe (recipe.js): when no platform reader read the units,
   * code replays how they were found last time. On a daily sync that is the
   * whole read: no model is called (Wyatt, 2026-11-20). A site with no
   * recipe, or whose recipe has stopped working, is read by the model once
   * below, and a new recipe is worked out from that read.
   */
  const pageTexts = () => crawl.fetched.map((f) => ({ url: f.finalUrl, text: htmlToText(f.html) }));
  const recipeInfo = { platformKey: null, used: null, usedId: null, version: null, found: 0, missing: [], added: [], broken: false, deepened: [], made: null, madeFrom: null, check: null };
  let recipeUnits = false;
  if (recipeFor) {
    recipeInfo.platformKey = detectPlatform(crawl.fetched.map((f) => ({ url: f.finalUrl, html: f.html })));
    const saved = await recipeFor(recipeInfo.platformKey);
    /*
     * A site code could not learn to read (prose, prices in pictures) is
     * marked so (kind "none"). The daily sync leaves it alone, with no model
     * call, and the weekly read keeps it current (Wyatt, 2026-11-20: the
     * daily sync uses no Haiku at all; one rebuild try is the exception).
     */
    if (daily && !readerUnits.length && saved?.listing?.recipe?.kind === "none") {
      const snapshot = makeSnapshot({ sourceUrl: propPage?.finalUrl ?? main.finalUrl, indexUrl: null, platform: "none", confidence: "low", unitListComplete: false, property: { name: target.name ?? null, address: target.address ?? null }, units: [], notes: [] });
      snapshot.trace = { pages: crawl.fetched.map((f) => ({ url: f.finalUrl })), refused: crawl.refused, reader: "none", codeOnly: true };
      snapshot.recipe = { ...recipeInfo, used: "listing", usedId: saved.listing.id, version: saved.listing.version };
      snapshot.dailySkipped = true;
      console.log(`[source-import] ${target.name}: no recipe can read this site; left for the weekly read`);
      return snapshot;
    }
    const usable = (row) => (row?.recipe?.kind && row.recipe.kind !== "none" ? row : null);
    // A platform's shared recipe is only for a listing with no recipe of its
    // own: one marked "none" is read by the model on the weekly read, so a
    // recipe of its own can be worked out again (PR 483 review).
    const pick = usable(saved?.listing) ? { scope: "listing", row: saved.listing } : !saved?.listing && usable(saved?.platform) ? { scope: "platform", row: saved.platform } : null;
    if (pick && !readerUnits.length) {
      const recipe = pick.row.recipe;
      // The pages the recipe reads, opened if this read has not reached them.
      const wanted = [
        ...(recipe.pages ?? []),
        ...crawl.links.filter((l) => { try { return (recipe.paths ?? []).includes(new URL(l.url).pathname.replace(/\/+$/, "") || "/"); } catch { return false; } }).map((l) => l.url),
      ];
      for (const url of [...new Set(wanted)].slice(0, 6)) {
        if (timeLeft() < 60000) break;
        if (!crawl.fetched.some((f) => f.finalUrl === url)) await crawl.follow(url);
      }
      const replay = replayRecipe(recipe, pageTexts(), { known: pick.scope === "listing" ? saved.knownNames ?? [] : [] });
      // Another building's recipe works here only if it finds most of this listing's own units.
      const platformMiss = pick.scope === "platform" && !platformRecipeFits(replay.units, saved.knownNames ?? []);
      Object.assign(recipeInfo, { used: pick.scope, usedId: pick.row.id, version: pick.row.version, found: replay.found, missing: replay.missing, added: replay.added, platformMiss, broken: recipeBroken(recipe, replay) || !replay.units.length || platformMiss, recentOk: pick.scope === "listing" && recentlyOk(pick.row) });
      if (!recipeInfo.broken) {
        // Digging deeper: pages that may hold a real price for a starting-at one.
        const picks = deeperLinks({ units: replay.units, links: crawl.links, visited: new Set(crawl.fetched.map((f) => f.finalUrl)), origin: (() => { try { return new URL(main.finalUrl).host; } catch { return null; } })(), max: 4 });
        const deeper = [];
        for (const pk of picks) {
          if (timeLeft() < 60000) break;
          const before = crawl.fetched.length;
          await crawl.follow(pk.url);
          if (crawl.fetched.length > before) {
            const f = crawl.fetched[crawl.fetched.length - 1];
            deeper.push({ url: f.finalUrl, text: htmlToText(f.html), forUnit: pk.unit });
          }
        }
        if (deeper.length) {
          const had = new Set(replay.units.filter((u) => (u.offers ?? []).some((o) => o.rentIsExact !== false)).map((u) => u.name));
          deepenUnits(replay.units, deeper);
          recipeInfo.deepened = replay.units.filter((u) => !had.has(u.name) && (u.offers ?? []).some((o) => o.rentIsExact !== false)).map((u) => u.name);
        }
        readerUnits = replay.units;
        recipeUnits = true;
        platform = replay.units.some((u) => u.readBy === "pattern") ? "pattern" : "recipe";
        confidence = "high";
        console.log(`[source-import] ${target.name}: recipe (${pick.scope} v${pick.row.version}) read ${replay.units.length} units, ${replay.added.length} new, ${replay.missing.length} not found, ${recipeInfo.deepened.length} priced by digging deeper`);
      } else {
        console.warn(`[source-import] ${target.name}: recipe (${pick.scope} v${pick.row.version}) no longer reads this site (${replay.found} of ${(recipe.names ?? []).length} units found); reading it again to rebuild`);
      }
    }
  }
  /*
   * A daily read with no recipe to try (a unit's own page) that code could
   * not read: left for the weekly read rather than asking the model (PR 483
   * review: unit pages were read by Haiku every day).
   */
  if (daily && !recipeFor && !readerUnits.length) {
    const snapshot = makeSnapshot({ sourceUrl: propPage?.finalUrl ?? main.finalUrl, indexUrl: null, platform: "none", confidence: "low", unitListComplete: false, property: { name: target.name ?? null, address: target.address ?? null }, units: [], notes: [] });
    snapshot.trace = { pages: crawl.fetched.map((f) => ({ url: f.finalUrl })), refused: crawl.refused, reader: "none", codeOnly: true };
    snapshot.dailySkipped = true;
    return snapshot;
  }
  // A daily sync whose units were read by code calls no model at all. Asked
  // each time: a leasing portal walked further down can fill the units in.
  const codeOnly = () => daily && readerUnits.length > 0;

  /*
   * Hunting for what is still missing. The readers (and, the second time,
   * the extraction) have read what they could; factsAbout says exactly
   * what is known and what is not, and the model picks which links to open
   * to find the rest. Twice at most, eight pages in all; a deep read (the
   * weekly one, or an admin's) goes much further into the site, the way the
   * portal readers do, before settling for "the site doesn't say".
   */
  const flyers = [];
  const MAX_EXPLORED = deep ? 24 : 8;
  const PER_HUNT = deep ? 12 : 4;
  let explored = onlyThisPage ? MAX_EXPLORED : 0;
  const exploredLog = [];
  const explore = async (unitsNow, listingNow) => {
    // Choosing pages is the model's job; a daily sync does not ask it.
    if (daily || explored >= MAX_EXPLORED || timeLeft() < 90000) return 0;
    const facts = factsAbout({ units: unitsNow, flyers, listing: listingNow, readerNotes: notes });
    if (!facts.missing.length) return 0;
    const visited = new Set(crawl.fetched.map((f) => f.finalUrl));
    const candidates = crawl.links
      .filter((l) => /^https?:/i.test(l.url) && !visited.has(l.url) && !SKIP_LINK_RE.test(l.url))
      .slice(0, 150);
    if (!candidates.length) return 0;
    onStep("Looking for what is still missing");
    const picks = await choosePagesToExplore({
      target: { name: target.name, address: target.address ?? null },
      known: facts.known,
      missing: facts.missing,
      visited: [...visited],
      links: candidates,
      max: Math.min(PER_HUNT, MAX_EXPLORED - explored),
    });
    modelCost += picks.cost;
    let added = 0;
    for (const p of picks.pages) {
      if (timeLeft() < 60000) break;
      const before = crawl.fetched.length;
      await crawl.follow(p.url);
      const opened = crawl.fetched.length > before;
      exploredLog.push({ url: p.url, lookingFor: p.lookingFor, opened });
      if (opened) {
        added += 1;
        explored += 1;
      }
    }
    console.log(`[source-import] ${target.name}: explored ${added} page(s) for ${facts.missing.join("; ")}: ${picks.pages.map((x) => x.url).join(", ") || "none chosen"}`);
    return added;
  };
  await explore(readerUnits, null);
  // A portal link found on a page the explorer just opened.
  const stoppedAfterExploring = await walkPortalsOrStop();
  if (stoppedAfterExploring) return stoppedAfterExploring;

  /*
   * "What's included" and fee-guide flyers: pictures, read by the model's
   * eyes. They are where student-housing sites keep utilities, lease lengths
   * and fees, so they are read before the extraction and handed to it.
   */
  const flyerSeen = new Set();
  const readFlyers = async () => {
    if (daily) return;
    for (const f of crawl.fetched) {
      for (const url of findFlyerCandidates(crawl.structureOf(f), f.finalUrl)) {
        if (flyerSeen.has(url) || flyers.length >= 2) continue;
        flyerSeen.add(url);
        onStep("Reading the fee guide");
        const flyer = await readInclusionsFlyer(url);
        if (flyer) flyers.push(flyer);
      }
    }
  };
  await readFlyers();
  const flyerSections = () => flyers.map((f) => `FLYER "what is included" (${f.url}):\n${f.text}`);

  // ---- the model: property fields, photos, and units only if nothing read them
  onStep("Filling in the details");
  let images = crawl.images();
  // A Zillow page's own gallery, not the neighbours shown around it.
  let zillowGallery = [];
  let zillowHost = false;
  try {
    zillowHost = ZILLOW_HOST_RE.test(new URL(main.finalUrl).hostname);
  } catch {
    zillowHost = false;
  }
  if (zillowHost) {
    const raw = main.zillowRaw ? main : await renderPage(main.finalUrl, { waitMs: 2000, raw: true });
    const gallery = parseZillowGallery(raw?.html);
    zillowGallery = gallery;
    if (gallery.length) {
      images = gallery.map((url, i) => ({ url, alt: `Photo ${i + 1} of this listing`, pages: [1] }));
      for (const im of images) crawl.imageMap.set(im.url, { alt: im.alt, pages: new Set([1]) });
      console.log(`[source-import] zillow gallery: ${gallery.length} photos of this listing`);
    }
  }
  const diagrams = new Set(readerUnits.map((u) => u.floorPlanImageUrl).filter(Boolean));
  let listing = _modelDraft;
  let modelUsed = null;
  let units = [];
  let runNotes = [];
  let modelUnitCount = 0;
  const extractAndFill = async (force = false) => {
    runNotes = [];
    if (codeOnly()) {
      // Two entries are one plan only by name or by an unnamed same layout: no model is asked.
      units = await dedupeLayouts(readerUnits, { judge: codeJudge });
      return;
    }
    if (force || !listing || (!readerUnits.length && !listing.units?.length)) {
      const read = await readWithModel({
        pages: crawl.pages,
        images: images.filter((im) => !diagrams.has(im.url)),
        links: isListingPortal(main.finalUrl) ? [] : crawl.links,
        targetProperty: { name: target.name, address: target.address ?? null },
        brandName,
        knownUnits: readerUnits,
        extras: flyerSections(),
      });
      listing = read.draft?.listing ?? null;
      modelUsed = read.model;
      modelCost += read.cost ?? 0;
      if (read.escalated) runNotes.push("Parts of this site were hard to read, so a stronger model was used. Check the units carefully.");
    }

    const modelUnits = unitsFromModel(listing);
    modelUnitCount = modelUnits.length;
    if (readerUnits.length) {
      units = await fillFromModel(readerUnits, modelUnits);
    } else {
      units = await dedupeLayouts(modelUnits);
      if (units.some((u) => u.rentUnknown)) {
        runNotes.push("The site does not say whether its prices are per person or for the whole unit. They were imported as whole-unit rents; switch any that are per person.");
      }
      if (units.length) confidence = listing?.confidence >= 0.75 ? "high" : "low";
    }

    // What the flyers said: lease lengths onto every offer still without them.
    const flyerTerms = [...new Set(flyers.flatMap((f) => f.leaseTermMonths))].filter((n) => Number.isInteger(n) && n >= 1 && n <= 36).sort((a, b) => a - b);
    if (flyerTerms.length) {
      let applied = 0;
      for (const u of units) for (const o of u.offers) if (!(o.leaseTermMonths ?? []).length) { o.leaseTermMonths = flyerTerms; o.termsInferred = true; applied += 1; }
      if (applied) {
        runNotes.push(`Lease lengths (${flyerTerms.join(", ")} months) come from the site's fee guide. Check them against each floor plan.`);
      }
    }
    // Lease lengths stated anywhere on the site ("12-month leases" in an FAQ)
    // go on every offer that has none; a building's terms are the building's.
    if (units.length && units.every((u) => u.offers.every((o) => !(o.leaseTermMonths ?? []).length))) {
      const siteTerms = findLeaseTerms(crawl.pages.map((p) => p.text).join("\n"));
      if (siteTerms.length && siteTerms.length <= 6) {
        for (const u of units) for (const o of u.offers) { o.leaseTermMonths = siteTerms; o.termsInferred = true; }
        runNotes.push(`Lease lengths (${siteTerms.join(", ")} months) were read from the site's general text, not from each floor plan. Check them.`);
      }
    }
    // Lease lengths nobody published: say so once rather than leave blanks.
    if (units.length && units.every((u) => u.offers.every((o) => !(o.leaseTermMonths ?? []).length))) {
      runNotes.push("This site doesn't publish its lease lengths. Choose them for each lease before publishing.");
    }
    const waitlisted = units.filter((u) => u.available === false).length;
    if (waitlisted) {
      runNotes.push(`${waitlisted} floor plan${waitlisted === 1 ? " is" : "s are"} waitlist-only on the site, with no price, so ${waitlisted === 1 ? "it is" : "they are"} switched off rather than published as available.`);
    }
  };
  await extractAndFill();
  // Still missing something after the extraction: one more hunt, and if it
  // opened anything, read again with those pages in hand.
  if (await explore(units, listing)) {
    const stopped = await walkPortalsOrStop();
    if (stopped) return stopped;
    await readFlyers();
    await extractAndFill(true);
  }
  notes.push(...runNotes);

  // ---- photos: the building's, then each unit's own
  const offered = new Set(images.map((im) => im.url));
  const propertyPhotos = (listing?.imageUrls ?? []).filter((u) => offered.has(u) && !diagrams.has(u)).map((u) => ({ url: u, alt: crawl.imageMap.get(u)?.alt ?? "" }));
  for (const u of units) {
    if (u.floorPlanImageUrl && !offered.has(u.floorPlanImageUrl) && !/^https?:/.test(u.floorPlanImageUrl)) u.floorPlanImageUrl = null;
  }
  // A reader that already filed photos per unit (the embedded feed) is not
  // second-guessed; the model sorts only for units that arrived without any.
  const unsorted = codeOnly() ? [] : units.filter((u) => !(u.photos ?? []).length);
  if (unsorted.length && images.length) {
    onStep("Sorting photos by unit");
    const sorted = await sortPhotosByUnit({ units: unsorted, images: images.filter((im) => !diagrams.has(im.url)) });
    if (sorted) {
      unsorted.forEach((u, i) => {
        u.photos = (sorted.byUnit[i] ?? []).slice(0, 8);
      });
      const onUnits = new Set(sorted.byUnit.flat());
      const shared = sorted.shared.filter((url) => !propertyPhotos.some((p) => p.url === url)).map((url) => ({ url, alt: crawl.imageMap.get(url)?.alt ?? "" }));
      propertyPhotos.splice(0, propertyPhotos.length, ...propertyPhotos.filter((p) => !onUnits.has(p.url)), ...shared);
    }
  }
  // The pictures decide which image is each unit's diagram; filenames only
  // nominated candidates.
  const floorPlanCheck = codeOnly() ? { costUsd: 0, checked: 0, changed: 0, cleared: 0, unsure: 0 } : await confirmFloorPlans(units, { onStep });
  modelCost += floorPlanCheck.costUsd;
  // Every photo in a Zillow listing's gallery is of this listing: all of
  // them are the property's, in the site's order, less any diagram.
  if (zillowGallery.length) {
    const plans = new Set(units.map((u) => u.floorPlanImageUrl).filter(Boolean));
    propertyPhotos.splice(0, propertyPhotos.length, ...zillowGallery.filter((u) => !plans.has(u)).map((url, i) => ({ url, alt: `Photo ${i + 1} of this listing` })));
  }

  // The description must pass the same rules the editor applies on save:
  // no phone numbers, emails, links, handles or people's names.
  const cleaned = sanitizeDescription(listing?.description ?? null);
  if (cleaned.removed.length) {
    console.log(`[source-import] ${target.name}: description scrubbed (${cleaned.removed.map((r) => r.split(":")[0]).join(", ")})`);
    if (listing) listing.description = cleaned.text;
  }

  const sourceUrl = propPage?.finalUrl ?? main.finalUrl;
  const trace = {
    pages: crawl.fetched.map((f) => ({ url: f.finalUrl, chars: htmlToText(f.html).length })),
    reader: platform,
    codeOnly: codeOnly(),
    readerUnits: readerUnits.length,
    model: modelUsed ?? (listing ? "picker" : null),
    modelUnits: modelUnitCount,
    // What this read spent: model dollars (extraction only; the photo sort
    // and flyer reads are logged separately) and paid render calls.
    modelCostUsd: Math.round(modelCost * 1000) / 1000,
    renders: { firecrawl: 0, ...(readCounters.getStore()?.render ?? {}) },
    // The pages the model chose to open, and what it hoped to find there.
    explored: exploredLog,
    // Pages reused from another building of the batch, and fetched fresh.
    sharedCache: { hits: 0, misses: 0, ...(readCounters.getStore()?.cache ?? {}) },
    found: {
      amenities: (listing?.amenities ?? []).length,
      customAmenities: (listing?.customAmenities ?? []).length,
      utilities: (listing?.utilities_included ?? []).length + flyers.reduce((n, f) => n + f.utilities.length, 0),
      flyers: flyers.map((f) => f.url),
      leaseTerms: units.filter((u) => u.offers.some((o) => (o.leaseTermMonths ?? []).length)).length,
      availabilityDates: units.filter((u) => u.offers.some((o) => o.availableFrom)).length,
      floorPlans: units.filter((u) => u.floorPlanImageUrl).length,
      floorPlanCheck: { checked: floorPlanCheck.checked, changed: floorPlanCheck.changed, cleared: floorPlanCheck.cleared, unsure: floorPlanCheck.unsure },
      propertyPhotos: propertyPhotos.length,
      unitPhotos: units.reduce((n, u) => n + (u.photos ?? []).length, 0),
      concessions: (listing?.concessions ?? []).length + embeddedConcessions.length + g5Concessions.length,
    },
    scrubbed: cleaned.removed,
    // Pages the read wanted but may not open (off the given sites).
    refused: crawl.refused,
  };
  /*
   * The notes, checked by the model against what the read finally found:
   * a reader's "this site does not publish lease lengths" is dropped once a
   * leasing portal priced every lease, repeats are merged.
   */
  const finalFacts = factsAbout({ units, flyers, listing });
  const reviewed = codeOnly() ? { notes: [...new Set(notes)], cost: 0 } : await reviewNotes({
    notes: [...notes, ...(listing?.sourceNotes ?? []).slice(0, 3)],
    facts: [
      ...finalFacts.known,
      ...finalFacts.missing.map((m) => `not found: ${m}`),
      learned ? "every apartment's rent and lease lengths came from the building's own leasing portal" : null,
      platform && platform !== "generic" ? `floor plans read from the site's own ${platform} data` : null,
    ].filter(Boolean),
  });
  modelCost += reviewed.cost + (crawl.fileCost ?? 0);
  trace.modelCostUsd = Math.round(modelCost * 1000) / 1000;
  const reviewedNotes = reviewed.notes;
  console.log(`[source-import] ${target.name}: trace ${JSON.stringify(trace)}`);
  /*
   * A starting-at price whose real prices could not be found by digging
   * deeper goes on the most obvious lease length: 12 months, or the longest
   * the unit offers (Wyatt, 2026-11-24). Marked as inferred, so it only ever
   * fills an empty lease length.
   */
  for (const u of units) {
    const known = (u.offers ?? []).flatMap((o) => o.leaseTermMonths ?? []);
    for (const o of u.offers ?? []) {
      if (o.rent != null && o.rentIsExact === false && !(o.leaseTermMonths ?? []).length) {
        o.leaseTermMonths = [startingAtTerm(known)];
        o.termsInferred = true;
        o.termFromStartingAt = true;
      }
    }
  }
  // A portal that was not read in full never applies on its own.
  if (portalMissed) confidence = "low";
  const snapshot = makeSnapshot({
    sourceUrl,
    indexUrl: sourceUrl === pastedUrl ? null : pastedUrl,
    platform,
    confidence,
    // Whether a unit missing from this read can be taken as let. Never on a
    // daily read by code alone: a unit code did not find is a note, and the
    // weekly read, with the model, decides (Wyatt, 2026-11-25).
    unitListComplete: codeOnly() ? false : readerUnits.length ? readerComplete && !portalMissed : listing?.unitListComplete === true,
    property: {
      name: listing?.title ?? target.name ?? null,
      address: listing?.address ?? target.address ?? null,
      description: listing?.description ?? null,
      homeType: listing?.home_type ?? null,
      furnished: listing?.furnished ?? null,
      amenities: [...(listing?.amenities ?? []), ...flyers.flatMap((f) => f.amenities)],
      customAmenities: [...(listing?.customAmenities ?? []), ...flyers.flatMap((f) => f.customAmenities)],
      utilities: [...(listing?.utilities_included ?? []), ...flyers.flatMap((f) => f.utilities)],
      contactName: listing?.contact_name ?? null,
      contactEmail: listing?.contact_email ?? null,
      contactPhone: listing?.contact_phone ?? null,
      photos: propertyPhotos,
      concessions: [...(listing?.concessions ?? []), ...embeddedConcessions, ...g5Concessions],
    },
    units,
    notes: reviewedNotes,
  });
  snapshot.model = modelUsed;
  snapshot.trace = trace;
  // The text each unit was read from, for Jev (evidence.js); never stored.
  snapshot.evidence = collectEvidence(crawl.fetched.map((f) => ({ url: f.finalUrl, text: htmlToText(f.html) })), snapshot.units, target.address ?? listing?.address ?? null);
  // A recipe's own block for a unit is exactly the text that unit was read from.
  for (const u of units) {
    const key = u.evidence ? snapshot.units.find((x) => x.name && x.name === String(u.name ?? "").replace(/\s+/g, " ").replace(/,/g, " ").trim().slice(0, 80))?.key : null;
    if (key) snapshot.evidence.units[key] = u.evidence;
  }
  /*
   * Units the model read (an import, a weekly read, or a rebuild): work out
   * the recipe from this read and keep it only if code, replaying it on the
   * same pages, finds the same units at the same prices.
   */
  if (recipeFor && !recipeUnits && modelUnitCount > 0 && platform === "generic") {
    const texts = pageTexts();
    const made = induceRecipe({ pages: texts, units: snapshot.units });
    if (made) {
      const check = compareReads(replayRecipe(made, texts).units, snapshot.units);
      recipeInfo.check = { matched: check.matched, total: check.total, diffs: check.diffs.slice(0, 12) };
      const from = recipeInfo.broken ? "rebuild" : daily ? "first_daily_read" : deep ? "weekly_read" : "import_read";
      // Kept only when code reproduces the read; otherwise the site is marked as one code cannot read.
      // A listing recipe that worked within the last two days is kept through
      // one bad page: it is not given up for "none" on a single failed replay.
      recipeInfo.made = check.ok ? made : recipeInfo.broken && recipeInfo.recentOk ? null : { v: made.v, kind: "none" };
      recipeInfo.madeFrom = check.ok ? from : `${from}: code could not reproduce it`;
      console.log(`[source-import] ${target.name}: recipe ${check.ok ? "made" : "not kept"} (${check.matched} of ${check.total} units reproduced by code${check.diffs.length ? `; ${check.diffs.slice(0, 3).join("; ")}` : ""})`);
    } else if (!(recipeInfo.broken && recipeInfo.recentOk)) {
      recipeInfo.made = { v: 1, kind: "none" };
      recipeInfo.madeFrom = "units not found in the page text";
    }
  }
  // A daily read that still needed the model and came away with no recipe:
  // marked as a site code cannot read, so tomorrow's daily sync asks nothing.
  // Only when the model did read units: a page that showed none today (a
  // maintenance page, a script shell) says nothing about the site, and a
  // working recipe is not given up for it (PR 483 review).
  if (recipeFor && daily && !codeOnly() && !recipeInfo.made && modelUnitCount > 0 && !(recipeInfo.broken && recipeInfo.recentOk)) {
    recipeInfo.made = { v: 1, kind: "none" };
    recipeInfo.madeFrom = "first_daily_read: nothing code can read";
  }
  snapshot.recipe = recipeInfo;
  // Where the numbers live, for the sync to go straight there next time.
  // A portal that gave nothing today is still where the numbers live.
  snapshot.portal = portalFor(learned ?? (portalMissed && walkedKind && knownPortal?.kind === walkedKind ? knownPortal : null));
  // The portal walk is part way through: nothing in this read is final.
  snapshot.portalPending = portalPending;
  // The portal was found but read nothing: the sync tells the team.
  snapshot.portalUnread = portalUnread;
  // A Zillow page that says the apartment is off the market: the landlord let it.
  if (zillowRead?.status === "off_market") snapshot.offMarket = true;
  if (zillowRead?.property) snapshot.zillow = zillowRead.property;
  // The landlord's list of open apartments: which links it had here and which were read.
  if (indexDoc) snapshot.indexDoc = indexDoc;
  snapshot.portalUnreadKept = portalUnread ? portalUnreadKept : null;
  return snapshot;
}

export { unitKey, isoDate, money };
