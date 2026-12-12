// Pieces of web's Proxy components that the app needs, copied unchanged (Proxy on
// mobile, 2026-12-09). Each names the web file it comes from. Keep them identical
// to those: a change there is made here too, until they move to packages/shared.
import { fmtTourTime, TZ } from "./tourTime.js";

// From apps/web/src/components/proxy/ProxyPanel.js.
const money = (n) => (n == null ? null : `$${Number(n).toLocaleString("en-US")}`);

// From apps/web/src/components/proxy/ProxyPanel.js.
export const dateLabel = (iso) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : null);

// From apps/web/src/components/proxy/ProxyPanel.js.
export function leaseChoices(listing) {
  const out = [];
  for (const u of listing?.unitTypes ?? []) {
    const unitLabel = u.name || ((u.bedrooms ?? 0) === 0 ? "Studio" : `${u.bedrooms ?? "?"} bed / ${u.bathrooms ?? "?"} bath`);
    for (const l of u.leases ?? []) {
      out.push({ id: l.id, label: `${unitLabel}${l.rent ? ` at ${money(l.rent)}/mo` : ""}` });
    }
  }
  return out;
}

// From apps/web/src/components/proxy/ProxyPanel.js.
// What Proxy says the first time a student opens a listing's chat (Wyatt,
// 2026-10-29). Shown, not saved: no thread fills up for someone who only looked.
export const GREETING = "Hey, I'm Proxy. Ask me anything about this listing, or tap Tour and I'll get you in touch with the landlord.";

// From apps/web/src/components/chat/ProxyThread.js.
export function leaseOf(listing, leaseId) {
  for (const u of listing?.unitTypes ?? []) {
    for (const l of u.leases ?? []) {
      if (l.id === leaseId) return { lease: l, unitLabel: u.name || ((u.bedrooms ?? 0) === 0 ? "Studio" : `${u.bedrooms ?? "?"} bed / ${u.bathrooms ?? "?"} bath`) };
    }
  }
  return { lease: null, unitLabel: null };
}

// From apps/web/src/components/chat/ProxyThread.js, where it is inline: everything
// that lease's landlord offers here (Contact is per landlord), for aboutLandlord().
export function landlordOfferings(listing, lease) {
  const key = lease ? lease.landlordKey ?? lease.id : null;
  return key
    ? (listing?.unitTypes ?? []).flatMap((u) =>
        (u.leases ?? []).filter((l) => (l.landlordKey ?? l.id) === key).map((l) => ({ lease: l, beds: u.bedrooms ?? null }))
      )
    : [];
}

// From apps/web/src/components/proxy/AvailabilityGrid.js.
/* "CDT" or "CST", whichever St. Louis is on right now. */
export function zoneAbbrev(date = new Date()) {
  const part = new Intl.DateTimeFormat("en-US", { timeZone: TZ, timeZoneName: "short" }).formatToParts(date).find((p) => p.type === "timeZoneName");
  return part?.value ?? "CT";
}

// From apps/web/src/components/proxy/TourDialog.js.
// Each booked tour takes the one-hour cells it touches: 5:30pm greys 5pm and 6pm.
export function bookedHours(list) {
  const out = new Map();
  for (const b of list) {
    const at = Date.parse(b.at);
    if (!Number.isFinite(at)) continue;
    const label = `${b.listing}, ${fmtTourTime(b.at)}`;
    const hour = 3600 * 1000;
    for (let t = Math.floor(at / hour) * hour; t < at + hour; t += hour) out.set(new Date(t).toISOString(), label);
  }
  return out;
}
