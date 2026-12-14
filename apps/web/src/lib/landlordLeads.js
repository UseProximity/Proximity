/*
 * Validation for the /landlords lead form (POST /api/landlords/lead).
 *
 * Pure, with no "@/" imports, so the Node test runner can load it.
 */

export const UNIT_BUCKETS = ["1", "2-4", "5-24", "25+"];
export const ROLES = ["owner", "manager", "agent", "other"];

const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

function clean(value, max) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/** A US phone number as +1XXXXXXXXXX, or null when it is not 10 digits. */
export function normalizePhone(value) {
  const digits = String(value ?? "").replace(/\D/g, "");
  const ten = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  return ten.length === 10 ? `+1${ten}` : null;
}

/** An http(s) URL, or null. A bare domain gets https:// in front. */
export function normalizeUrl(value) {
  const raw = clean(value, 500);
  if (!raw) return null;
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(withScheme);
    if (!["http:", "https:"].includes(url.protocol) || !url.hostname.includes(".")) return null;
    return url.toString().slice(0, 500);
  } catch {
    return null;
  }
}

/** A same-site path such as /landlords, or null. */
function cleanPath(value) {
  const path = clean(value, 500);
  return path.startsWith("/") && !path.startsWith("//") ? path : null;
}

/**
 * Turn the raw form body into a row, or return the first problem to show.
 * @returns {{ lead?: object, error?: string }}
 */
export function parseLandlordLead(body = {}) {
  const name = clean(body.name, 120);
  const contact = clean(body.contact, 200);
  const propertyAddress = clean(body.propertyAddress, 300);

  if (name.length < 2) return { error: "Please add your name." };
  if (!contact) return { error: "Please add an email or phone number." };
  if (propertyAddress.length < 5) return { error: "Please add the property address." };

  let email = null;
  let phone = null;
  if (contact.includes("@")) {
    if (!EMAIL_RE.test(contact)) return { error: "That email address does not look right." };
    email = contact.toLowerCase();
  } else {
    phone = normalizePhone(contact);
    if (!phone) return { error: "Please enter a 10 digit phone number or an email." };
  }

  const listingUrlRaw = clean(body.listingUrl, 500);
  const listingUrl = normalizeUrl(listingUrlRaw);
  if (listingUrlRaw && !listingUrl) return { error: "That link does not look right." };

  return {
    lead: {
      name,
      email,
      phone,
      property_address: propertyAddress,
      listing_url: listingUrl,
      units: UNIT_BUCKETS.includes(body.units) ? body.units : null,
      role: ROLES.includes(body.role) ? body.role : null,
      message: clean(body.message, 2000) || null,
      page_path: cleanPath(body.pagePath),
    },
  };
}
