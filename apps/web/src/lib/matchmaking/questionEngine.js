// Pure, deterministic preferences -> weights engine. NO supabase / Anthropic
// imports. Only the matchmaking dev tools use it now (recomputeFromPreferences),
// to turn a persona's preferences into the weights buildRankContext expects.
import {
  QUESTION_PLAN,
  WEIGHT_MAP,
  PRIORITY_WEIGHTS,
  UNSURE,
  isAnswered,
} from "./questionScript";

function bumpWeight(weights, key, amount) {
  weights[key] = Math.max(weights[key] ?? 0, amount);
}

// Apply a structured answer to preferences + weights. Returns NEW objects.
// `answer` = { questionId, field, kind, value }.
function applyAnswer(preferences, weights, answer) {
  const prefs = { ...(preferences ?? {}) };
  const w = { ...(weights ?? {}) };
  const { kind, field, value } = answer;
  // A literal "No preference" pick means exactly what the UNSURE sentinel means:
  // no constraint and no weight. Normalize both so "No preference" can never
  // bump a weight (binary weights: stated preference = 1, none = 0).
  const unsure =
    value === UNSURE ||
    value === "No preference" ||
    (Array.isArray(value) && value.length === 1 && value[0] === "No preference");

  switch (kind) {
    case "budget_max":
      if (unsure) {
        prefs.budget_max = null;
        prefs._budget_unsure = true; // no budget cap downstream
      } else if (value !== "" && value != null) {
        prefs.budget_max = Number(value);
        delete prefs._budget_unsure;
      }
      break;
    case "open_text":
      prefs.notes = unsure ? "" : value;
      prefs._extras_done = true;
      break;
    case "multi":
      prefs[field] = unsure ? ["No preference"] : Array.isArray(value) ? value : [value];
      break;
    case "rank":
      if (unsure) {
        prefs[field] = [];
        prefs._priorities_unsure = true; // no ranking → equal weighting
      } else {
        prefs[field] = Array.isArray(value) ? value : [value];
        delete prefs._priorities_unsure;
      }
      break;
    default: // choice, yesno_pref, month_select
      prefs[field] = unsure ? "No preference" : value;
  }

  // "Unsure" answers impose no constraint and add no weight. Everything else is
  // BINARY: any stated preference weighs 1. Which dimension the ranking leans
  // hardest on is decided downstream by the top_priority anchor, never by
  // hand-tuned magnitudes.
  if (!unsure) {
    const direct = WEIGHT_MAP[answer.questionId];
    if (direct) {
      for (const [key, amount] of Object.entries(direct)) bumpWeight(w, key, amount);
    }
    if (answer.questionId === "priorities" && Array.isArray(value)) {
      for (const label of value) {
        for (const key of PRIORITY_WEIGHTS[label] ?? []) bumpWeight(w, key, 1);
      }
    }
  }

  return { preferences: prefs, weights: w };
}

// Reconstruct the structured answer for an already-answered question from the
// stored preferences, so recomputeFromPreferences can replay it.
function reconstructAnswer(q, p) {
  const base = { questionId: q.id, field: q.field, kind: q.kind };
  switch (q.id) {
    case "budget":
      return { ...base, value: p._budget_unsure ? UNSURE : p.budget_max };
    case "priorities":
      // Replay the stored set (order carries no meaning under binary weights —
      // every stated priority rebuilds to weight 1).
      return { ...base, kind: "rank", value: p._priorities_unsure ? UNSURE : p.priorities ?? [] };
    case "extras":
      return { ...base, value: p._extras_done ? p.notes || UNSURE : null };
    default: {
      const v = p[q.field];
      // A stored "No preference" replays as unsure (no constraint, no weight).
      if (v === "No preference" || (Array.isArray(v) && v.length === 1 && v[0] === "No preference")) {
        return { ...base, value: UNSURE };
      }
      return { ...base, value: v };
    }
  }
}

// Rebuild preferences + weights from scratch by replaying every answered
// question. Weight bumps are monotonic (max), so this always starts from an
// empty stack rather than patching one in place.
export function recomputeFromPreferences(preferences) {
  const p = preferences ?? {};
  let prefs = {};
  let weights = {};
  for (const q of QUESTION_PLAN) {
    if (!isAnswered(q, p)) continue;
    const ans = reconstructAnswer(q, p);
    if (!ans || ans.value == null) continue;
    const applied = applyAnswer(prefs, weights, ans);
    prefs = applied.preferences;
    weights = applied.weights;
  }
  // proximity_targets and the rejected-listing set are not driven by a
  // question, so carry them forward: the edgecases dev tool sets both.
  if (p.proximity_targets?.length) prefs.proximity_targets = [...p.proximity_targets];
  if (p._excluded?.length) prefs._excluded = [...p._excluded];
  return { preferences: prefs, weights };
}
