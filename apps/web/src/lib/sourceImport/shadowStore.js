/*
 * Saving shadow scores (shadow.js) for one sync run. Best effort: a failure
 * is logged and never touches the sync. Off with SYNC_SHADOW_SCORES=false.
 */

import { randomUUID } from "node:crypto";
import supabase from "@/lib/supabase";
import { shadowRows, streaksFrom, runSeen, onPlatforms, releasesBatch, heldForSecondRead, RUN_MARKER } from "./shadow.js";
import { jevPass } from "./jevPass.js";
import { jevThresholdsInForce } from "./jevThresholds.js";

export const shadowScoresOn = () => String(process.env.SYNC_SHADOW_SCORES ?? "").toLowerCase() !== "false";

/*
 * The switch (stage 3): when on, the ledger's verdict decides each change of
 * a daily sync in place of the rules in syncPolicy.js and the churn guard.
 * Off unless SYNC_LEDGER_DECIDES=true.
 */
export const ledgerDecidesAll = () => shadowScoresOn() && String(process.env.SYNC_LEDGER_DECIDES ?? "").toLowerCase() === "true";
/*
 * Listing by listing first (Wyatt, 2026-12-09): SYNC_LEDGER_LISTINGS is a
 * comma list of listing ids the ledger decides for while the switch is off
 * for everyone else (Roberts Realty's 12 listings to start).
 */
export const ledgerListingIds = () => (shadowScoresOn() ? String(process.env.SYNC_LEDGER_LISTINGS ?? "").split(",").map((x) => x.trim()).filter(Boolean) : []);
/*
 * Reader type by reader type (Wyatt, 2026-12-10): SYNC_LEDGER_PLATFORMS is a
 * comma list of reader platforms (as listing_sync_scores.platform names them,
 * e.g. sightmap, rentcafe-embedded+securecafe) whose runs the ledger decides.
 * A run counts only when every change in it came from a listed platform; a
 * run that mixes in any other reader keeps the rules.
 */
export const ledgerPlatforms = () => (shadowScoresOn() ? String(process.env.SYNC_LEDGER_PLATFORMS ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean) : []);
export const runOnLedgerPlatforms = (platforms) => onPlatforms(platforms, ledgerPlatforms());
export const ledgerPilotListing = (listingId) => !!listingId && ledgerListingIds().includes(String(listingId));
/*
 * Whether the ledger decides this run. Pass the run's platforms when known;
 * without them only the global switch and the listing list count.
 */
export const ledgerDecides = (listingId = null, platforms = null) =>
  ledgerDecidesAll() || ledgerPilotListing(listingId) || (!!platforms && runOnLedgerPlatforms(platforms));

export const ledgerReleasesBatch = (rows) => releasesBatch(rows, ledgerPlatforms());

/* When the landlord last set each lease, unit and property field, by scope id. */
async function landlordEditTimes(listingId) {
  const { data, error } = await supabase.from("listing_facts").select("field_key, scope_level, scope_id, updated_at")
    .eq("listing_id", listingId).eq("section", "core").eq("landlord_set", true).eq("is_current", true).limit(2000);
  if (error) throw new Error(`landlord edits: ${error.message}`);
  const out = new Map();
  const later = (k, t) => { if (!out.has(k) || out.get(k) < t) out.set(k, t); };
  for (const f of data ?? []) {
    if ((f.scope_level === "lease" || f.scope_level === "unit") && f.scope_id) later(f.scope_id, f.updated_at);
    else if (f.scope_level === "property" && f.field_key.startsWith("core.property.")) later(`property:${f.field_key.slice("core.property.".length)}`, f.updated_at);
  }
  /*
   * An Undo is that person's edit: they put their own value back. Applying a
   * website change by hand is not (the listing then says what the website
   * says); counting the team's launch-review approvals as landlord edits
   * once made a plain price move on 4321 Grove need to beat a "fresh edit".
   */
  const { data: acted } = await supabase.from("listing_source_events").select("detail").eq("listing_id", listingId).not("detail->undone", "is", null).limit(1000);
  for (const e of acted ?? []) {
    const scope = e.detail?.leaseId ?? e.detail?.unitId ?? null;
    if (scope && e.detail?.undone?.at) later(scope, e.detail.undone.at);
  }
  return out;
}

/*
 * Every row a query matches, up to `max`, in pages: PostgREST returns at most
 * 1000 rows a request whatever .limit() asks for (PR 483 review). The query
 * must be ordered so the pages do not overlap.
 */
const PAGE = 1000;
export async function allRows(query, max = 20000) {
  const rows = [];
  for (let from = 0; from < max; from += PAGE) {
    const { data, error } = await query.range(from, Math.min(from + PAGE, max) - 1);
    if (error) return { data: rows, error };
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return { data: rows, error: null };
}

/*
 * Every run saves one marker row. A run that planned no changes still breaks
 * a "seen N reads in a row" streak like any other run (PR 483 review), and
 * the marker's new_value records what the read saw (PR 508 review):
 *   { complete, seenUnits }  whether it saw the website's whole unit list,
 *                            and the listing units it paired
 * so a read that missed a unit never counts as seeing it gone.
 */
export { RUN_MARKER };

async function priorRunsFor(listingId) {
  const { data, error } = await allRows(supabase.from("listing_sync_scores").select("run_id, run_at, change_key, unit_key, lease_id, unit_id, field, new_value")
    .eq("listing_id", listingId).gte("run_at", new Date(Date.now() - 21 * 86400000).toISOString())
    .order("run_at", { ascending: false }).order("id"), 5000);
  if (error) throw new Error(`prior runs: ${error.message}`);
  const { priorRuns, priorRunsSeen } = streaksFrom(data);
  // What the website has said before about each lease or unit (shadow.js saidOtherwiseBefore).
  const priorValues = new Map();
  for (const r of data ?? []) {
    if (r.change_key === RUN_MARKER) continue;
    const k = r.lease_id ?? r.unit_id ?? "";
    if (!priorValues.has(k)) priorValues.set(k, []);
    priorValues.get(k).push({ field: r.field ?? null, value: r.new_value ?? null });
  }
  return { priorRuns, priorRunsSeen, priorValues };
}

async function saveRunMarker(listingId, monitorId, { runId = randomUUID(), runAt = new Date().toISOString(), seen = null } = {}) {
  const { error } = await supabase.from("listing_sync_scores").insert({
    run_id: runId, run_at: runAt, listing_id: listingId, monitor_id: monitorId ?? null,
    change_key: RUN_MARKER, kind: RUN_MARKER, action: "none", source: RUN_MARKER, platform: RUN_MARKER,
    trust: 0, read_quality: 0, right_thing: 0, freshness: 0, score: 0, current_score: 0, need: 0, bar: 0,
    ledger_apply: false, policy_apply: false, new_value: seen,
  });
  if (error) console.error(`[source-sync] run marker for ${listingId}: ${error.message}`);
}

/*
 * Whether the listing's latest scored run left something waiting for its
 * second read: a withdrawal, or a batch the churn guard held. The sync then
 * scores an unchanged page again rather than stopping at "unchanged", or the
 * second read would never come and a held batch would wait until the website
 * changed something else (PR 483 review, PR 520 review).
 */
export async function awaitingSecondRead(listingId) {
  if (!ledgerDecides(listingId) && !ledgerPlatforms().length) return false;
  const { data, error } = await supabase.from("listing_sync_scores").select("run_id, action, ledger_apply, reads_in_row, score, need, platform, policy_reason")
    .eq("listing_id", listingId).order("run_at", { ascending: false }).limit(300);
  if (error || !data?.length) return false;
  const latest = data[0].run_id;
  // A listing the ledger decides only by reader type: its last scored run must have been one the ledger decided.
  if (!ledgerDecides(listingId) && !runOnLedgerPlatforms(data.filter((r) => r.run_id === latest && r.platform !== RUN_MARKER).map((r) => r.platform))) return false;
  const run = data.filter((r) => r.run_id === latest && r.platform !== RUN_MARKER);
  if (run.some((r) => r.action === "withdraw" && !r.ledger_apply && Number(r.reads_in_row) < 2 && Number(r.score) >= Number(r.need))) return true;
  return heldForSecondRead(run);
}

export async function saveShadowScores({ listingId, monitorId, changes, snapshot, state, learnings, syncBlanks, holdReason, save = true, jevDeadline = null }) {
  if (!shadowScoresOn()) return [];
  if (!changes?.some((c) => c.kind !== "missing_unit")) {
    if (save) await saveRunMarker(listingId, monitorId, { seen: runSeen(snapshot, changes) }).catch(() => {});
    return [];
  }
  try {
    const [landlordEdits, { priorRuns, priorRunsSeen, priorValues }] = await Promise.all([landlordEditTimes(listingId), priorRunsFor(listingId)]);
    const scored = shadowRows({ changes, snapshot, state, learnings, landlordEdits, syncBlanks, priorRuns, priorRunsSeen, priorValues, holdReason });
    if (!scored.length) return [];
    const full = await jevPass({ rows: scored, snapshot, state, runDeadline: jevDeadline, thresholds: await jevThresholdsInForce() });
    const rows = full.map(({ _in, _i, ...r }) => ({ ...r, jev: r.jev ?? null }));
    const runId = randomUUID();
    const runAt = new Date().toISOString();
    // A dry run scores and returns, saving nothing.
    if (!save) return full.map(({ _in, ...r }) => ({ ...r, _blocked: !!_in?.blocked }));
    const { error } = await supabase.from("listing_sync_scores").insert(rows.map((r) => ({ ...r, run_id: runId, run_at: runAt, listing_id: listingId, monitor_id: monitorId ?? null })));
    if (error) throw new Error(error.message);
    await saveRunMarker(listingId, monitorId, { runId, runAt, seen: runSeen(snapshot, changes) }).catch(() => {});
    // Each row with the index of the change it scored, for the ledger to decide by,
    // and whether a hold stands whatever its score (checker.js stuckRows).
    return full.map(({ _in, ...r }) => ({ ...r, _blocked: !!_in?.blocked }));
  } catch (err) {
    console.error(`[source-sync] shadow scores for ${listingId}: ${err?.message ?? err}`);
    return [];
  }
}

