/*
 * AppFolio vacancy pages, read by code (Ben, 2026-12-09).
 *
 * Landlords on AppFolio (FrontDoor, Shepard School) show their open
 * apartments in a widget their own site loads by script, so a read of the
 * site found none (unitListComplete false, nothing ever withdrawn). The same
 * list is served as plain HTML at <account>.appfolio.com/listings: one
 * .js-listing-item per apartment with its address, rent, beds and baths,
 * square feet and date available. A listing is synced from that page (as its
 * monitor's index_url), and the reader keeps the apartments at the listing's
 * own address.
 */
import { isoDate, money, num } from "../snapshot.js";
import { streetOf } from "./linkIndex.js";

export const APPFOLIO_LISTINGS_RE = /^https?:\/\/[a-z0-9-]+\.appfolio\.com\/listings\/?(?:[?#].*)?$/i;
export const isAppfolioListings = (url) => APPFOLIO_LISTINGS_RE.test(String(url ?? ""));

const decode = (s) => String(s ?? "")
  .replace(/<[^>]+>/g, " ")
  .replace(/&amp;/g, "&").replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, " ")
  .replace(/\s+/g, " ")
  .trim();

/* The text of the first element in `block` whose class list has `cls`. */
function textOf(block, cls) {
  const m = block.match(new RegExp(`<([a-z0-9]+)[^>]*class="[^"]*\\b${cls}\\b[^"]*"[^>]*>([\\s\\S]*?)</\\1>`, "i"));
  return m ? decode(m[2]) : null;
}

/* A date-available box value of "detail-box__value js-listing-available". */
function availableText(block) {
  const m = block.match(/class="detail-box__value js-listing-available"[^>]*>([\s\S]*?)</i);
  return m ? decode(m[1]) : textOf(block, "js-listing-available");
}

/*
 * The apartment's name from its address or title:
 * "3450 Wisconsin Avenue [Apt. #F13]" and "Apartment #F13" are F13,
 * "4440 Manchester Ave. - 214" is 214.
 */
export function appfolioUnitName(address, title) {
  const a = String(address ?? "");
  const bracket = a.match(/\[(?:apt\.?|unit|suite|ste\.?)?\s*#?\s*([a-z0-9-]{1,8})\]/i)?.[1];
  if (bracket) return bracket.toUpperCase();
  const dash = a.match(/^\s*\d+[^,]*?\s-\s*#?([a-z0-9]{1,8})\s*,/i)?.[1];
  if (dash) return dash.toUpperCase();
  const t = String(title ?? "").match(/(?:apartment|apt\.?|unit|suite)\s*#?\s*([a-z0-9-]{1,8})\b/i)?.[1];
  return t ? t.toUpperCase() : null;
}

/* Every apartment on an AppFolio listings page. */
export function parseAppfolioListings(html, { pageUrl = null, today = new Date() } = {}) {
  const blocks = String(html ?? "").split(/class="listing-item result js-listing-item"/i).slice(1);
  return blocks.map((b) => {
    const title = textOf(b, "js-listing-title");
    const address = textOf(b, "js-listing-address");
    const bedBath = textOf(b, "js-listing-blurb-bed-bath") ?? "";
    const beds = /studio/i.test(bedBath) ? 0 : num(bedBath.match(/([\d.]+)\s*bd/i)?.[1], { max: 20 });
    const baths = num(bedBath.match(/([\d.]+)\s*ba/i)?.[1], { max: 20 });
    const area = num((textOf(b, "js-listing-square-feet") ?? "").match(/([\d,]+)/)?.[1], { max: 20000, min: 50 });
    const rent = money((textOf(b, "js-listing-blurb-rent") ?? "").match(/\$\s*([\d,]+(?:\.\d+)?)/)?.[1]);
    const avail = availableText(b);
    const detail = b.match(/href="([^"]*\/listings\/detail\/[0-9a-f-]+)"/i)?.[1] ?? null;
    let detailUrl = null;
    try {
      detailUrl = detail ? new URL(detail, pageUrl ?? "https://example.appfolio.com/").toString() : null;
    } catch {
      detailUrl = null;
    }
    return {
      title,
      address,
      name: appfolioUnitName(address, title),
      bedrooms: beds,
      bathrooms: baths,
      area,
      rent,
      availableFrom: avail && !/now/i.test(avail) ? isoDate(avail, today) : null,
      detailUrl,
    };
  });
}

/* The apartments at one listing's address, as snapshot units. */
export function appfolioUnitsAt(items, listingAddress, today = new Date()) {
  const at = streetOf(listingAddress);
  if (!at) return [];
  const todayIso = today.toISOString().slice(0, 10);
  return items
    .filter((i) => {
      const here = streetOf(i.address);
      return here && here.number === at.number && here.street === at.street;
    })
    .map((i) => ({
      name: i.name,
      bedrooms: i.bedrooms,
      bathrooms: i.bathrooms,
      area: i.area,
      floorPlanImageUrl: null,
      available: true,
      photos: [],
      // Its own address line names the listing's street: not another building (shadow.js unit jump).
      addressConfirmed: true,
      offers: i.rent
        ? [{ rent: i.rent, rentIsPerPerson: false, rentIsExact: true, leaseTermMonths: [], availableFrom: i.availableFrom && i.availableFrom > todayIso ? i.availableFrom : null, dateStated: true, apartments: [] }]
        : [],
      source: "the AppFolio vacancy list",
    }));
}
