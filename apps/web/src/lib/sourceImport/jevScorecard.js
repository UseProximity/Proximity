/*
 * The Jev scorecard from the database (jevAccuracy.js does the judging):
 * every Jev-checked change of the last `days`, labelled by what happened
 * after it, scored per kind against the thresholds in force, with a
 * suggestion per kind. Read by the admin Agents page and the weekly digest.
 */

import supabase from "@/lib/supabase";
import { allRows } from "@/lib/sourceImport/shadowStore";
import { labelChanges, scorecard } from "@/lib/sourceImport/jevAccuracy";
import { effectiveJevThresholds, jevThresholdsInForce, latestJevThresholdRows } from "@/lib/sourceImport/jevThresholds";
import { JEV_MODEL } from "@/lib/sourceImport/jev";

// listing_facts field names, in the sync's names.
const FACT_FIELD = {
  "core.lease.rent": "rent",
  "core.lease.available_from": "availableFrom",
  "core.lease.unavailable": "unavailable",
  "core.lease.rent_is_per_person": "rentIsPerPerson",
  "core.lease.lease_term_months": "leaseTermMonths",
  "core.unit.bedrooms": "bedrooms",
  "core.unit.bathrooms": "bathrooms",
  "core.unit.area": "area",
};

// The most rows each table is read in one scorecard; past it the oldest are
// left out and the page says so (PR 509 review).
const MAX_ROWS = 60000;

export async function jevScorecard({ days = 45, now = Date.now() } = {}) {
  const since = new Date(now - days * 86400000).toISOString();
  const [sc, ev, fx, facts] = await Promise.all([
    allRows(supabase.from("listing_sync_scores")
      .select("listing_id, run_id, run_at, change_key, kind, unit_id, lease_id, unit_key, field, old_value, new_value, platform, policy_apply, jev_status:jev->>status, jev_model:jev->>model, jev_parts:jev->parts")
      .gte("run_at", since).order("run_at", { ascending: false }).order("id"), MAX_ROWS),
    allRows(supabase.from("listing_source_events")
      .select("listing_id, status, applied, verdict_by, created_at, change_key:detail->>changeKey, cleared_by:detail->>clearedBy, undone:detail->undone")
      .gte("created_at", since).order("created_at", { ascending: false }).order("id"), MAX_ROWS),
    allRows(supabase.from("sync_fix_items").select("listing_id, change_key, verdict").gte("created_at", since).order("id"), 20000),
    allRows(supabase.from("listing_facts").select("scope_id, field_key, updated_at")
      .eq("section", "core").eq("landlord_set", true).in("scope_level", ["lease", "unit"]).gte("updated_at", since).order("id"), 20000),
  ]);
  for (const r of [sc, ev, fx, facts]) if (r.error) throw new Error(r.error.message);
  // Newest first, so a cut leaves out the oldest changes, not the latest labels.
  const truncated = (sc.data ?? []).length >= MAX_ROWS || (ev.data ?? []).length >= MAX_ROWS;
  const scores = (sc.data ?? []).map(({ jev_status, jev_model, jev_parts, ...r }) => ({ ...r, jev: jev_status ? { status: jev_status, model: jev_model, parts: jev_parts ?? [] } : null }));
  const events = (ev.data ?? []).map((e) => ({ listing_id: e.listing_id, status: e.status, applied: e.applied, verdict_by: e.verdict_by, created_at: e.created_at, detail: { changeKey: e.change_key, clearedBy: e.cleared_by ?? undefined, undone: e.undone ?? undefined } }));
  const edits = (facts.data ?? []).filter((f) => FACT_FIELD[f.field_key]).map((f) => ({ scope_id: f.scope_id, field: FACT_FIELD[f.field_key], at: f.updated_at }));
  const labelled = labelChanges({ scores, events, fixItems: fx.data ?? [], edits, now });
  const [thresholds, set, latest] = await Promise.all([effectiveJevThresholds(), jevThresholdsInForce(), latestJevThresholdRows().catch(() => ({}))]);
  const card = scorecard(labelled, thresholds);
  return {
    days,
    truncated,
    model: JEV_MODEL,
    checked: labelled.length,
    labelled: labelled.filter((c) => c.label).length,
    kinds: card.kinds.map((k) => ({ ...k, setByPerson: k.kind in set, last: latest[k.kind] ? { at: latest[k.kind].set_at, threshold: latest[k.kind].threshold, previous: latest[k.kind].previous, undo: !!latest[k.kind].undoes } : null })),
    byModel: card.byModel,
    byPlatform: card.byPlatform,
  };
}
