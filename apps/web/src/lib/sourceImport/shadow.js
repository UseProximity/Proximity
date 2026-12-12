/*
 * Shadow scoring (PRD stage 1). Every change a daily sync plans is also
 * scored the ledger's way (score.js) and saved next to what today's rules
 * did with it, in listing_sync_scores. Nothing here changes a listing: the
 * rows are what the admin borderline list, the before-and-after accuracy by
 * platform and the switch-over decision are built from.
 *
 * Until Jev is wired in (stage 2), read quality comes from what the reader
 * itself says: a starting-at price is capped, a guessed lease length or date
 * is marked inferred. So these scores are an upper bound on read quality.
 *
 * shadowRows is pure; saveShadowRows writes and never throws.
 */

import { TRUST, ROUGH_CAP, JEV_CONFIRMED, JEV_CONFIRMED_FLOOR, decide, fieldGroup, websiteFreshness } from "./score.js";
import { sameName, stableJson } from "./match.js";
import { sameValue } from "./learnRules.js";
import { jevKindOf, PART_OF } from "./jevAccuracy.js";

/* The action a change is, for its bar. */
export function actionOf(c) {
  switch (c.kind) {
    case "lease_withdrawn":
      return "withdraw";
    case "lease_new":
    case "unit_new":
    case "unit_relisted":
      return "add";
    case "photos_added":
      return "photos";
    case "unit_updated":
      return "fill"; // the planner only fills a unit's blanks
    default: {
      const f = primaryField(c);
      const old = c.old && typeof c.old === "object" ? c.old[f] : c.old;
      return old == null || old === "" ? "fill" : "update";
    }
  }
}

/* The one field a change is scored on: rent when it moves a rent. */
export function primaryField(c) {
  if (c.kind === "property_updated") return "description";
  if (c.kind === "lease_withdrawn") return "unavailable";
  if (["lease_new", "unit_new", "unit_relisted", "photos_added"].includes(c.kind)) return "availability";
  const fields = String(c.field ?? "").split(",").filter(Boolean);
  if (fields.includes("rent")) return "rent";
  return fields[0] ?? "rent";
}

/*
 * The source a change came from and its trust. platform is the reader the
 * read used (snapshot.trace.reader); a unit the model read is Haiku's.
 */
/* "zillow" or "apartments.com" when the read came from that listing site, else null. */
export function portalSiteOf(url) {
  try {
    const host = new URL(url ?? "").hostname.replace(/^www\./, "");
    if (/(^|\.)zillow\.com$/.test(host)) return "zillow";
    if (/(^|\.)apartments\.com$/.test(host)) return "apartments.com";
  } catch {
    // no URL: not a listing site
  }
  return null;
}

export function sourceOf(c, snapUnit, snapshot) {
  const platform = String(snapshot?.trace?.reader ?? snapshot?.platform ?? "generic");
  /*
   * Lease lengths or a move-in date a reader took from a landlord's prose
   * (a Zillow description: "Shorter lease from January - May 31") are a
   * judgement call, so Jev checks them against that text, beside the page's
   * own facts in words, before they apply: on an update, on a new lease and
   * on a new unit, from a unit's own page or from the landlord's list (PR
   * 512 review). Prices and fields read from page data alone are not asked.
   */
  if (snapUnit?.textFacts && (/leaseTermMonths|availableFrom/.test(c.field ?? "") || ["lease_new", "unit_new"].includes(c.kind))) {
    return { source: "unit_page_text", trust: c.detail?.fromUnitPage ? TRUST.feed : TRUST.structured, platform: c.detail?.fromUnitPage ? "unit_page" : platform };
  }
  if (c.detail?.fromUnitPage) return { source: "unit_page", trust: TRUST.feed, platform };
  if (snapUnit?.readBy === "recipe") return { source: "recipe", trust: TRUST.recipe, platform: `recipe${snapshot?.recipe?.platformKey ? `/${snapshot.recipe.platformKey}` : ""}` };
  if (snapUnit?.readBy === "pattern") return { source: "pattern", trust: TRUST.pattern, platform: "pattern" };
  // A change with no website unit behind it (a withdrawal) on a read code made.
  if (!snapUnit && snapshot?.trace?.codeOnly && /^(recipe|pattern)$/.test(platform)) return { source: platform, trust: platform === "recipe" ? TRUST.recipe : TRUST.pattern, platform };
  // A listing site (Zillow, Apartments.com) rather than the landlord's own: its own trust (PR 483 review).
  const site = portalSiteOf(snapshot?.sourceUrl);
  if (site) return { source: "portalSite", trust: TRUST.portalSite, platform: site };
  if (snapUnit?.fromModel || c.facts?.fromModel) return { source: "model", trust: TRUST.haiku, platform: `${platform}/model` };
  if (snapshot?.portal?.walked) return { source: "portal", trust: TRUST.feed, platform };
  if (/^(g5|sightmap|securecafe)/.test(platform)) return { source: "feed", trust: TRUST.feed, platform };
  if (platform === "generic") return { source: "pattern", trust: TRUST.pattern, platform };
  return { source: "structured", trust: TRUST.structured, platform };
}

const DAY = 86400000;
// Right thing for every claim of a read whose units jump by more than half.
export const UNIT_JUMP_RIGHT = 0.6;
// More new units than this in one read is the other-building sign (PR #418 review).
export const MAX_NEW_UNITS = 4;

/*
 * Whether an earlier run saw the website give this field a different value.
 *   priorValues  Map scope -> [{ field, value }] (shadowStore.js)
 * Field by field, whatever order the stored JSON keeps its keys in: a value
 * with several fields differs only where a field both name differs (PR 483
 * review: a reordered copy of the same offer counted as the website moving).
 */
export function saidOtherwiseBefore(priorValues, scope, field, value) {
  const seen = priorValues?.get?.(scope ?? "") ?? [];
  if (!seen.length) return false;
  const obj = (v) => v && typeof v === "object" && !Array.isArray(v);
  if (obj(value)) {
    return Object.entries(value).some(([k, v]) => seen.some((p) => obj(p.value) && k in p.value && stableJson(p.value[k]) !== stableJson(v)));
  }
  return seen.some((p) => p.field === field && !obj(p.value) && stableJson(p.value) !== stableJson(value));
}

const LEASE_COL = { rent: "rent", rentIsPerPerson: "rent_is_per_person", leaseTermMonths: "lease_term_months", availableFrom: "available_from", apartments: "description" };
/* The lease's value now differs from what the sync last wrote, on a field this change moves. */
function leaseFieldsDiffer(lease, synced, changed) {
  for (const k of Object.keys(changed ?? {})) {
    const col = LEASE_COL[k];
    if (!col || !(col in synced)) continue;
    if (!sameValue(lease[col], synced[col])) return true;
  }
  return false;
}

/*
 * Score every change of one run.
 *   changes        the planned changes, after today's policy set c.verdict
 *   snapshot       the read
 *   state          the listing as loaded (units, leases)
 *   learnings      learn.js: synced (what the sync last wrote)
 *   landlordEdits  Map scope id ("<lease id>", "<unit id>", "property:<f>") -> ISO time of the edit
 *   syncBlanks     lease ids the sync itself left blank
 *   priorRuns      Map streak key (streakKey) -> runs in a row it was planned before this one
 *   holdReason     today's run-level hold, if any
 * Returns rows for listing_sync_scores (no ids, no timestamps).
 */
export function shadowRows({ changes, snapshot, state, learnings, landlordEdits = new Map(), syncBlanks = new Set(), priorRuns = new Map(), priorRunsSeen = false, priorValues = new Map(), holdReason = null, now = Date.now() }) {
  const snapByKey = new Map((snapshot?.units ?? []).map((u) => [u.key, u]));
  const unitsById = new Map((state?.listing_units ?? []).map((u) => [u.id, u]));
  const leasesById = new Map((state?.listing_units ?? []).flatMap((u) => u.unit_leases ?? []).map((l) => [l.id, l]));
  const rows = [];
  const existingUnits = (state?.listing_units ?? []).length;
  // A note about a plan the website does not name never becomes a unit, so it is no jump (PR 508 review).
  // Nor is a unit the rules only add as a draft, hidden until a person publishes
  // it, the same as the churn guard counts (Coronado Place: another building's
  // apartments drafted daily cut every change of the run to 0.6).
  // Nor is a unit whose own address the reader matched to the listing's street:
  // it cannot be another building (Shepard School Lofts, 12/10: 4 real AppFolio
  // apartments on a 5 unit listing were scored as a possible other building).
  const newUnits = (changes ?? []).filter((c) => c.kind === "unit_new" && !c.unnamedPlan && !c.detail?.draft && !(c.unitKey && snapByKey.get(c.unitKey)?.addressConfirmed)).length;
  const runRight = newUnits > MAX_NEW_UNITS || newUnits > Math.max(1, existingUnits * 0.5) ? UNIT_JUMP_RIGHT : 1;
  for (const c of changes ?? []) {
    if (c.kind === "missing_unit") continue; // a note, not a change
    const leaseId = c.leaseId ?? c.detail?.leaseId ?? null;
    const unitId = c.unitId ?? c.detail?.unitId ?? null;
    const snapUnit = c.unitKey ? snapByKey.get(c.unitKey) : null;
    const field = primaryField(c);
    const action = actionOf(c);
    const from = sourceOf(c, snapUnit, snapshot);
    const { source, platform } = from;
    // A duplicate is settled by the listing's own records; a layout-named unit
    // the website's named plans replaced, by the read that named them.
    const settled = c.kind === "lease_withdrawn" ? (c.detail?.duplicateOf ? "duplicate" : c.detail?.supersededBy?.length ? "superseded" : null) : null;
    const trust = settled === "duplicate" ? Math.max(from.trust, TRUST.records) : from.trust;

    // Read quality: what the reader said about this fact (Jev from stage 2).
    let readQuality = 1;
    const rentType = c.facts?.rentExact === false || (c.kind === "lease_withdrawn" && c.facts?.rentsExact === false) ? "starting_at" : "exact";
    /*
     * A starting-at price where the sync last wrote one from the same website:
     * like for like, so it is neither capped nor refused (score.js: a
     * starting-at price can replace another). The sync's value counts as
     * starting-at when the site now shows this plan only as starting-at.
     */
    const roughForRough = fieldGroup(field) === "rent" && rentType !== "exact" && action === "update" && snapUnit && (snapUnit.offers ?? []).every((o) => o.rent == null || o.rentExact === false);
    if (fieldGroup(field) === "rent" && rentType !== "exact" && !roughForRough) readQuality = Math.min(readQuality, ROUGH_CAP);
    const offer = snapUnit?.offers?.find((o) => String(o.rent ?? "") === String(c.new?.rent ?? "")) ?? snapUnit?.offers?.[0];
    const inferred = (field === "leaseTermMonths" && !!offer?.termsInferred) || (field === "availableFrom" && offer && !offer.dateStated);
    // A unit missing from a read that did not see the whole list is not taken as let.
    if (action === "withdraw" && !settled && !snapshot?.unitListComplete && !c.detail?.fromUnitPage && !c.detail?.unitPageGone) readQuality = Math.min(readQuality, ROUGH_CAP);

    // Right thing: a unit matched by name (or its own page) is sure; by layout
    // only, less so; and a read that adds more than 4 units, or more than half
    // the listing again, is likely another building on the same website or a
    // misread (Coronado and Lindell Tower East, 11/4).
    const db = unitId ? unitsById.get(unitId) : null;
    let rightThing = runRight;
    if (db && snapUnit && !snapUnit.pinnedUnitId && !sameName(snapUnit.name, db.name)) rightThing *= 0.7;

    // Whose value stands today: the landlord's (fading) or the sync's. A
    // landlord's edit to a unit (its name, its size) speaks for the unit's
    // own fields, not for a new lease or photos on it (PR 483 review).
    const unitScoped = ["spec_mismatch", "unit_updated"].includes(c.kind);
    const scope = leaseId ?? (unitScoped ? unitId : null) ?? (c.kind === "property_updated" ? `property:description` : null);
    const editedAt = scope ? landlordEdits.get(scope) : null;
    const synced = leaseId ? learnings?.synced?.get(`lease:${leaseId}`) : null;
    const lease = leaseId ? leasesById.get(leaseId) : null;
    const syncMadeUnit = unitId ? learnings?.synced?.has(`unit:${unitId}`) : false;
    const landlordEdited =
      !!editedAt ||
      !!c.protected ||
      !!(c.detail?.landlordKept ?? []).length ||
      // A lease the landlord took down: the website showing it is not news.
      (c.kind === "unit_relisted" && !c.auto) ||
      // Specs on a unit the landlord made are the landlord's.
      (c.kind === "spec_mismatch" && !syncMadeUnit) ||
      /*
       * A lease the landlord changed after the sync wrote it. A lease with no
       * synced record is not taken as the landlord's: every lease from
       * before 11/11 has none. Landlord edits are known from their own
       * provenance (landlordEdits) instead.
       */
      (!!lease && !!synced && ["rent_change", "lease_updated"].includes(c.kind) && leaseFieldsDiffer(lease, synced, c.new));
    /*
     * Has the website moved since? Against what the sync last wrote when it
     * wrote this lease; otherwise against what earlier runs saw the website
     * say for this field: a different value before means it has moved. The
     * first time a value is seen proves nothing (the landlord may have just
     * edited away from it), so the landlord wins (Wyatt, 2026-11-24).
     */
    const key = changeKey(c);
    const movedSinceLandlord = !landlordEdited
      ? false
      : synced && c.new && typeof c.new === "object" && Object.keys(c.new).some((k) => LEASE_COL[k] in synced)
        ? Object.entries(c.new).some(([k, v]) => LEASE_COL[k] in synced && !sameValue(synced[LEASE_COL[k]], v))
        : saidOtherwiseBefore(priorValues, scope, field, c.new);
    // An edit of unknown age is taken as a year old.
    const daysSinceEdit = editedAt ? Math.max(0, (now - new Date(editedAt).getTime()) / DAY) : 365;
    const empty = action === "fill" || action === "add" || action === "photos";
    const blankByChoice = !!lease && lease.rent == null && !syncBlanks.has(leaseId) && landlordEdited;
    const current = empty
      ? { empty: true }
      : landlordEdited
        ? { by: "landlord", daysSinceEdit, blankByChoice, rentType: "exact" }
        : { by: "sync", score: TRUST.pattern, rentType: roughForRough ? rentType : "exact" };

    const freshness = websiteFreshness({ landlordEdited, movedSinceLandlord });
    const readsInRow = 1 + (priorRuns.get(streakKey(key)) ?? 0);
    /*
     * A withdrawal the page states outright (Wyatt, 2026-12-09): a unit's own
     * page that says it is off the market, or a page that still answered 404
     * a day after it first did (the sync counted those reads). It does not wait for a
     * second read; one that is only missing from a read still does.
     */
    const stated = action === "withdraw" && !!(c.detail?.offMarket || c.detail?.confirmedGone || c.detail?.pageGone);
    let verdict = decide({ action, field, rentType, inferred, readsInRow, stated, claim: { trust, readQuality, rightThing, freshness } }, current);
    // Descriptions and specials change on the weekly read only (Wyatt, 2026-11-24).
    if (c.kind === "property_updated") verdict = { ...verdict, apply: false, borderline: false, reason: "descriptions and specials change on the weekly read, not the daily sync" };
    // The listing gate (billing, agreement) and units owned elsewhere stand whatever the score.
    // So does the hold on a unit that may be a new one renamed: neither side is acted on until the landlord settles it.
    const blocked = (c.gated && c.kind !== "unit_new") || c.elsewhere || c.lookalike || c.unnamedPlan ? c.note ?? "blocked by the listing gate" : null;
    if (blocked) verdict = { ...verdict, apply: false, borderline: false, reason: blocked };

    rows.push({
      _i: (changes ?? []).indexOf(c),
      change_key: key,
      kind: c.kind,
      unit_key: c.unitKey ?? null,
      unit_id: unitId,
      lease_id: leaseId,
      field,
      action,
      old_value: c.old ?? null,
      new_value: c.new ?? null,
      source,
      platform,
      trust,
      read_quality: round(readQuality),
      right_thing: rightThing,
      freshness,
      score: round(verdict.score),
      current_score: round(verdict.current),
      need: round(verdict.need),
      bar: verdict.bar,
      reads_in_row: readsInRow,
      ledger_apply: !!verdict.apply,
      ledger_hidden: !!verdict.hidden,
      ledger_reason: verdict.reason ?? null,
      borderline: !!verdict.borderline,
      policy_apply: holdReason ? false : !!c.verdict?.apply,
      policy_reason: holdReason ? `run held: ${holdReason}` : c.verdict?.reason ?? null,
      landlord_edited: landlordEdited,
      // What decide() was given, so a Jev pass can score it again (never stored).
      _in: { action, field, rentType, stated, roughForRough: !!roughForRough, settled, settledBy: c.note ?? null, onlyUnit: c.facts?.rentOnlyUnit === true, inferred, readsInRow, claim: { trust, readQuality, rightThing, freshness }, current, weekly: c.kind === "property_updated", blocked, unitName: db?.name ?? snapUnit?.name ?? null,
        // Whether the website itself has used this unit's name (the sync made it, or an alias was learned).
        unitSiteNamed: !!db && (String(learnings?.synced?.get(`unit:${db.id}`)?.siteKey ?? "").startsWith("n:") || [...(learnings?.aliases?.values?.() ?? [])].includes(db.id)),
        unitLayout: db ? [db.bedrooms != null ? `${Number(db.bedrooms) === 0 ? "studio" : `${db.bedrooms} bed`}` : null, db.bathrooms != null ? `${db.bathrooms} bath` : null, Number(db.area) > 0 ? `${Number(db.area).toLocaleString("en-US")} sq ft` : null].filter(Boolean).join(", ") : null },
    });
  }
  return rows;
}

const round = (n) => Math.round(Number(n) * 1000) / 1000;

/*
 * Sources whose facts Jev checks against the page text. A feed, portal or
 * unit page is taken as read (1.0), and so is structured data (embedded JSON
 * such as RentCafe's), which is not in the visible text Jev reads.
 */
export const PAGE_READ_SOURCES = new Set(["model", "pattern", "recipe", "portalSite", "unit_page_text"]);

/*
 * Score a row again with Jev's answers (jev.js).
 *   jev  { status: "ok" | "failed" | "no_text" | "skipped", parts: [{ part, p, choice, rough, rightThing }], model, error }
 * Read quality is the lowest probability Jev gives a fact code read; a
 * starting-at or range price, or (for a basis change) an unstated basis, caps
 * it at ROUGH_CAP; the right-building answer scales right thing. A page-read
 * change Jev could not check waits for the next read (PRD).
 */
/*
 *   thresholds  Jev thresholds a person set, by kind (jevThresholds.js). A
 *               change whose answer to its kind's main question reaches its
 *               kind's threshold counts as confirmed: Jev does not pull its
 *               read quality down. Kinds with none keep using Jev's answer as is.
 */
export function rescoreWithJev(row, jev, thresholds = {}) {
  const inp = row._in;
  const stored = { status: jev.status, model: jev.model ?? null, parts: jev.parts ?? [], error: jev.error ?? null, ...(jev.ownBlock != null ? { ownBlock: !!jev.ownBlock } : {}) };
  if (!inp) return { ...row, jev: stored };
  const pageRead = PAGE_READ_SOURCES.has(row.source);
  let readQuality = inp.claim.readQuality;
  let rightThing = inp.claim.rightThing;
  let rentType = inp.rentType;
  const kind = jevKindOf({ ...row, jev: { parts: jev.parts ?? [] } });
  const setAt = kind && jev.model !== "code" ? thresholds?.[kind] : null;
  for (const part of jev.parts ?? []) {
    if (part.p == null) continue;
    if (part.rightThing) {
      rightThing *= part.p;
      continue;
    }
    if (!pageRead) continue;
    if (part.rough) {
      if (part.part === "rentType" && part.choice && part.choice !== "exact") {
        rentType = part.choice;
        if (!inp.roughForRough) readQuality = Math.min(readQuality, ROUGH_CAP);
      }
      if (part.part === "basis" && part.choice === "not_stated" && inp.field === "rentIsPerPerson") readQuality = Math.min(readQuality, ROUGH_CAP);
      continue;
    }
    // A new lease's date or lengths the text does not state do not sink its price.
    if (part.soft) continue;
    const p = part.invert ? 1 - part.p : part.p;
    if (setAt != null && part.part === PART_OF[kind] && p >= setAt) continue;
    readQuality = Math.min(readQuality, p);
  }
  /*
   * A model read of a rent Jev confirms (JEV_CONFIRMED or more on the exact
   * price, and the price itself, not a starting-at one or a range), taken
   * from the unit's own block of text, is trusted like structured data
   * (Wyatt, 2026-12-08). A price off a plan list or a neighbour's card is
   * not the unit's own block (jev.ownBlock, set by jevPass).
   */
  let trust = inp.claim.trust;
  // The cut-off follows a rent threshold a person set on the scorecard, never under JEV_CONFIRMED_FLOOR (PR 509 review).
  const confirmedAt = thresholds?.rent != null ? Math.max(JEV_CONFIRMED_FLOOR, Number(thresholds.rent)) : JEV_CONFIRMED;
  const rentPart = (jev.parts ?? []).find((p) => p.part === "rent");
  const typePart = (jev.parts ?? []).find((p) => p.part === "rentType");
  const jevConfirmed =
    row.source === "model" &&
    jev.status === "ok" &&
    jev.ownBlock === true &&
    inp.field === "rent" &&
    rentPart?.p != null &&
    rentPart.p >= confirmedAt &&
    rentType === "exact" &&
    // A lone unit's "from $X" is taken as exact by the reader, so Jev is not
    // asked the rent-type question: that price stays at a model read's trust.
    !inp.onlyUnit &&
    (!typePart || typePart.choice === "exact");
  if (jevConfirmed) trust = Math.max(trust, TRUST.jevConfirmed);
  const claim = { ...inp.claim, trust, readQuality, rightThing };
  let verdict = decide({ ...inp, rentType, claim }, inp.current);
  if (pageRead && jev.status !== "ok" && jev.status !== "skipped") {
    verdict = { ...verdict, apply: false, borderline: false, reason: jev.status === "no_text" ? "Jev had no page text to check this against; it waits for the next read" : "Jev could not check this read; it waits for the next read" };
  }
  if (inp.weekly) verdict = { ...verdict, apply: false, borderline: false, reason: "descriptions and specials change on the weekly read, not the daily sync" };
  if (inp.blocked) verdict = { ...verdict, apply: false, borderline: false, reason: inp.blocked };
  return {
    ...row,
    trust,
    read_quality: round(readQuality),
    right_thing: round(rightThing),
    score: round(verdict.score),
    current_score: round(verdict.current),
    need: round(verdict.need),
    ledger_apply: !!verdict.apply,
    ledger_hidden: !!verdict.hidden,
    ledger_reason: verdict.reason ?? null,
    borderline: !!verdict.borderline,
    jev: stored,
  };
}

/*
 * The key a "seen N reads in a row" streak is counted on: the change key,
 * without the website unit's key when the change names a lease. One lease's
 * change is the same change whichever key a read gave its unit: the Sunday
 * model read keys Union's IvaS1 "n:ivas1", the weekday code read that misses
 * it has no unit key, and the switch reset the streak every week, so a
 * withdrawal seen on five reads still said "seen gone on 1 read" (2026-12-08).
 * Works on stored keys too, so the streak carries across this change.
 */
export function streakKey(key) {
  const m = String(key ?? "").match(/^([^|]*)\|([^|]*)\|([^|]*)\|/);
  if (!m || !m[3]) return key;
  return `${m[1]}||${m[3]}|${String(key).slice(m[0].length)}`;
}

export const RUN_MARKER = "run";

/* What a run's marker records about the read: { complete, seenUnits }. */
export function runSeen(snapshot, changes) {
  return { complete: !!snapshot?.unitListComplete, seenUnits: [...new Set(changes?.seenUnitIds ?? [])] };
}

const isWithdrawKey = (key) => String(key ?? "").startsWith("lease_withdrawn|");

/*
 * For each streak key, how many of the listing's latest runs in a row
 * planned it. Pure, for tests: rows newest first, as priorRunsFor reads them.
 *
 * A withdrawal counts only on a read that saw the unit (the row has the
 * website unit's key: its price is gone from the plan) or saw the whole unit
 * list. A partial read that missed the unit says nothing either way: it
 * neither counts nor breaks the streak (Union's weekday code reads see 34 of
 * 60 units). A run with no marker (before this change) that planned it
 * without a unit key does not count either.
 */
export function streaksFrom(data) {
  const runs = [];
  const keysBy = new Map();
  const info = new Map();
  const unitOf = new Map();
  for (const r of data ?? []) {
    if (!keysBy.has(r.run_id)) {
      keysBy.set(r.run_id, new Map());
      runs.push(r.run_id);
    }
    if (r.change_key === RUN_MARKER) {
      if (r.new_value && typeof r.new_value === "object" && "complete" in r.new_value) info.set(r.run_id, r.new_value);
      continue;
    }
    const k = streakKey(r.change_key);
    const keys = keysBy.get(r.run_id);
    keys.set(k, keys.get(k) || !!r.unit_key);
    if (r.unit_id && !unitOf.has(k)) unitOf.set(k, r.unit_id);
  }
  const out = new Map();
  const all = new Set((data ?? []).filter((r) => r.change_key !== RUN_MARKER).map((r) => streakKey(r.change_key)));
  for (const key of all) {
    let n = 0;
    for (const run of runs) {
      const keys = keysBy.get(run);
      const seen = info.get(run);
      if (!isWithdrawKey(key)) {
        if (!keys.has(key)) break;
        n += 1;
        continue;
      }
      const unit = unitOf.get(key);
      const sawUnit = !!seen && (seen.complete || (!!unit && (seen.seenUnits ?? []).includes(unit)));
      if (keys.has(key)) {
        if (keys.get(key) || seen?.complete) n += 1;
        continue;
      }
      // Not planned: a read that saw the unit (or the whole list) breaks the
      // streak; a partial one that missed it is skipped.
      if (seen && !sawUnit) continue;
      break;
    }
    if (n) out.set(key, n);
  }
  return { priorRuns: out, priorRunsSeen: runs.length > 0 };
}

/* The same change across runs: kind, unit, lease, field and new value. */
export function changeKey(c) {
  const lease = c.leaseId ?? c.detail?.leaseId ?? "";
  return `${c.kind}|${c.unitKey ?? ""}|${lease}|${c.field ?? ""}|${JSON.stringify(c.new ?? null)}`;
}

/*
 * Whether every change of a run came from a reader platform on the allowed
 * list (SYNC_LEDGER_PLATFORMS). An empty run or an empty list is never on it.
 */
export function onPlatforms(platforms, allowed) {
  const ok = (allowed ?? []).map((p) => String(p).toLowerCase());
  const list = [...new Set((platforms ?? []).filter((p) => p && p !== RUN_MARKER).map((p) => String(p).toLowerCase()))];
  return ok.length > 0 && list.length > 0 && list.every((p) => ok.includes(p));
}

/*
 * Whether a run the churn guard held may go ahead under the ledger: every
 * change came from an approved reader type, or at least half the changes the
 * ledger would apply were planned on the read before too (Wyatt, 2026-12-10).
 */
/*
 * Whether a scored run was held by the churn guard with a change the ledger
 * would apply (or scored enough for) still on its first read. Such a run needs
 * one more read to be released, even when the page has not changed since.
 * A held run that was released is re-scored at most once: the next read finds
 * nothing left to hold.
 */
export function heldForSecondRead(rows) {
  const run = (rows ?? []).filter((r) => r.platform !== RUN_MARKER);
  if (!run.some((r) => String(r.policy_reason ?? "").startsWith("run held: churn_hold"))) return false;
  return run.some((r) => Number(r.reads_in_row) < 2 && (r.ledger_apply || Number(r.score) >= Number(r.need)));
}

export function releasesBatch(rows, allowed) {
  const scored = (rows ?? []).filter((r) => r.platform !== RUN_MARKER);
  if (onPlatforms(scored.map((r) => r.platform), allowed)) return true;
  const applying = scored.filter((r) => r.ledger_apply);
  // Nothing the ledger would apply: releasing gains nothing and would switch the
  // hold's other protections off (hidden prices, learned names, Undo expiry).
  if (!applying.length) return false;
  return applying.filter((r) => Number(r.reads_in_row) >= 2).length * 2 >= applying.length;
}
