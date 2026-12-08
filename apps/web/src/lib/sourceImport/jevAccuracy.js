/*
 * How often Jev is right, from what happened after each change (Wyatt,
 * 2026-12-08, option B): a scorecard per kind of change and a suggested
 * threshold a person can apply. Nobody labels anything by hand. A change is
 * marked right or wrong by:
 *
 *   strong right  later reads keep saying it (2 reads, or 1 read and 7 days),
 *                 a person applied it, or the Claude checker said apply
 *   strong wrong  the next reads that saw the unit stop saying it or say the
 *                 old value again, a person rejected it, or the checker said leave
 *   weak wrong    the landlord undid it or edited the same field again (half weight)
 *
 * A value that held and then moved again is the website changing, not Jev
 * being wrong: it counts as right. One that moved to a third value before it
 * held is left unlabelled.
 *
 * "Jev said yes" means its probability for the change's main question
 * reached the kind's threshold. Pure: no database, no network.
 */

export const JEV_KINDS = ["rent", "date", "terms", "withdrawal", "basis", "specs", "new_unit"];
export const KIND_LABEL = {
  rent: "Price",
  date: "Move-in date",
  terms: "Lease lengths",
  withdrawal: "Availability (gone from the site)",
  basis: "Per person or whole unit",
  specs: "Beds, baths, size",
  new_unit: "New unit",
};

/* Where "Jev said yes" starts for each kind until a person sets one (jev_thresholds). */
export const DEFAULT_JEV_THRESHOLDS = Object.fromEntries(JEV_KINDS.map((k) => [k, 0.9]));

export const MIN_LABELLED = 50; // never suggest a threshold on fewer labelled changes
export const MIN_YES = 10; // nor one that only a handful of changes would pass
export const TARGET_PRECISION = 0.95;
export const MAX_STEP = 0.1; // one suggestion moves a threshold by at most this
export const MATURE_DAYS = 7;
export const QUICK_READS = 2; // a revert within this many reads of the unit is a misread
export const WEAK = 0.5;

const DAY = 86400000;
export const PART_OF = { rent: "rent", date: "date", terms: "terms", withdrawal: "listed", basis: "basis", specs: "specs", new_unit: "specs" };
const SPEC_FIELDS = new Set(["bedrooms", "bathrooms", "area"]);
const GONE = new Set(["lease_withdrawn", "missing_unit"]);

/* The kind of change a scored row is, for Jev's scorecard, or null. */
export function jevKindOf(row) {
  if (!row) return null;
  if (row.kind === "lease_withdrawn") return "withdrawal";
  if (row.kind === "unit_new") return "new_unit";
  if (row.field === "rentIsPerPerson") return "basis";
  if (row.field === "availableFrom") return "date";
  if (row.field === "leaseTermMonths") return "terms";
  if (SPEC_FIELDS.has(row.field)) return "specs";
  const parts = row.jev?.parts ?? [];
  if (parts.some((p) => p.part === "rent")) return "rent";
  return null;
}

/*
 * Jev's probability that the change is right, for its kind's main question,
 * or null when Jev did not answer it. A withdrawal asks "is it still
 * listed?", so its answer is turned round.
 */
export function jevProbability(row, kind = jevKindOf(row)) {
  if (!kind || row?.jev?.status !== "ok" || row.jev.model === "code") return null;
  const part = (row.jev.parts ?? []).find((p) => p.part === PART_OF[kind]);
  if (!part || part.p == null || !Number.isFinite(Number(part.p))) return null;
  const p = Number(part.p);
  return part.invert ? 1 - p : p;
}

const scopeOf = (r) => r.lease_id ?? r.unit_id ?? r.unit_key ?? null;
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const fieldValue = (v, field) => (v && typeof v === "object" && !Array.isArray(v) && field in v ? v[field] : v);

/*
 * Label every Jev-checked change.
 *   scores     listing_sync_scores rows (run markers included), any order
 *   events     listing_source_events rows: { listing_id, status, applied, verdict_by, detail }
 *   fixItems   sync_fix_items rows: { listing_id, change_key, verdict }
 *   edits      landlord edits: { scope_id, field, at } (field in the sync's names)
 * Returns one entry per change: { listingId, changeKey, kind, p, platform,
 *   model, at, label: "right" | "wrong" | null, weight, why }.
 */
export function labelChanges({ scores = [], events = [], fixItems = [], edits = [], now = Date.now() }) {
  const byListing = new Map();
  for (const r of scores) {
    if (!byListing.has(r.listing_id)) byListing.set(r.listing_id, []);
    byListing.get(r.listing_id).push(r);
  }
  const eventBy = new Map();
  for (const e of events) {
    const k = e.detail?.changeKey;
    if (!k) continue;
    const key = `${e.listing_id}|${k}`;
    const prev = eventBy.get(key);
    // A person's decision outranks the sync's own; otherwise the newest.
    if (!prev || personDecided(e) || (!personDecided(prev) && String(e.created_at ?? "") > String(prev.created_at ?? ""))) eventBy.set(key, e);
  }
  const fixBy = new Map(fixItems.map((f) => [`${f.listing_id}|${f.change_key}`, f]));
  const editsBy = new Map();
  for (const e of edits) {
    const k = `${e.scope_id}|${e.field}`;
    if (!editsBy.has(k)) editsBy.set(k, []);
    editsBy.get(k).push(e.at);
  }

  const out = [];
  for (const [listingId, rows] of byListing) {
    // The listing's reads in order, each with its rows.
    const runs = new Map();
    for (const r of rows) {
      if (!runs.has(r.run_id)) runs.set(r.run_id, { at: r.run_at, rows: [] });
      runs.get(r.run_id).rows.push(r);
    }
    const ordered = [...runs.values()].sort((a, b) => String(a.at).localeCompare(String(b.at)));
    // The first Jev-checked row of each change.
    const first = new Map();
    for (const run of ordered) {
      for (const r of run.rows) {
        if (r.change_key === "run" || first.has(r.change_key)) continue;
        const kind = jevKindOf(r);
        const p = jevProbability(r, kind);
        if (p == null) continue;
        first.set(r.change_key, { row: r, kind, p, at: run.at });
      }
    }
    for (const [changeKey, f] of first) {
      const base = { listingId, changeKey, kind: f.kind, p: f.p, platform: f.row.platform ?? null, model: f.row.jev?.model ?? null, at: f.at };
      const lab = labelOne({ f, ordered, event: eventBy.get(`${listingId}|${changeKey}`), fix: fixBy.get(`${listingId}|${changeKey}`), editsBy, now });
      out.push({ ...base, ...lab });
    }
  }
  return out;
}

function personDecided(e) {
  return !!e?.verdict_by && !e.detail?.clearedBy;
}

function labelOne({ f, ordered, event, fix, editsBy, now }) {
  const r = f.row;
  // A person's or the checker's word comes first.
  if (fix?.verdict === "apply") return { label: "right", weight: 1, why: "the Claude checker said apply" };
  if (fix?.verdict === "leave") return { label: "wrong", weight: 1, why: "the Claude checker said leave" };
  if (personDecided(event) && event.applied) return { label: "right", weight: 1, why: "a person applied it" };
  if (personDecided(event) && event.status === "rejected") return { label: "wrong", weight: 1, why: "a person rejected it" };

  // With no event for it, the row's own verdict says whether it was applied
  // (the rules decide while the scores only watch).
  const applied = event ? !!event.applied : !!r.policy_apply;
  if (applied && event?.detail?.undone) return { label: "wrong", weight: WEAK, why: "the landlord undid it" };
  const scope = scopeOf(r);
  if (applied && scope && r.field) {
    const appliedAt = event?.created_at ?? f.at;
    const later = (editsBy.get(`${scope}|${r.field}`) ?? []).some((t) => t > appliedAt && new Date(t) - new Date(appliedAt) < 14 * DAY);
    if (later) return { label: "wrong", weight: WEAK, why: "the landlord edited it again" };
  }

  // What later reads that saw the same unit or lease said.
  const oldV = fieldValue(r.old_value, r.field);
  const newV = fieldValue(r.new_value, r.field);
  let confirms = 0;
  let seen = 0;
  for (const run of ordered) {
    if (String(run.at) <= String(f.at)) continue;
    const mine = run.rows.filter((x) => x.change_key !== "run" && scope && scopeOf(x) === scope);
    if (!mine.length) continue; // this read did not see the unit
    // A read proposing to withdraw it did not see it either (Union's weekday
    // reads miss 26 of its 60 units), unless the change is that withdrawal.
    if (r.kind !== "lease_withdrawn" && mine.some((x) => GONE.has(x.kind))) continue;
    seen += 1;
    const again = mine.some((x) => x.change_key === r.change_key);
    const other = mine.find((x) => x.change_key !== r.change_key && (x.field === r.field || (r.kind === "lease_withdrawn" && x.kind === "unit_relisted")));
    if (applied) {
      // Applied: a later read proposing a change to the same field.
      if (other) {
        const v = fieldValue(other.new_value, other.field);
        if (same(v, oldV) || other.kind === "unit_relisted") {
          if (seen <= QUICK_READS && confirms < QUICK_READS) return { label: "wrong", weight: 1, why: "the next reads put the old value back" };
          break;
        }
        if (confirms >= QUICK_READS) return { label: "right", weight: 1, why: "it held, then the website changed again" };
        return { label: null, weight: 0, why: "the website moved again before it held" };
      }
      if (!again) confirms += 1;
    } else {
      // Not applied: the website still saying it proposes it again.
      if (again) {
        confirms += 1;
      } else if (other && !same(fieldValue(other.new_value, other.field), newV)) {
        if (confirms >= QUICK_READS) return { label: "right", weight: 1, why: "it held, then the website changed again" };
        return { label: null, weight: 0, why: "the website moved again before it held" };
      } else if (seen <= QUICK_READS && confirms < QUICK_READS) {
        return { label: "wrong", weight: 1, why: "the next read of the unit did not say it" };
      }
    }
    if (confirms >= QUICK_READS) return { label: "right", weight: 1, why: `${confirms} later reads said the same` };
  }
  const age = (now - new Date(f.at).getTime()) / DAY;
  if (confirms >= 1 && age >= MATURE_DAYS) return { label: "right", weight: 1, why: `a later read said the same, and it is ${Math.floor(age)} days old` };
  return { label: null, weight: 0, why: confirms ? "one later read so far" : "no later read of the unit yet" };
}

/* Counts for one set of labelled changes at threshold t. */
export function scoreAt(items, t) {
  let yes = 0, yesRight = 0, no = 0, noWrong = 0, n = 0, wRight = 0;
  for (const c of items) {
    if (!c.label) continue;
    const w = c.weight ?? 1;
    n += 1;
    const right = c.label === "right";
    if (c.p >= t) {
      yes += w;
      if (right) yesRight += w;
    } else {
      no += w;
      if (!right) noWrong += w;
    }
    if ((c.p >= t) === right) wRight += w;
  }
  const r = (x) => Math.round(x * 1000) / 1000;
  return {
    labelled: n,
    yes: r(yes),
    no: r(no),
    precision: yes ? r(yesRight / yes) : null, // Jev said yes and it was right
    catchRate: no ? r(noWrong / no) : null, // Jev said no and it was wrong (a good catch)
    accuracy: yes + no ? r(wRight / (yes + no)) : null,
  };
}

/*
 * The suggested threshold for one kind: the lowest one, within MAX_STEP of
 * today's, whose "yes" stays at least TARGET_PRECISION right on labelled
 * changes. Raises it when today's falls short. Never on fewer than
 * MIN_LABELLED labelled changes.
 * Returns { threshold, from, ok, reason, passNow, passThen, labelledPassDelta }.
 */
export function suggestThreshold(items, current, { target = TARGET_PRECISION, minLabelled = MIN_LABELLED } = {}) {
  const labelled = items.filter((c) => c.label);
  if (labelled.length < minLabelled) return { threshold: null, from: current, ok: false, reason: `not enough data: ${labelled.length} of ${minLabelled} labelled changes` };
  const round2 = (x) => Math.round(x * 100) / 100;
  const candidates = [];
  for (let t = round2(current - MAX_STEP); t <= round2(current + MAX_STEP) + 1e-9; t = round2(t + 0.05)) {
    if (t >= 0.05 && t <= 0.99) candidates.push(t);
  }
  const good = candidates.filter((t) => {
    const s = scoreAt(labelled, t);
    return s.yes >= MIN_YES && s.precision != null && s.precision >= target;
  });
  if (!good.length) {
    const now = scoreAt(labelled, current);
    // Nothing to raise toward: too few changes reach any threshold in reach.
    if (now.yes < MIN_YES || now.precision == null) return { threshold: null, from: current, ok: true, reason: `too few changes reach the threshold to judge Jev's yes (${now.yes} of ${MIN_YES})` };
  }
  const threshold = good.length ? Math.min(...good) : Math.max(...candidates);
  const reason = good.length
    ? `the lowest threshold where Jev's yes is still at least ${Math.round(target * 100)}% right`
    : `Jev's yes is under ${Math.round(target * 100)}% right at every threshold within ${MAX_STEP} of today's, so raise it`;
  if (Math.abs(threshold - current) < 1e-9) return { threshold: null, from: current, ok: true, reason: "today's threshold is already the best one" };
  const passNow = items.filter((c) => c.p >= current).length;
  const passThen = items.filter((c) => c.p >= threshold).length;
  const before = scoreAt(labelled, current);
  const after = scoreAt(labelled, threshold);
  return { threshold, from: current, ok: true, reason, passNow, passThen, before, after };
}

/*
 * The whole scorecard: per kind (with a suggestion), per Jev model, per
 * platform (shown, never tuned on).
 */
export function scorecard(labelled, thresholds = DEFAULT_JEV_THRESHOLDS) {
  const t = (k) => thresholds[k] ?? DEFAULT_JEV_THRESHOLDS[k];
  const kinds = JEV_KINDS.map((kind) => {
    const items = labelled.filter((c) => c.kind === kind);
    return {
      kind,
      label: KIND_LABEL[kind],
      threshold: t(kind),
      checked: items.length,
      unlabelled: items.filter((c) => !c.label).length,
      ...scoreAt(items, t(kind)),
      suggestion: suggestThreshold(items, t(kind)),
    };
  });
  const group = (keyOf) => {
    const m = new Map();
    for (const c of labelled) {
      const k = keyOf(c) ?? "unknown";
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(c);
    }
    return [...m].map(([key, items]) => {
      const lab = items.filter((c) => c.label);
      const right = lab.filter((c) => (c.p >= t(c.kind)) === (c.label === "right")).length;
      return { key, checked: items.length, labelled: lab.length, accuracy: lab.length ? Math.round((right / lab.length) * 1000) / 1000 : null };
    }).sort((a, b) => b.checked - a.checked);
  };
  return { kinds, byModel: group((c) => c.model), byPlatform: group((c) => c.platform) };
}
