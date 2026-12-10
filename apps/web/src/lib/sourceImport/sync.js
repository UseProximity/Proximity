/*
 * The recurring source sync.
 *
 * Every published listing with a source URL has a monitor row saying when it
 * is next due. syncMonitor reads one the same way an import reads it
 * (readProperty), keeps the snapshot, and if anything about the units or
 * prices changed applies it under the sync rules in apply.js.
 *
 * Three rhythms (Wyatt, 2026-11-12):
 *   daily     units, leases, prices and availability, plus the specials the
 *             website shows (they come and go fast)
 *   Sunday    the deep read, which also brings photos and floor plan drawings
 *   Monday    the knowledge read: the whole site into what Proxy knows
 *             (lib/agents/pages.js readWholeSite, queued by
 *             lib/agents/sync.js runWeeklyKnowledge)
 *
 * Since the per-listing agents (PRD v3) the daily batch runs each listing as
 * its own job in the import lanes (lib/agents/sync.js); runSourceSync, which
 * reads listings one after another, remains for an admin's on-demand run and
 * for the unscheduled /api/cron/source-sync route.
 *
 * The interval lives on the monitor (check_interval_days, default 1 since
 * the agents), so moving a landlord to weekly is a column update.
 */
import { loadRecipes, saveMadeRecipe, noteRecipeRun, recipesOn } from "./recipeStore.js";
import { awaitingSecondRead } from "./shadowStore.js";
import supabase from "@/lib/supabase";
import { getBaseUrl, needsLook, sendSourceSyncDigestEmail, sendSourceSyncFailureEmail, sendSourceSyncSkippedEmail } from "@/lib/email";
import { isNeverSourceUrl, sourceKindEnabled, isPublishedDocUrl } from "@/lib/sourceSync/classify";
import { isAppfolioListings } from "./readers/appfolio.js";
import { readProperty, DraftFetchError } from "./read.js";
import { nextSundayCheckAt } from "./readers/portalWalkParse.js";
import { applySnapshot } from "./apply.js";
import { fingerprint, summarize, makeSnapshot } from "./snapshot.js";
import { syncSpecials, markStaleSources } from "@/lib/agents/pages";
import { ensureAgent } from "@/lib/agents/store";
import { mergeUnitPages, unitPagesFor, attachIndexPages } from "@/lib/sourceSync/unitPages";
import { givenSiteFilterFor } from "@/lib/sourceSync/givenSites";
import { hiddenRentsMissing, touchHiddenRents } from "@/lib/listings/hiddenRents";

export const ALERT_TO = (process.env.SOURCE_SYNC_ALERT_EMAIL || "info@useproximity.org,o.wyatt@wustl.edu")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

export const DEFAULT_INTERVAL_DAYS = 1;
const MAX_BACKOFF_DAYS = 14;

/*
 * When a monitor is next due. The daily cron runs at 09:00 UTC and each check
 * finishes a few minutes after it, so "exactly one day later" was a few minutes
 * past the next run: the source was skipped and only read every other day. The
 * next check is therefore set SCHEDULE_SLACK_MS early, so a daily source is due
 * at every daily run (Wyatt, 2026-11-07).
 */
export const SCHEDULE_SLACK_MS = 6 * 60 * 60 * 1000;

/*
 * The weekly deep read (Wyatt, 2026-11-11): on Sunday's run every listing is
 * read much further into its site (read.js explore), the same day walked
 * leasing portals refresh. Admins can ask for one any time.
 */
export const isDeepDay = (now = new Date()) => now.getUTCDay() === 0;

/*
 * The time one sync gives the read, out of a five-minute function: the rest
 * is for applying and the knowledge pass. Past KNOWLEDGE_CUTOFF_MS the
 * knowledge pass waits for the next run.
 */
const READ_BUDGET_MS = 210000;
const KNOWLEDGE_CUTOFF_MS = 200000;
/*
 * Jev's checks stop asking this long into the run, whatever their own
 * budget, so a long read plus the checks never runs the five-minute function
 * out before the changes are saved (PR 483 review). Any it did not reach are
 * scored as unchecked and asked again on the next read.
 */
const JEV_CUTOFF_MS = 225000;
export const nextCheckAt = (days, now = Date.now()) => new Date(now + days * 86400000 - SCHEDULE_SLACK_MS).toISOString();
const plusDays = (days) => nextCheckAt(days);

// The listing's page answering these is gone, once it still does a day later.
const PAGE_GONE_CODES = new Set(["http_404", "http_410"]);

/* A read of a page that is gone: no units, and the list is complete, so every live lease is withdrawn. */
function pageGoneSnapshot({ url, listing }) {
  const snapshot = makeSnapshot({ sourceUrl: url, indexUrl: null, platform: "gone", confidence: "high", unitListComplete: true, property: { name: listing.title ?? null, address: listing.address ?? null }, units: [], notes: [] });
  snapshot.trace = { pages: [], refused: [], reader: "gone" };
  snapshot.pageGone = true;
  return snapshot;
}

// The second 404 must come at least this long after the first: a day's read, not a second click.
const GONE_AFTER_MS = 18 * 60 * 60 * 1000;

/* Whether another listing's monitor syncs from the same page. */
async function sharedSource(m) {
  const { count } = await supabase.from("listing_source_monitors").select("id", { count: "exact", head: true }).eq("source_url", m.source_url).neq("id", m.id);
  return (count ?? 0) > 0;
}

/* A building page that could not be read today: no units, nothing known, so nothing is withdrawn from it. */
function sourceUnreadSnapshot({ url, listing, why }) {
  const snapshot = makeSnapshot({ sourceUrl: url, indexUrl: null, platform: "none", confidence: "low", unitListComplete: false, property: { name: listing.title ?? null, address: listing.address ?? null }, units: [], notes: [] });
  snapshot.trace = { pages: [], refused: [], reader: "none", codeOnly: true };
  snapshot.sourceError = why;
  return snapshot;
}

const EMPTY_READ_NOTE = "empty read";

/*
 * Whether this reader has itself found units for this monitor in the last
 * 60 days: units read from their own pages do not count (release 514
 * review), so the count is the reader's, kept before they are merged in.
 */
async function platformHadUnits(monitorId, platform) {
  if (!platform) return false;
  const { data } = await supabase.from("listing_source_snapshots").select("id").eq("monitor_id", monitorId).eq("ok", true)
    .eq("normalized->>platform", platform).gt("normalized->readerUnitCount", 0).gte("created_at", new Date(Date.now() - 60 * 86400000).toISOString()).limit(1);
  return !!data?.length;
}

/* Whether this monitor's empty read already had its deep retry in the last week. */
async function deepRetriedThisWeek(monitorId) {
  const { data } = await supabase.from("listing_source_snapshots").select("id").eq("monitor_id", monitorId).eq("ok", false)
    .like("error", `${EMPTY_READ_NOTE} (deep)%`).gte("created_at", new Date(Date.now() - 7 * 86400000).toISOString()).limit(1);
  return !!data?.length;
}

/* How many live, published leases the listing shows students today. */
async function liveLeaseCount(listingId) {
  const { data } = await supabase
    .from("listing_units")
    .select("id, unit_leases(id, unavailable, is_active, deleted_at, published_at)")
    .eq("listing_id", listingId)
    .is("deleted_at", null);
  return (data ?? []).flatMap((u) => u.unit_leases ?? []).filter((l) => !l.deleted_at && l.is_active && !l.unavailable && l.published_at).length;
}

/*
 * A published listing with a source URL and no monitor row gets one. The 36
 * prod listings whose source URLs were set by hand before any sync existed
 * are the case: nothing ever wrote their monitors.
 */
export async function ensureMonitors() {
  const { data: rows } = await supabase
    .from("listings")
    .select("id, source_url, source_kind, listing_source_monitors!listing_id(id)")
    .not("source_url", "is", null)
    .is("deleted_at", null)
    .not("published_at", "is", null);
  const missing = (rows ?? []).filter((l) => !(l.listing_source_monitors ?? []).length && !isNeverSourceUrl(l.source_url));
  if (!missing.length) return 0;
  const { error } = await supabase.from("listing_source_monitors").upsert(
    missing.map((l) => ({ listing_id: l.id, source_url: l.source_url, source_kind: l.source_kind ?? "own_site", enabled: true, auto_apply: true })),
    { onConflict: "listing_id" }
  );
  if (error) console.error("[source-sync] ensureMonitors:", error.message);
  else console.log(`[source-sync] created ${missing.length} monitor${missing.length === 1 ? "" : "s"} for listings with a source URL`);
  return missing.length;
}

const MONITOR_SELECT = "id, listing_id, source_url, source_kind, index_url, enabled, auto_apply, check_interval_days, next_check_at, last_checked_at, last_status, consecutive_failures, muted_until, last_fingerprint, portal, listings!listing_id(id, title, address, published_at, deleted_at)";

export async function dueMonitors({ listingId = null, limit = 30, force = false } = {}) {
  let q = supabase
    .from("listing_source_monitors")
    .select(MONITOR_SELECT)
    .order("next_check_at", { ascending: true, nullsFirst: true })
    .limit(limit);
  if (listingId) q = q.eq("listing_id", listingId);
  else {
    q = q.eq("enabled", true).or(`next_check_at.is.null,next_check_at.lte.${new Date().toISOString()}`);
  }
  const { data, error } = await q;
  if (error) throw new Error(`monitors: ${error.message}`);
  return (data ?? []).filter((m) => {
    const l = m.listings;
    if (!l || l.deleted_at) return false;
    if (!force) {
      if (l.published_at === null) return false; // drafts are never synced
      if (m.muted_until && new Date(m.muted_until) > new Date()) return false;
      if (!sourceKindEnabled(m.source_kind)) return false;
    }
    return true;
  });
}

export async function monitorFor(listingId) {
  const { data, error } = await supabase.from("listing_source_monitors").select(MONITOR_SELECT).eq("listing_id", listingId).maybeSingle();
  // Loud, not null: a missing column once made every website look absent.
  if (error) console.error("[source-sync] monitor lookup:", error.message);
  return data ?? null;
}

async function keepSnapshot(monitorId, { ok, snapshot = null, error = null }) {
  // The snapshot minus photo lists, which are long and not what a diff needs.
  const normalized = snapshot
    ? { ...snapshot, evidence: undefined, recipe: snapshot.recipe ? { ...snapshot.recipe, made: snapshot.recipe.made ? true : null } : undefined, property: { ...snapshot.property, photos: snapshot.property.photos.length }, units: snapshot.units.map((u) => ({ ...u, photos: u.photos.length })) }
    : null;
  await supabase.from("listing_source_snapshots").insert({
    monitor_id: monitorId,
    ok,
    normalized,
    rollup: snapshot ? summarize(snapshot) : null,
    unit_count: snapshot?.units.length ?? null,
    error: error ? String(error).slice(0, 500) : null,
  });
}

/*
 * Photos or floor plan drawings the website has that the listing is missing:
 * `any` when there is something to fill, `overdue` when it has waited a week
 * (the listing, or the unit, is more than seven days old).
 */
async function photoGaps(listingId, snapshot) {
  const sitePhotos = (snapshot.property?.photos?.length ?? 0) > 0;
  const unitPhotos = (snapshot.units ?? []).some((u) => u.photos?.length);
  const drawings = (snapshot.units ?? []).some((u) => u.floorPlanImageUrl);
  if (!sitePhotos && !unitPhotos && !drawings) return { any: false, overdue: false };
  const [{ data: listing }, { data: units }, { data: images }] = await Promise.all([
    supabase.from("listings").select("created_at").eq("id", listingId).maybeSingle(),
    supabase.from("listing_units").select("id, created_at, floor_plan_image_url").eq("listing_id", listingId).is("deleted_at", null),
    supabase.from("listing_images").select("unit_id, source").eq("listing_id", listingId),
  ]);
  const weekAgo = Date.now() - 7 * 86400000;
  const old = (row) => row?.created_at && new Date(row.created_at).getTime() < weekAgo;
  const withPhotos = new Set((images ?? []).filter((i) => i.source !== "street_view").map((i) => i.unit_id ?? "property"));
  const missing = [];
  if (sitePhotos && !withPhotos.has("property")) missing.push(listing);
  for (const u of units ?? []) {
    if ((unitPhotos && !withPhotos.has(u.id)) || (drawings && !u.floor_plan_image_url)) missing.push(u);
  }
  return { any: missing.length > 0, overdue: missing.some(old) };
}

/*
 * Sync one monitor. Returns the digest row for it. Never throws: a failure
 * is recorded on the monitor (with backoff) and returned as status "failed".
 *   force       read even if the fingerprint is unchanged
 *   autoApply   false records every structural change as open (the landlord
 *               reviews them) and applies nothing
 *   onStep      progress text, for a job
 *   knowledge   also read the website's specials into the listing's
 *               knowledge (default); everything else it knows is the
 *               Monday read's job
 */
export async function syncMonitor(m, { force = false, autoApply = null, onStep = () => {}, knowledge = true, email = true, actorId = null, deep = null } = {}) {
  const listing = m.listings;
  const label = listing.title ?? listing.address;
  const interval = m.check_interval_days || DEFAULT_INTERVAL_DAYS;
  const started = Date.now();
  const baseUrl = getBaseUrl();
  const goDeep = deep ?? isDeepDay();
  try {
    await ensureAgent(listing.id);
    // Only the sites the landlord gave us (Wyatt, 2026-11-07).
    const allowUrl = await givenSiteFilterFor(listing.id);
    // Pages that are a unit's own page are read once, by mergeUnitPages, not again from the landlord's list.
    const unitPageUrls = (await unitPagesFor(listing.id).catch(() => [])).filter((p) => p.enabled).map((p) => p.url);
    const read = ({ deep: readDeep, daily }) => readProperty({
      allowUrl,
      pastedUrl: m.index_url ?? m.source_url,
      target: { name: listing.title ?? listing.address, address: listing.address, url: m.source_url, levelUrl: m.index_url },
      knownPortal: m.portal ?? null,
      deep: readDeep,
      daily,
      recipeFor: (platformKey) => loadRecipes(listing.id, platformKey),
      deadline: started + READ_BUDGET_MS,
      // Nothing is applied while a portal walk is unfinished, so the read
      // stops there and leaves the run's time to the walk.
      stopWhenPending: true,
      skipUrls: unitPageUrls,
      onStep,
    });
    let snapshot;
    try {
      // Every day but the weekly deep read: code reads, no model (recipes).
      snapshot = await read({ deep: goDeep, daily: !goDeep && recipesOn() });
    } catch (err) {
      /*
       * The listing's own page answers 404 or 410 (Wyatt, 2026-12-09): the
       * first time it is noted and nothing changes; when it still says so a
       * day or more later, the page is gone, and the listing's leases are
       * withdrawn (never deleted; they come back if the page does). Runs in
       * between (a landlord's Sync now) neither confirm it nor restart the
       * clock. Only for a page that is this listing's alone: a company's list
       * page, a landlord's published list or a page other listings also sync
       * from going dead says the source broke, not that this home was let.
       */
      const code = err instanceof DraftFetchError ? err.code : null;
      const ownPage = PAGE_GONE_CODES.has(code) && !m.index_url && !isPublishedDocUrl(m.source_url) && !isAppfolioListings(m.source_url) && !(await sharedSource(m));
      if (ownPage) {
        const firstAt = m.last_status === "not_found" && m.last_checked_at ? Date.parse(m.last_checked_at) : null;
        if (!firstAt || Date.now() - firstAt < GONE_AFTER_MS) {
          const note = `The listing's page answered ${code.replace("http_", "")}. If it still says so on tomorrow's read, the listing's leases are taken down`;
          // The first 404 keeps its time, so the day is counted from it.
          console.log(`[source-sync] ${label}: ${note}`);
          if (unitPageUrls.length) {
            // Units with pages of their own are still read today; the monitor keeps saying not_found (release 514 review).
            snapshot = sourceUnreadSnapshot({ url: m.source_url, listing, why: `the page answered ${code.replace("http_", "")}` });
            snapshot.notFound = { firstAt, note };
          } else {
            await supabase.from("listing_source_monitors").update({ ...(firstAt ? {} : { last_checked_at: new Date().toISOString() }), last_status: "not_found", last_error: note, next_check_at: plusDays(interval) }).eq("id", m.id);
            return { listingId: listing.id, listing: label, status: "not_found", note, error: note, seconds: Math.round((Date.now() - started) / 1000), applied: [], held: [], denied: [], pages: [], unitPages: [] };
          }
        } else snapshot = pageGoneSnapshot({ url: m.source_url, listing });
      } else if (unitPageUrls.length) {
        /*
         * The building's page (or the landlord's list) could not be read, but
         * its units have pages of their own: those are still read today, and
         * the team sees that the source did not answer.
         */
        const why = code ? `fetch failed (${code})` : String(err?.message ?? "read failed");
        console.warn(`[source-sync] ${label}: source not read (${why}); reading the units' own pages`);
        snapshot = sourceUnreadSnapshot({ url: m.index_url ?? m.source_url, listing, why });
      } else throw err;
    }
    if (snapshot.portal) await supabase.from("listing_source_monitors").update({ portal: snapshot.portal }).eq("id", m.id);
    // The recipe this read used or worked out (recipeStore.js).
    await noteRecipeRun({ info: snapshot.recipe });
    await saveMadeRecipe({ listingId: listing.id, info: snapshot.recipe });
    // A site no recipe can read: the daily sync leaves the listing as it is,
    // except for units with pages of their own, which are still read today.
    if (snapshot.dailySkipped && unitPageUrls.length) {
      snapshot.units = [];
      snapshot.sourceError = "code cannot read this website on a weekday";
    } else if (snapshot.dailySkipped) {
      const note = "This website is read on the weekly deep read only: code cannot read its units, and the daily sync uses no model";
      // "skipped", not "ok": nothing was read today (Ben, 2026-12-09).
      await supabase.from("listing_source_monitors").update({ last_checked_at: new Date().toISOString(), last_status: "skipped", last_error: null, consecutive_failures: 0, next_check_at: plusDays(interval) }).eq("id", m.id);
      console.log(`[source-sync] ${label}: ${note}`);
      return { listingId: listing.id, listing: label, status: "skipped", platform: "none", confidence: "low", seconds: Math.round((Date.now() - started) / 1000), applied: [], held: [], denied: [], holdReason: null, refused: snapshot.trace?.refused ?? [], summary: null, pages: [], unitPages: [], note, dailySkipped: true };
    }
    /*
     * A leasing portal too large to walk in one run: what it has so far is
     * on the monitor and the listing is due again at once, so the next run
     * carries on. Nothing is compared or applied from half a price list.
     */
    if (snapshot.portalPending) {
      const p = snapshot.portal?.progress;
      const note = `Leasing portal part read: ${p?.priced?.length ?? 0} of ${Object.keys(p?.units ?? {}).length} apartments priced, continuing on the next run`;
      onStep(note);
      await supabase
        .from("listing_source_monitors")
        .update({ last_checked_at: new Date().toISOString(), last_status: "ok", last_error: null, consecutive_failures: 0, next_check_at: new Date().toISOString() })
        .eq("id", m.id);
      console.log(`[source-sync] ${label}: ${note}`);
      // No summary: nothing was read from the website, which is not the same as a page with no units on it.
      return { listingId: listing.id, listing: label, status: "ok", platform: snapshot.platform, confidence: snapshot.confidence, seconds: Math.round((Date.now() - started) / 1000), applied: [], held: [], denied: [], holdReason: null, refused: snapshot.trace?.refused ?? [], summary: null, pages: [], unitPages: [], note, portalPending: true };
    }
    // Units with their own page: read those pages alone and trust them for
    // their unit (lib/sourceSync/unitPages.js).
    // What the website's own reader found, before units' own pages are merged in (platformHadUnits).
    snapshot.readerUnitCount = (snapshot.units ?? []).length;
    let { pages: unitPages } = await mergeUnitPages({ listing, snapshot, onStep, daily: !goDeep && recipesOn() });
    /*
     * A read that found no units on a listing that shows some (Ben,
     * 2026-12-09: 11 of 72 monitored listings, about 290 live units, were
     * not seen by the sync all week, units loading in a widget). Usually a
     * failed read, not a let building. It is believed only when the same
     * reader has found this listing's units before and the read is a whole,
     * confident list (a fully let building on its feed, or an AppFolio list
     * with nothing left at this address); an AppFolio list that never had an
     * apartment here is an address it does not match, not a let building.
     * Otherwise the sync tries once more with a deep read (the model may read
     * the page), at most once a week per listing, since the daily sync
     * otherwise calls no model; if that finds none either, nothing is
     * applied and the monitor says empty_read.
     */
    if (!snapshot.pageGone && !(snapshot.units ?? []).length && !(snapshot.unreadUnitIds ?? []).length && (await liveLeaseCount(listing.id)) > 0) {
      const readerKnown = await platformHadUnits(m.id, snapshot.platform);
      const believed = readerKnown && ((snapshot.unitListComplete && snapshot.confidence === "high") || snapshot.listRead);
      // Believed: the read says nothing is left, so apply.js treats it as a read of lettings (release 514 review).
      if (believed) snapshot.believedEmpty = true;
      if (!believed) {
        let retried = null;
        const retryAllowed = !goDeep && !snapshot.listRead && Date.now() - started < READ_BUDGET_MS - 90000 && !(await deepRetriedThisWeek(m.id));
        if (retryAllowed) {
          onStep("No apartments read; reading the website more deeply");
          retried = await read({ deep: true, daily: false }).catch((e) => {
            console.warn(`[source-sync] ${label}: deeper read failed: ${e?.message}`);
            return null;
          });
          if (retried?.portalPending) retried = null;
          // Noted whatever it found, so the next deep retry waits a week either way.
          await keepSnapshot(m.id, { ok: false, error: `${EMPTY_READ_NOTE} (deep): ${retried ? `${(retried.units ?? []).length} unit(s) on the deep read` : "the deep read failed"}` });
          if (retried) {
            retried.readerUnitCount = (retried.units ?? []).length;
            ({ pages: unitPages } = await mergeUnitPages({ listing, snapshot: retried, onStep, daily: false }));
          }
        }
        if (!retried || !(retried.units ?? []).length) {
          const note = snapshot.listRead
            ? "The vacancy list was read, but it has never shown an apartment at this listing's address, so it may not match it. Nothing was changed"
            : `No apartments read from the website${retried ? ", even on a deeper read" : retryAllowed ? "" : " (the deeper read runs once a week)"}, while the listing shows some. Nothing was changed`;
          await keepSnapshot(m.id, { ok: false, error: `${EMPTY_READ_NOTE}: ${note}` });
          await supabase.from("listing_source_monitors").update({ last_checked_at: new Date().toISOString(), last_status: "empty_read", last_error: note, consecutive_failures: (m.consecutive_failures ?? 0) + 1, next_check_at: plusDays(interval) }).eq("id", m.id);
          console.warn(`[source-sync] ${label}: ${note}`);
          return { listingId: listing.id, listing: label, status: "empty_read", error: note, platform: snapshot.platform, seconds: Math.round((Date.now() - started) / 1000), applied: [], held: [], denied: [], pages: [], unitPages };
        }
        console.log(`[source-sync] ${label}: deeper read found ${retried.units.length} unit(s)`);
        snapshot = retried;
      }
    }
    await keepSnapshot(m.id, { ok: true, snapshot });
    const fp = fingerprint(snapshot);
    // Photos weekly (Wyatt, 2026-11-12): the deep read, or a sync someone
    // asked for, adds them. A unit or listing that has waited a week without
    // any (its Sunday read did not run or was held) gets them on its next
    // sync. The fingerprint leaves photos out, so a run that could fill a gap
    // applies rather than stopping at "unchanged"; one with nothing to fill
    // stops there as usual.
    const gaps = await photoGaps(listing.id, snapshot).catch(() => ({ any: false, overdue: false }));
    const images = goDeep || force || gaps.overdue;
    // An unpriced listing with no hidden prices yet takes one full pass even
    // on an unchanged page, so its website prices get saved (PR 474 review).
    // A complete weekly read always applies, even when it matches the last
    // read: weekday code reads never withdraw a unit they did not find, so
    // this is the run that takes a gone unit's leases down (PR 483 review).
    const completeWeekly = goDeep && !!snapshot.unitListComplete;
    const sameAsLast = !force && !completeWeekly && m.last_fingerprint === fp && !(images && gaps.any);
    // A withdrawal the scores left for its second read is read again even on an unchanged page.
    const unchanged = sameAsLast && !(await hiddenRentsMissing(listing.id)) && !(await awaitingSecondRead(listing.id));
    let result = null;
    // Same website as last time: its prices are still showing, so the hidden
    // copies the last full read of it saved stay fresh for matchmaking (that
    // read deleted or detached the rest; applySnapshot).
    if (unchanged) await touchHiddenRents(listing.id, [snapshot.sourceUrl, m.source_url]);
    if (!unchanged) {
      onStep("Saving");
      result = await applySnapshot({ snapshot, listingId: listing.id, mode: "sync", monitorId: m.id, autoApply: autoApply ?? m.auto_apply !== false, listingLabel: label, userId: actorId, churnGuard: !force, images, jevDeadline: started + JEV_CUTOFF_MS });
      // Skipped for churn: the team hears at once, the first day in a row.
      if (result?.churn && m.last_status !== "suppressed") {
        await sendSourceSyncSkippedEmail({ to: ALERT_TO, listing: label, listingId: listing.id, sourceUrl: m.source_url, touched: result.churn.touched, existing: result.churn.existing, newUnits: result.churn.newUnits, units: result.churn.units, baseUrl }).catch((e) => console.error("[source-sync] skipped email:", e?.message));
      }
    }
    // An apartment first seen on the landlord's list: its Zillow page becomes that unit's own page,
    // on any run, changed or not (a unit approved later still gets its page; PR 512 review).
    if (snapshot.indexDoc?.pageByKey) await attachIndexPages({ listingId: listing.id, snapshot }).catch((e) => console.error("[source-sync] index pages:", e?.message));
    let pages = [];
    const late = Date.now() - started > KNOWLEDGE_CUTOFF_MS;
    if (knowledge && late) console.log(`[source-sync] ${label}: read ran long, specials go into knowledge on the next run`);
    // Specials go into knowledge on the weekly read only: the daily sync
    // calls no model (Wyatt, 2026-11-24), and a special that changed or
    // vanished midweek waits for Sunday rather than being guessed at.
    if (knowledge && !late && (goDeep || !recipesOn())) {
      onStep("Checking the website's specials");
      const specials = await syncSpecials({ listingId: listing.id, concessions: snapshot.property?.concessions ?? [], sourceUrl: snapshot.sourceUrl ?? m.source_url, actorId }).catch((e) => ({ url: m.source_url, error: String(e?.message ?? e).slice(0, 300) }));
      if (specials) pages = [specials];
    }
    // A first 404 whose units were still read from their own pages: the monitor says not_found, its day counted from the first one.
    const nf = snapshot.notFound ?? null;
    const status = nf ? "not_found" : unchanged ? "unchanged" : result?.holdReason ? "suppressed" : result?.applied.length ? "changed" : "ok";
    await supabase
      .from("listing_source_monitors")
      .update({
        ...(nf?.firstAt ? {} : { last_checked_at: new Date().toISOString() }),
        last_extracted_at: new Date().toISOString(),
        last_status: status,
        // A leasing portal that read nothing is not a failed sync (the
        // listing keeps its prices), but the team should see it.
        last_error: nf ? nf.note : snapshot.sourceError ? `Website not read today (${snapshot.sourceError}); the units' own pages were` : snapshot.portalUnread ? `Leasing portal not read: ${snapshot.portalUnread}`.slice(0, 500) : null,
        consecutive_failures: 0,
        last_fingerprint: fp,
        // A listing priced by a leasing portal is refreshed weekly, on
        // Sunday (Wyatt, 2026-11-10): the walk is slow and costs renders.
        next_check_at: snapshot.portal?.walked ? nextSundayCheckAt(Date.now(), SCHEDULE_SLACK_MS) : plusDays(interval),
      })
      .eq("id", m.id);
    await supabase.from("listing_agents").update({ last_sync_at: new Date().toISOString() }).eq("listing_id", listing.id);
    const item = {
      listingId: listing.id,
      listing: label,
      status,
      deep: goDeep,
      platform: snapshot.platform,
      confidence: snapshot.confidence,
      unitListComplete: !!snapshot.unitListComplete,
      seconds: Math.round((Date.now() - started) / 1000),
      applied: result?.applied ?? [],
      held: result?.held ?? [],
      denied: result?.denied ?? [],
      deniedNew: result?.deniedNew ?? 0,
      holdReason: result?.holdReason ?? null,
      refused: snapshot.trace?.refused ?? [],
      summary: summarize(snapshot),
      pages,
      unitPages,
      portalUnread: snapshot.portalUnread ?? null,
      portalUnreadKept: snapshot.portalUnreadKept ?? null,
    };
    console.log(`[source-sync] ${label}: ${status} (${snapshot.platform}, ${item.seconds}s, ${pages.filter((p) => p.written).length} page${pages.length === 1 ? "" : "s"} with new knowledge)`);
    return item;
  } catch (err) {
    const code = err instanceof DraftFetchError ? err.code : null;
    const failures = (m.consecutive_failures ?? 0) + 1;
    const message = code ? `fetch failed (${code})` : err?.message ?? "sync failed";
    await keepSnapshot(m.id, { ok: false, error: message });
    await supabase
      .from("listing_source_monitors")
      .update({
        last_checked_at: new Date().toISOString(),
        last_status: code ? "fetch_failed" : "parse_failed",
        last_error: message.slice(0, 500),
        consecutive_failures: failures,
        next_check_at: plusDays(Math.min(interval * (failures + 1), MAX_BACKOFF_DAYS)),
      })
      .eq("id", m.id);
    // The monitored pages share the failure count; after a few in a row their
    // facts are stale. Other page sources (a link from an answer) are not touched.
    await supabase.from("listing_sources").update({ consecutive_failures: failures, last_status: code ? "fetch_failed" : "parse_failed", last_error: message.slice(0, 500), last_checked_at: new Date().toISOString() })
      .eq("listing_id", listing.id).eq("kind", "page").in("url", [m.source_url, m.index_url].filter(Boolean));
    const stale = await markStaleSources(listing.id);
    console.error(`[source-sync] ${label}: ${message}${stale ? ` (${stale} source${stale === 1 ? "" : "s"} now stale)` : ""}`);
    if (email) {
      try {
        await sendSourceSyncFailureEmail({ to: ALERT_TO, listing: label, listingId: listing.id, sourceUrl: m.source_url, error: message, failures, baseUrl });
      } catch (e) {
        console.error("[source-sync] failure email:", e?.message);
      }
    }
    return { listingId: listing.id, listing: label, status: "failed", error: message, failures, applied: [], held: [], pages: [] };
  }
}

/*
 * Run the sync inline, listing after listing. Returns { checked, items }.
 *   listingId  one listing, on demand
 *   force      run it even if not due, muted, or still a draft
 */
export async function runSourceSync({ listingId = null, limit = 30, force = false, email = true, deep = null } = {}) {
  await ensureMonitors();
  const monitors = await dueMonitors({ listingId, limit, force });
  const items = [];
  for (const m of monitors) items.push(await syncMonitor(m, { force, email, deep }));

  // One digest per run, when there is anything to say.
  if (email && items.some(needsLook)) {
    try {
      await sendSourceSyncDigestEmail({ to: ALERT_TO, items, baseUrl: getBaseUrl() });
    } catch (e) {
      console.error("[source-sync] digest email:", e?.message);
    }
  }
  return { checked: monitors.length, items };
}
