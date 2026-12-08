// The matchmaking preference questions, in order, as recomputeFromPreferences
// (questionEngine.js) replays them. `field` is the canonical preference key (a
// few questions write to multiple keys, see isAnswered). Only the matchmaking
// dev tools replay these now; Find Your Place reads PRIORITY_WEIGHTS.
export const QUESTION_PLAN = [
  // Every count is EXACT: 2 means 2-bedroom places, never a 3-bed you'd be
  // paying an extra room for. "Studio" means one person in a 0-bedroom unit.
  // "5+" is sent as real numbers ("6" or "5-7") to match a flush combination
  // of units.
  { id: "group_size", field: "group_size", kind: "choice" },
  { id: "budget", field: "budget", kind: "budget_max" },
  { id: "area", field: "area", kind: "multi" },
  // A single choice. (leaseTestsFor accepts a scalar or an array.)
  { id: "lease_term", field: "lease_term", kind: "choice" },
  { id: "move_in_window", field: "move_in_month", kind: "month_select" },
  { id: "furnished", field: "furnished", kind: "yesno_pref" },
  // Every stated priority weighs the same (binary weights, see applyAnswer);
  // the single headline anchor is top_priority below.
  { id: "priorities", field: "priorities", kind: "multi" },
  // Only needed when 2+ priorities were picked (see isAnswered): the single
  // priority the #1 card must be built around.
  { id: "top_priority", field: "top_priority", kind: "choice" },
  { id: "extras", field: "notes", kind: "open_text" },
];

// Sentinel for an "unsure / no preference" answer.
export const UNSURE = "__unsure__";

// Direct answer→weight bumps. BINARY by design: a stated preference weighs 1,
// no preference weighs 0. The relative importance between dimensions is decided
// downstream (the headline anchor), never by hand-tuned magnitudes here. Note
// `furnished` is its own dimension backed by listings.furnished: it is NOT an
// amenity.
export const WEIGHT_MAP = {
  budget:     { budget: 1 },
  area:       { neighborhood: 1 },
  lease_term: { lease_flexibility: 1 },
  furnished:  { furnished: 1 },
};

// Each priority label maps to the weight dimensions it implies. Every stated
// priority gets the same binary weight of 1 (see applyAnswer) — the headline
// anchor (top_priority) is what differentiates emphasis, not magnitudes.
export const PRIORITY_WEIGHTS = {
  "Close to campus": ["walkability", "location"],
  "Good value": ["value", "budget"],
  "Great reviews": ["reviews"],
  "Amenities": ["amenities"],
  // "Quiet/study" has no dedicated data column; the closest real signal is the
  // study_room amenity (and amenity richness generally), so map it there instead
  // of leaving it a complete no-op that ignored the priority entirely.
  "Quiet/study": ["amenities"],
  "Social/parties": ["social"],
  "Close to other WashU students": ["social", "group_fit"],
};

const isFilled = (v) =>
  v !== null && v !== undefined && v !== "" && !(Array.isArray(v) && v.length === 0);

// Whether a question has been answered. Most read a single `field`; `budget`
// writes to the canonical `budget_max` key.
export function isAnswered(question, preferences) {
  const p = preferences ?? {};
  switch (question.id) {
    // Budget can be answered with a number or marked unsure (no cap).
    case "budget":
      return isFilled(p.budget_max) || !!p._budget_unsure;
    // Priorities answered once the student has picked at least one (the array is
    // filled), or marked unsure (no preference).
    case "priorities":
      return isFilled(p.priorities) || !!p._priorities_unsure;
    // Conditional: only needed when 2+ priorities were picked (with 0–1 there is
    // nothing to choose between: the single pick IS the anchor). "No
    // preference" is stored as-is, which isFilled treats as answered.
    case "top_priority":
      return (p.priorities?.length ?? 0) < 2 || isFilled(p.top_priority);
    // Open-ended extras: answered once submitted or skipped.
    case "extras":
      return !!p._extras_done;
    default:
      return isFilled(p[question.field]);
  }
}
