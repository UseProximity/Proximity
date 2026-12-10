/*
 * Jev thresholds a person has set (table jev_thresholds), one per kind of
 * change and Jev model. The newest row per kind is in force; an Undo adds a
 * row that puts the previous value back, so the history stays readable.
 *
 * Until a person sets one, a kind measures against DEFAULT_JEV_THRESHOLDS and
 * the scoring uses Jev's probability as it always has. Once set, a change
 * whose Jev answer reaches the threshold counts as confirmed: Jev no longer
 * pulls its read quality down (shadow.js rescoreWithJev).
 */

import supabase from "@/lib/supabase";
import { DEFAULT_JEV_THRESHOLDS, JEV_KINDS, JEV_TUNABLE } from "@/lib/sourceImport/jevAccuracy";
import { JEV_MODEL } from "@/lib/sourceImport/jev";

const CACHE_MS = 5 * 60000;
let cache = null;

const COLS = "id, kind, model, threshold, previous, set_by, set_at, note, undoes";

/*
 * The newest row of each kind for one model. Asked kind by kind, so a kind
 * whose last change is old is never pushed out by others' newer rows (the
 * newest 500 rows of every kind and model once decided; release 514 review).
 */
async function rows(model) {
  const results = await Promise.all(JEV_KINDS.map((kind) =>
    supabase.from("jev_thresholds").select(COLS).eq("model", model).eq("kind", kind).order("set_at", { ascending: false }).limit(1)));
  const failed = results.find((r) => r.error);
  if (failed) throw new Error(`jev thresholds: ${failed.error.message}`);
  return results.flatMap((r) => r.data ?? []);
}

/*
 * The thresholds people set for a Jev model: { kind: threshold }. Kinds with
 * none are left out. Cached a few minutes; never throws (a failed read means
 * none are set, which is today's behaviour).
 */
export async function jevThresholdsInForce({ model = JEV_MODEL, fresh = false } = {}) {
  if (!fresh && cache && cache.model === model && Date.now() - cache.at < CACHE_MS) return cache.value;
  try {
    const value = {};
    for (const r of await rows(model)) {
      if (r.kind in value) continue;
      if (r.threshold != null) value[r.kind] = Number(r.threshold);
      else value[r.kind] = null; // an Undo back to "none set"
    }
    for (const k of Object.keys(value)) if (value[k] == null) delete value[k];
    cache = { model, at: Date.now(), value };
    return value;
  } catch (err) {
    console.error(`[source-sync] ${err?.message ?? err}`);
    return {};
  }
}

/* What the scorecard measures against: set thresholds over the defaults. */
export async function effectiveJevThresholds(opts) {
  return { ...DEFAULT_JEV_THRESHOLDS, ...(await jevThresholdsInForce(opts)) };
}

/* The latest row per kind, for the admin page's history and Undo. */
export async function latestJevThresholdRows({ model = JEV_MODEL } = {}) {
  const out = {};
  for (const r of await rows(model)) {
    if (!(r.kind in out)) out[r.kind] = r;
  }
  return out;
}

/* A person applies a threshold. */
export async function applyJevThreshold({ kind, threshold, userId, note = null, model = JEV_MODEL }) {
  if (!JEV_KINDS.includes(kind)) return { error: "Unknown kind of change" };
  if (!JEV_TUNABLE.has(kind)) return { error: "A threshold has no effect on this kind of change" };
  const t = Number(threshold);
  if (!Number.isFinite(t) || t < 0.05 || t > 0.99) return { error: "A threshold is between 0.05 and 0.99" };
  const now = await jevThresholdsInForce({ model, fresh: true });
  const { error } = await supabase.from("jev_thresholds").insert({ kind, model, threshold: Math.round(t * 100) / 100, previous: now[kind] ?? null, set_by: userId ?? null, note });
  cache = null;
  if (error) {
    console.error(`[source-sync] apply jev threshold: ${error.message}`);
    return { error: "Could not save that threshold" };
  }
  return { ok: true };
}

/* Undo the latest change to a kind's threshold: put its previous value back. */
export async function undoJevThreshold({ kind, userId, model = JEV_MODEL }) {
  let latest;
  try {
    latest = (await latestJevThresholdRows({ model }))[kind];
  } catch (err) {
    // The table could not be read (release 514 review): said plainly, not a bare 500.
    console.error(`[source-sync] undo jev threshold: ${err?.message}`);
    return { error: "Could not read the thresholds to undo that" };
  }
  if (!latest || latest.undoes) return { error: "There is nothing to undo for this kind" };
  const { error } = await supabase.from("jev_thresholds").insert({ kind, model, threshold: latest.previous, previous: latest.threshold, set_by: userId ?? null, note: "undo", undoes: latest.id });
  cache = null;
  if (error) {
    console.error(`[source-sync] undo jev threshold: ${error.message}`);
    return { error: "Could not undo that" };
  }
  return { ok: true };
}
