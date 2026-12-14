/*
 * A page per unit (Wyatt, 2026-11-06).
 *
 * A listing's monitor reads one building-level page, which is where new units
 * appear. A unit can also have its own page (listing_unit_pages): the sync
 * reads that page and nothing else, and what it says about the unit wins over
 * the building page. When the page is gone, or no longer shows the unit, the
 * unit is treated as let: it goes into the snapshot as not offered, so the
 * usual sync rules withdraw its leases (unavailable, never deleted), and a
 * later read that finds it again relists them.
 *
 * Landlords (the property's owner) and the team add and remove pages from the
 * Agent tab.
 *
 * What counts as "gone" (Wyatt, 2026-12-09): a page that says so. A Zillow
 * page marked off the market is gone the day it is read, by the daily code
 * read too, because the page states it. A page that answers 404 or 410 is
 * gone when it still does a day later (one could be a site's bad hour), and the
 * first is recorded as not_found with the unit left as it is. A bot check,
 * a timeout or a page no reader knows says nothing, and changes nothing.
 */
import supabase from "@/lib/supabase";
import { readProperty, DraftFetchError } from "@/lib/sourceImport/read";
import { matchUnits } from "@/lib/sourceImport/apply";
import { bareName } from "@/lib/sourceImport/readers/linkIndex";
import { classifySourceUrl } from "./classify.js";
import { givenSiteFilter } from "./givenSites.js";

// A page that answers with these is gone, not just unreachable today, once it still says so a day later.
const GONE_CODES = new Set(["http_404", "http_410"]);
const GONE_AFTER_MS = 18 * 60 * 60 * 1000;

const unitLabel = (u) => u.name || [u.bedrooms != null ? `${u.bedrooms} bed` : null, u.bathrooms != null ? `${u.bathrooms} bath` : null].filter(Boolean).join(" / ") || "Unit";

/* The live pages for a listing, newest unit order first. */
export async function unitPagesFor(listingId) {
  const { data, error } = await supabase
    .from("listing_unit_pages")
    .select("id, listing_id, unit_id, url, source_kind, enabled, last_status, last_error, last_checked_at, last_seen_at, consecutive_failures, created_at")
    .eq("listing_id", listingId)
    .is("deleted_at", null)
    .order("created_at", { ascending: true });
  if (error) throw new Error(`unit pages: ${error.message}`);
  return data ?? [];
}

/*
 * Set (or replace) a unit's page. Returns { ok, page } or { ok: false, reason }.
 * Replacing soft-deletes the old row so the history stays.
 */
export async function setUnitPage({ listingId, unitId, rawUrl, userId = null }) {
  const classified = classifySourceUrl(rawUrl);
  if (!classified) return { ok: false, reason: "That is not a web address we can read." };
  const { data: unit } = await supabase.from("listing_units").select("id, listing_id, deleted_at").eq("id", unitId).maybeSingle();
  if (!unit || unit.deleted_at || unit.listing_id !== listingId) return { ok: false, reason: "That unit is not on this listing." };
  const { data: listing } = await supabase.from("listings").select("source_url, lease_type").eq("id", listingId).maybeSingle();
  if (listing?.lease_type === "sublease") return { ok: false, reason: "Sublease listings are not synced." };
  if (!listing?.source_url) return { ok: false, reason: "Add the building's website first. That page is where new units show up." };

  await supabase.from("listing_unit_pages").update({ deleted_at: new Date().toISOString() }).eq("unit_id", unitId).is("deleted_at", null);
  const { data: page, error } = await supabase
    .from("listing_unit_pages")
    .insert({ listing_id: listingId, unit_id: unitId, url: classified.url, source_kind: classified.kind, added_by: userId })
    .select("id, unit_id, url, source_kind, last_status, last_checked_at")
    .single();
  if (error) return { ok: false, reason: error.message };
  return { ok: true, page };
}

export async function removeUnitPage({ listingId, unitId }) {
  const { error } = await supabase
    .from("listing_unit_pages")
    .update({ deleted_at: new Date().toISOString() })
    .eq("listing_id", listingId)
    .eq("unit_id", unitId)
    .is("deleted_at", null);
  return error ? { ok: false, reason: error.message } : { ok: true };
}

/*
 * Read every unit page of a listing and fold them into the building
 * snapshot. Mutates and returns the snapshot. Never throws: a page that
 * cannot be read today leaves that unit to the building page, as before.
 *
 * Returns { snapshot, pages: [{ unitId, url, status, error }] }.
 */
export async function mergeUnitPages({ listing, snapshot, onStep = () => {}, daily = false }) {
  const pages = (await unitPagesFor(listing.id).catch(() => [])).filter((p) => p.enabled);
  if (!pages.length) return { snapshot, pages: [] };

  const { data: dbUnits } = await supabase
    .from("listing_units")
    .select("id, name, bedrooms, bathrooms, area, deleted_at")
    .eq("listing_id", listing.id)
    .is("deleted_at", null);
  const unitsById = new Map((dbUnits ?? []).map((u) => [u.id, u]));

  const results = [];
  const pinnedUnits = [];
  // Units whose own page could not be read today (a timeout or a server
  // error, not a page that is gone). The sync leaves them as they are.
  const unreadUnitIds = [];
  for (const p of pages) {
    const db = unitsById.get(p.unit_id);
    if (!db) continue;
    onStep(`Reading the page for ${unitLabel(db)}`);
    let status = "ok";
    let error = null;
    let found = null;
    let pageText = null;
    // Gone because the page still answered 404 or 410 a day after the first time.
    let confirmedGone = false;
    // A repeat 404 within the day keeps the first one's time.
    let keepCheckedAt = false;
    try {
      const snap = await readProperty({
        pastedUrl: p.url,
        target: { name: listing.title ?? listing.address, address: listing.address, url: p.url, levelUrl: null },
        onlyThisPage: true,
        // The page itself and nothing beyond its site.
        allowUrl: givenSiteFilter([p.url]),
        // A daily sync reads a unit's page by code only; one code cannot read waits for the weekly read.
        daily,
        onStep: () => {},
      });
      if (snap.dailySkipped) {
        unreadUnitIds.push(db.id);
        results.push({ unitId: db.id, unit: unitLabel(db), url: p.url, status: "skipped", error: null });
        continue;
      }
      pageText = [snap.zillow?.factsLine, snap.zillow?.description].filter(Boolean).join("\n\n") || null;
      const units = snap.units ?? [];
      // The page's unit: the only one, else whichever pairs with this unit.
      if (units.length === 1) found = units[0];
      else if (units.length > 1) {
        const { pairs } = matchUnits(units, [{ ...db, unit_leases: [] }]);
        found = pairs.find((x) => x.db?.id === db.id)?.snap ?? null;
      }
      if (!found) status = "gone";
      // The page says the apartment is off the market: the landlord let it.
      if (snap.offMarket) status = "off_market";
    } catch (err) {
      const code = err instanceof DraftFetchError ? err.code : null;
      if (code && GONE_CODES.has(code)) {
        // Gone once it still says so a day after the first 404; a read in between neither confirms it nor restarts the day.
        const firstAt = p.last_status === "not_found" && p.last_checked_at ? Date.parse(p.last_checked_at) : null;
        if (p.last_status === "gone" || (firstAt && Date.now() - firstAt >= GONE_AFTER_MS)) {
          status = "gone";
          confirmedGone = true;
        } else if (firstAt) {
          status = "not_found";
          keepCheckedAt = true;
          error = `the page answered ${code.replace("http_", "")}; the unit is treated as let if tomorrow's read says the same`;
          unreadUnitIds.push(db.id);
        }
        else {
          // The first 404: noted, and the unit stays as it is until the next read says it again.
          status = "not_found";
          error = `the page answered ${code.replace("http_", "")}; the unit is treated as let if tomorrow's read says the same`;
          unreadUnitIds.push(db.id);
        }
      } else {
        status = "failed";
        error = (code ? `fetch failed (${code})` : err?.message ?? "read failed").slice(0, 500);
        unreadUnitIds.push(db.id);
      }
    }

    if (status === "ok") {
      /*
       * "Available July 20, 2027" with a price is a lease on offer for that
       * date, not a let unit. The reader marks such a unit unavailable (not
       * free today), which would withdraw it; on its own page, a priced offer
       * with a date to come keeps it offered from that date.
       */
      const today = new Date().toISOString().slice(0, 10);
      const offeredLater = (found.offers ?? []).some((o) => o.rent != null && o.availableFrom && o.availableFrom >= today);
      const available = found.available !== false || offeredLater;
      pinnedUnits.push({ ...found, available, name: db.name ?? found.name, key: `unit-page:${db.id}`, pinnedUnitId: db.id, fromUnitPage: p.url });
      /*
       * The landlord's own words on the page (a Zillow description), kept as
       * this unit's evidence: lease lengths and dates read from them are
       * checked by Jev before they apply (shadow.js unit_page_text).
       */
      if (pageText) {
        snapshot.evidence ??= { page: null, pages: [], units: {} };
        snapshot.evidence.units ??= {};
        snapshot.evidence.units[`unit-page:${db.id}`] = { url: p.url, text: pageText.slice(0, 4000) };
      }
    } else if (status === "gone" || status === "off_market") {
      pinnedUnits.push({
        key: `unit-page:${db.id}`,
        name: db.name,
        bedrooms: db.bedrooms == null ? null : Number(db.bedrooms),
        bathrooms: db.bathrooms == null ? null : Number(db.bathrooms),
        area: null,
        floorPlanImageUrl: null,
        available: false,
        photos: [],
        offers: [],
        pinnedUnitId: db.id,
        fromUnitPage: p.url,
        unitPageGone: true,
        ...(status === "off_market" ? { offMarket: true } : {}),
        ...(confirmedGone ? { confirmedGone: true } : {}),
      });
    }

    const now = new Date().toISOString();
    await supabase
      .from("listing_unit_pages")
      .update({
        ...(keepCheckedAt ? {} : { last_checked_at: now }),
        last_status: status,
        last_error: error,
        ...(status === "ok" ? { last_seen_at: now } : {}),
        consecutive_failures: status === "failed" || status === "not_found" ? (p.consecutive_failures ?? 0) + 1 : 0,
      })
      .eq("id", p.id);
    results.push({ unitId: db.id, unit: unitLabel(db), url: p.url, status, error });
    console.log(`[unit-pages] ${listing.title ?? listing.address} / ${unitLabel(db)}: ${status}${error ? ` (${error})` : ""}`);
  }

  if (unreadUnitIds.length) snapshot.unreadUnitIds = unreadUnitIds;
  if (pinnedUnits.length) {
    // The building page's version of a pinned unit gives way to its own page.
    const pinnedIds = new Set(pinnedUnits.map((u) => u.pinnedUnitId));
    const pinnedDb = (dbUnits ?? []).filter((u) => pinnedIds.has(u.id)).map((u) => ({ ...u, unit_leases: [] }));
    /*
     * Not on a read of the landlord's list of open apartments: every
     * apartment it read is a page no unit has (the rest were skipped), so it
     * is never the same apartment as a pinned one. Matched by layout, a new
     * 1E was taken for an unnamed 1W of the same size and dropped (dev,
     * 2026-12-09).
     */
    const { pairs } = snapshot.indexDoc ? { pairs: [] } : matchUnits(snapshot.units ?? [], pinnedDb);
    const shadowed = new Set(pairs.filter((x) => x.db).map((x) => x.snap));
    snapshot.units = [...(snapshot.units ?? []).filter((u) => !shadowed.has(u)), ...pinnedUnits];
  }
  return { snapshot, pages: results };
}

/*
 * After a sync read the landlord's list of open apartments
 * (readers/linkIndex.js): an apartment first seen there that has a unit now
 * gets its Zillow page as that unit's own page, so from the next read on it
 * is read like the rest (daily, by code, its own unit). A unit that already
 * has a page keeps it. Returns how many pages were added.
 */
export async function attachIndexPages({ listingId, snapshot }) {
  const byKey = snapshot?.indexDoc?.pageByKey ?? {};
  if (!Object.keys(byKey).length) return 0;
  const [{ data: units }, pages] = await Promise.all([
    supabase.from("listing_units").select("id, name, bedrooms, bathrooms, area").eq("listing_id", listingId).is("deleted_at", null),
    unitPagesFor(listingId).catch(() => []),
  ]);
  const withPage = new Set(pages.map((p) => p.unit_id));
  const usedUrls = new Set(pages.map((p) => p.url));
  let added = 0;
  for (const [key, url] of Object.entries(byKey)) {
    if (usedUrls.has(url)) continue;
    // By name only ("Apt 1E" is 1E): two unnamed units of one layout are not told apart here.
    const matches = (units ?? []).filter((u) => !withPage.has(u.id) && u.name && bareName(u.name) === bareName(key.replace(/^n:/, "")));
    if (matches.length !== 1) continue;
    const r = await setUnitPage({ listingId, unitId: matches[0].id, rawUrl: url });
    if (r.ok) {
      added += 1;
      withPage.add(matches[0].id);
      console.log(`[unit-pages] ${listingId}: ${matches[0].name} now read from its own page ${url}`);
    }
  }
  return added;
}

/*
 * For the Agent tab: every unit on the listing with its page, if it has one.
 */
export async function unitPagesView(listingId) {
  const [{ data: units }, pages] = await Promise.all([
    supabase.from("listing_units").select("id, name, bedrooms, bathrooms, sort_order").eq("listing_id", listingId).is("deleted_at", null).order("sort_order", { ascending: true, nullsFirst: false }),
    unitPagesFor(listingId).catch(() => []),
  ]);
  const byUnit = new Map(pages.map((p) => [p.unit_id, p]));
  return (units ?? []).map((u) => {
    const p = byUnit.get(u.id);
    return {
      unitId: u.id,
      unit: unitLabel(u),
      page: p ? { url: p.url, status: p.last_status, error: p.last_error, lastCheckedAt: p.last_checked_at, lastSeenAt: p.last_seen_at } : null,
    };
  });
}
