/*
 * A Zillow listing's own photos.
 *
 * The rendered page shows five of the listing's photos and, around them,
 * "nearby" and "similar" homes, each with its own photo, plus the agent's
 * headshot. Read as one pool of images, a 6829 Kingsbury import came back
 * with LOCAL on Delmar, 733 Heman and 757 Syracuse in its gallery.
 *
 * The page's script data carries the listing's whole gallery as
 * "responsivePhotos" (21 for 6829 Kingsbury), each in several sizes. That
 * list, at its largest JPEG, is the photo pool for a Zillow page.
 */
export const ZILLOW_HOST_RE = /(^|\.)zillow\.com$/i;

function arrayAfter(text, key) {
  const at = text.indexOf(key);
  if (at < 0) return null;
  const start = text.indexOf("[", at);
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (ch === "\\") i++;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "[") depth++;
    else if (ch === "]") {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

/* The listing's photos, largest JPEG of each, in the site's order; [] when absent. */
export function parseZillowGallery(rawHtml) {
  if (!rawHtml || !rawHtml.includes("responsivePhotos")) return [];
  // The data sits in a JSON string inside a script, escaped once or twice.
  let text = rawHtml;
  for (let i = 0; i < 2 && !/"responsivePhotos":\[/.test(text); i++) text = text.replace(/\\"/g, '"').replace(/\\\//g, "/").replace(/\\\\/g, "\\");
  const photos = arrayAfter(text, '"responsivePhotos"') ?? [];
  const out = [];
  for (const p of photos) {
    const jpegs = (p?.mixedSources?.jpeg ?? []).filter((s) => typeof s?.url === "string");
    const best = jpegs.sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0]?.url ?? p?.url;
    if (typeof best === "string" && /^https?:\/\/photos\.zillowstatic\.com\//.test(best) && !out.includes(best)) out.push(best);
  }
  return out;
}

/*
 * A Zillow rental page read by code (Roberts Realty, 2026-12-09).
 *
 * Small landlords list each apartment on its own Zillow page
 * (/homedetails/...). Everything the page shows is in its __NEXT_DATA__
 * script: props.pageProps.componentProps.gdpClientCache holds one entry whose
 * `property` carries homeStatus, price, bedrooms, bathrooms, livingArea,
 * description and resoFacts (availabilityDate in ms, leaseTerm, allowedPets).
 * Read straight from there, a page costs no model and reads the same every
 * day, so the daily sync can keep a unit current.
 *
 * homeStatus FOR_RENT is a unit on offer. Anything else (a let apartment
 * comes back OTHER with price 0, under a "NotForSale" query) is the landlord
 * saying it is off the market: a positive signal, not a unit we failed to
 * find. A bot check (no page data and a challenge in its place) says nothing
 * about the unit, and is reported as blocked so the sync leaves it alone.
 */
export const ZILLOW_UNIT_PAGE_RE = /^https?:\/\/(www\.)?zillow\.com\/homedetails\//i;

export const isZillowUnitPage = (url) => ZILLOW_UNIT_PAGE_RE.test(String(url ?? ""));

const BOT_CHECK_RE = /px-captcha|perimeterx|press\s*&(amp;)?\s*hold|access to this page has been denied|are you a human|captcha-delivery/i;

/* The page's data script, parsed; null when it is not there or not JSON. */
function nextData(html) {
  const m = String(html ?? "").match(/<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch {
    return null;
  }
}

/* The page's one property record, or null. */
function propertyOf(data) {
  let cache = data?.props?.pageProps?.componentProps?.gdpClientCache;
  if (typeof cache === "string") {
    try {
      cache = JSON.parse(cache);
    } catch {
      return null;
    }
  }
  if (!cache || typeof cache !== "object") return null;
  for (const entry of Object.values(cache)) if (entry?.property?.zpid) return entry.property;
  return null;
}

/*
 * The apartment's name from its address: "6651 Kingsbury Blvd APT 1E" is
 * 1E, "727 Leland Ave # 2" and "727 Leland Ave UNIT 2" are 2. The page's URL
 * is the fallback ("710-Westgate-Ave-3-Saint-Louis" is 3). Null when the
 * address names no apartment (6633 Kingsbury is listed as the building).
 */
export function zillowUnitName(streetAddress, url = null) {
  const s = String(streetAddress ?? "").trim();
  const tagged = s.match(/(?:\b(?:apt|unit|ste|suite)\b|#)\s*\.?\s*#?\s*([a-z0-9-]{1,6})\s*$/i);
  if (tagged) return tagged[1].toUpperCase();
  const slug = String(url ?? "").match(/\/homedetails\/([^/]+)\//i)?.[1] ?? "";
  const fromSlug = slug.match(/-(?:APT|UNIT|STE)-([A-Za-z0-9]{1,6})-/i)?.[1]
    ?? slug.match(/-(?:Ave|Avenue|Blvd|Boulevard|St|Street|Dr|Drive|Rd|Road|Pl|Place|Ct|Court|Ln|Lane|Way|Pkwy|Ter|Terrace)-([0-9]{1,4}[A-Za-z]?|[A-Za-z][0-9]{0,3})-/i)?.[1];
  return fromSlug ? fromSlug.toUpperCase() : null;
}

const MONTH_NAMES = "january february march april may june july august september october november december".split(" ");
const MONTH_RE = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const monthIndex = (word) => MONTH_NAMES.findIndex((m) => m.startsWith(String(word).toLowerCase().slice(0, 3)));

/* "January 1st,2027" -> {y, m, d}; the year defaults to the next occurrence. */
function dateIn(match, today) {
  const mi = monthIndex(match[1]);
  const day = Number(match[2]);
  if (mi < 0 || !day || day > 31) return null;
  let y = match[3] ? Number(match[3]) : today.getUTCFullYear();
  if (!match[3] && Date.UTC(y, mi, day) < Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())) y += 1;
  return { y, m: mi, d: day };
}
const iso = ({ y, m, d }) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/*
 * What a landlord's own words say about lease lengths and move-in dates,
 * read by pattern (no model):
 *   "Available January 1st, 2027 or June 1, 2027"   two move-in dates
 *   "Year lease" / "1 Year" / "12 month lease"       12 months
 *   "10-month lease", "6 month lease"                that length
 *   "January 1 to May 31, 2027"                      a 5 month lease
 * firstMoveIn (ISO) is where "now through May" starts when the page states it.
 * Returns { dates: [iso], terms: [months] }.
 */
export function leaseFactsFromText(text, today = new Date(), { firstMoveIn = null } = {}) {
  const raw = String(text ?? "");
  const s = raw.replace(/\s+/g, " ");
  const dates = new Set();
  const terms = new Set();
  const dateRe = new RegExp(`${MONTH_RE}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:\\s*,\\s*|\\s+)?(\\d{4})?`, "gi");
  // Move-in dates: the ones in a sentence that says "available" or "start".
  for (const sentence of raw.split(/\n+|(?<=[.!?])\s+|\s+-\s+/)) {
    if (!/\b(avail\w*|start\w*|move[\s-]?in|begin\w*|from)\b/i.test(sentence)) continue;
    for (const m of sentence.matchAll(dateRe)) {
      const d = dateIn(m, today);
      if (d) dates.add(iso(d));
    }
  }
  /*
   * A stated span is a lease of that many months: "January - May 31, 2027"
   * and "Jan 1 through May 31" are 5, "now through May, 2027" runs from the
   * first move-in date. A dash between two bare months ("available from May
   * - August 2027") is a window of move-in dates, not a lease, so a dash
   * needs a day on its end; "through", "to" and "until" do not.
   */
  const spanRe = new RegExp(`(now|today|leases?|${MONTH_RE}\\.?(?:\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b)?(?:,?\\s*(\\d{4}))?)\\s*(-|\\u2013|to|through|thru|until)\\s*${MONTH_RE}\\.?(?:\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b)?(?:,?\\s*(\\d{4}))?`, "gi");
  for (const m of s.matchAll(spanRe)) {
    const [, startWord, startMonth, startDay, startYear, link, endMonth, endDay, endYear] = m;
    if (/^(-|\u2013)$/.test(link) && !endDay) continue;
    const em = monthIndex(endMonth);
    if (em < 0) continue;
    let a;
    if (/^(now|today|leases?)$/i.test(startWord)) {
      if (/^leases?$/i.test(startWord) && /^(-|\u2013)$/.test(link)) continue;
      const first = firstMoveIn ?? [...dates].sort()[0];
      const t = first ? new Date(`${first}T00:00:00Z`) : today;
      a = { y: t.getUTCFullYear(), m: t.getUTCMonth(), d: t.getUTCDate() };
    } else {
      a = dateIn([m[0], startMonth, startDay ?? "1", startYear ?? (startDay ? null : endYear)], today);
    }
    if (!a) continue;
    const ey = endYear ? Number(endYear) : a.y + (em < a.m ? 1 : 0);
    const endsLate = endDay ? Number(endDay) >= 28 : true;
    const months = (ey - a.y) * 12 + (em - a.m) + (endsLate ? 1 : 0) - (a.d > 15 ? 1 : 0);
    if (months >= 1 && months <= 24) terms.add(months);
  }
  if (/\b(1|one)[\s-]*year\b|\byear(ly)?[\s-]*lease\b|\blease\s+for\s+(a|one|1)\s+year\b|\b12[\s-]*months?\b/i.test(s)) terms.add(12);
  for (const m of s.matchAll(/\b(\d{1,2})[\s-]*months?[\s-]*(lease|term|option)/gi)) {
    const n = Number(m[1]);
    if (n >= 1 && n <= 24) terms.add(n);
  }
  return { dates: [...dates].sort(), terms: [...terms].sort((a, b) => a - b) };
}

/*
 * homeStatus values for a home that is not on offer. A let rental comes back
 * OTHER; the rest are Zillow's sold and withdrawn states.
 */
const OFF_MARKET_STATUSES = new Set(["OTHER", "OFF_MARKET", "RECENTLY_SOLD", "SOLD", "PENDING", "NOT_FOR_RENT", "NOT_FOR_SALE"]);

/* Zillow's availabilityDate (milliseconds, or occasionally a date string) as YYYY-MM-DD, or null. */
export function zillowDate(value) {
  if (value == null || value === "") return null;
  const ms = Number.isFinite(Number(value)) ? Number(value) : Date.parse(String(value));
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

/* Zillow's "1 Year", "6 Months", "Month-to-month"; null when unknown. */
function termFromZillow(value) {
  const s = String(value ?? "").toLowerCase();
  if (!s) return null;
  const years = s.match(/(\d+)\s*year/);
  if (years) return Number(years[1]) * 12;
  const months = s.match(/(\d+)\s*month/);
  if (months) return Number(months[1]);
  return null;
}

const UTILITY_WORDS = [
  ["water", /\bwater\b/i],
  ["sewer", /\bsewer\b/i],
  ["trash", /\btrash\b|\bgarbage\b/i],
  ["gas", /\bgas\b/i],
  ["electric", /\belectric(ity)?\b/i],
  ["internet", /\binternet\b|\bwi-?fi\b/i],
  ["cable", /\bcable\b/i],
  ["heat", /\bheat\b/i],
];

/* "building pays for water/sewer/trash" -> ["water", "sewer", "trash"]. */
export function utilitiesFromText(text) {
  const out = new Set();
  for (const whole of String(text ?? "").split(/[\n.;]+/)) {
    // "Building pays water, sewer & trash - you just pay gas + electric": the tenant's half is not included.
    const line = whole.split(/\b(?:tenants?|residents?|you)\s+(?:just\s+|also\s+|will\s+)?pay/i)[0];
    if (!/\b(building|landlord|owner)\s+(pays?|covers?|includes?)\b|\bincluded\b|\bpaid by (the )?(building|landlord|owner)\b/i.test(line)) continue;
    if (/\btenants?\s+pays?\b/i.test(line) && !/\b(building|landlord|owner)\b/i.test(line)) continue;
    for (const [key, re] of UTILITY_WORDS) if (re.test(line)) out.add(key);
  }
  return [...out];
}

/*
 * Read one Zillow rental page.
 *   { status: "for_rent", unit, property }   an apartment on offer
 *   { status: "off_market", unit }           the landlord took it off (let)
 *   { status: "blocked" }                    a bot check, nothing read
 *   { status: "unreadable" }                 no page data we recognise, or a status we do not know
 * unit is a snapshot unit (snapshot.js); property holds the page's facts
 * about the home (description, utilities, pets, furnished) and its broker.
 */
export function parseZillowListing(rawHtml, { url = null, today = new Date() } = {}) {
  const html = String(rawHtml ?? "");
  const data = nextData(html);
  const p = propertyOf(data);
  if (!p) return { status: BOT_CHECK_RE.test(html) || !html.trim() ? "blocked" : "unreadable" };
  const rf = p.resoFacts ?? {};
  const name = zillowUnitName(p.streetAddress ?? p.abbreviatedAddress, url ?? p.hdpUrl);
  const area = Number(p.livingArea ?? p.livingAreaValue) || null;
  const base = {
    name,
    bedrooms: p.bedrooms ?? rf.bedrooms ?? null,
    bathrooms: p.bathrooms ?? rf.bathroomsFloat ?? rf.bathrooms ?? null,
    area: area && area > 0 ? area : null,
    floorPlanImageUrl: null,
    photos: [],
    source: "the Zillow page",
  };
  const status = String(p.homeStatus ?? "").toUpperCase();
  // Only a status Zillow is known to give a let or withdrawn home is off the market; a missing or new one is not read as let.
  if (OFF_MARKET_STATUSES.has(status)) return { status: "off_market", homeStatus: p.homeStatus, unit: { ...base, available: false, offers: [] } };
  if (status !== "FOR_RENT") return { status: "unreadable", homeStatus: p.homeStatus ?? null };

  const description = String(p.description ?? "").trim() || null;
  const todayIso = today.toISOString().slice(0, 10);
  const stated = zillowDate(rf.availabilityDate);
  const facts = leaseFactsFromText(description, today, { firstMoveIn: stated && stated > todayIso ? stated : null });
  // Dates in the text that are already past ("renovated May 1, 2024") are not move-in dates.
  const textDates = facts.dates.filter((d) => d >= todayIso);
  // The move-in date: Zillow's own field when it has one, else the soonest the text gives.
  const from = stated ?? textDates[0] ?? null;
  // The landlord's own words win; Zillow's lease field (often a default "1 Year") only when they say nothing.
  const terms = [...new Set((facts.terms.length ? facts.terms : [termFromZillow(rf.leaseTerm)]).filter((n) => Number.isInteger(n) && n >= 1 && n <= 36))].sort((a, b) => a - b);
  const rent = Number(p.price ?? p.baseRent) || null;
  const pets = Array.isArray(rf.allowedPets) ? rf.allowedPets : [];
  const petsAllowed = rf.hasPetsAllowed === true ? true : pets.some((x) => /no pets/i.test(x)) ? false : pets.length ? true : null;
  // Lease lengths or a move-in date taken from the landlord's prose, not Zillow's fields: Jev checks those.
  const textFacts = facts.terms.length > 0 || (!stated && textDates.length > 0);
  return {
    status: "for_rent",
    unit: {
      ...base,
      available: true,
      ...(textFacts ? { textFacts: true } : {}),
      offers: rent
        ? [{
            rent,
            rentIsPerPerson: false,
            rentIsExact: true,
            leaseTermMonths: terms,
            availableFrom: from && from > todayIso ? from : null,
            dateStated: !!from,
            apartments: [],
          }]
        : [],
    },
    property: {
      description,
      // What the page's data says, in words: Jev reads it beside the description.
      factsLine: [rent ? `Rent: $${rent} a month.` : null, base.bedrooms != null ? `${base.bedrooms} bed, ${base.bathrooms ?? "?"} bath.` : null, base.area ? `${base.area} sq ft.` : null, stated ? `Date available: ${stated}.` : null, rf.leaseTerm ? `Lease term: ${rf.leaseTerm}.` : null].filter(Boolean).join(" "),
      utilities: utilitiesFromText(description),
      petsAllowed,
      furnished: rf.furnished === true ? true : rf.furnished === false ? false : null,
      broker: p.brokerageName ?? p.attributionInfo?.brokerName ?? null,
      zpid: p.zpid ?? null,
    },
  };
}
