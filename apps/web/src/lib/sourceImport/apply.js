/*
 * Lay a snapshot over a listing.
 *
 * The one writer for both halves of the feature. A first import applies a
 * snapshot to an empty draft; the weekly sync applies a fresh snapshot to a
 * live listing. The rules (Wyatt, 2026-10-20) are the same either way, the
 * difference is only what is already there:
 *
 *   - A unit matches by name, then by layout and size. A unit the site has
 *     and the listing lacks is added and published (Wyatt, 2026-11-11), or
 *     added as a draft when its name is in a different shape from the
 *     listing's units or the landlord cannot publish yet. A unit the listing
 *     has and the site dropped has its leases withdrawn, never removed.
 *   - A lease is one price on one unit. The same price on the site updates
 *     that lease's details (lengths, date, apartments). A price the site no
 *     longer offers makes its lease unavailable. A new price is a new lease.
 *     A lease's price is never changed and a lease is never deleted.
 *   - Bed, bath and size changes to a unit are flagged, not applied. A lease
 *     coming back from unavailable is flagged unless it was the sync that
 *     withdrew it.
 *   - More than a fifth of the listing's leases changing at once holds the
 *     whole run for a person. So does a snapshot the reader was not sure of.
 *   - Only the listing owner's own leases are touched. Other landlords'
 *     offerings on the same building are never read or written.
 *
 * Every decision is a change record. Applied or held, it is written to
 * listing_source_events with enough detail to replay it later (applyEvents),
 * which is what the "proposed changes" review and the digest email read.
 */
import supabase from "@/lib/supabase";
import { updateAsUser } from "@/lib/supabaseWithUser";
import { unitNameKey, apartmentsLabel, cleanUnitName } from "@/utils/unitName";
import { listingUnitFormat, formatConflict } from "@/utils/unitFormat";
import { nextUnitSortOrder } from "@/lib/listings/unitNames";
import { copyRemoteImage, copyRemoteImages, addressSlug } from "./assets.js";
import { judgeChange } from "./model.js";
import { bareCoveredPlan, churnCheck, decideSyncChange, DENY, heldToSettle, seenBy } from "./syncPolicy.js";
import { loadLearnings, saveLearnings, writtenRows } from "./learn.js";
import { applyAliases, convertRentBasis, isSyncBlank, learnableSiteName, rentBasisFrom, renamedUnitKey, trimForLandlord } from "./learnRules.js";
import { summarize } from "./snapshot.js";
import { HELD_FOR_BILLING_MESSAGE, checkListingGate, gateMessage } from "@/lib/billing/listingGate";
import { sameSite } from "@/lib/listingDraft/fetchSite";
import { replaceHiddenRents, saveHiddenRents, unconfirmHiddenRents } from "@/lib/listings/hiddenRents";

const REJECTED_QUIET_DAYS = 30;
// A floor plan priced by a leasing portal carries a lease per apartment per
// lease length: five apartments at ten lengths is fifty.
const MAX_LEASES_PER_UNIT = 120;

// ---------------------------------------------------------------- state

export async function loadListingState(listingId) {
  const select = (seen) =>
    `id, title, address, description, furnished, home_type_id, lease_type, published_at, deleted_at,
       contact_name, contact_email, contact_phone, source_url,
       listing_landlords(user_id, is_primary),
       listing_units(id, name, bedrooms, bathrooms, area, floor_plan_image_url, published_at, deleted_at, sort_order,${seen ? " source_seen_at," : ""}
         unit_leases(id, rent, rent_is_per_person, lease_term_months, available_from, unavailable, is_active, owner_id, description, deleted_at, published_at, contact_email)),
       listing_images(id, url, unit_id, sort_order, source),
       listing_amenities(*), listing_utilities(*),
       listing_custom_amenities(id, label),
       listing_concessions(id, description, active, last_verified_source)`;
  let { data: row, error } = await supabase.from("listings").select(select(true)).eq("id", listingId).maybeSingle();
  // Before migration 202611110002 there is no source_seen_at: read without
  // it, and the sync then withdraws no missing unit (none was ever seen).
  let seenColumn = true;
  if (error && /source_seen_at/.test(error.message ?? "")) {
    seenColumn = false;
    ({ data: row, error } = await supabase.from("listings").select(select(false)).eq("id", listingId).maybeSingle());
  }
  if (error) throw new Error(`load listing: ${error.message}`);
  if (!row || row.deleted_at) return null;
  // Units a person removed, by name: a sync must not quietly put them back.
  row.removedUnitNames = (row.listing_units ?? []).filter((u) => u.deleted_at && u.name).map((u) => u.name);
  row.listing_units = (row.listing_units ?? []).filter((u) => !u.deleted_at);
  row.seenColumn = seenColumn;
  for (const u of row.listing_units) u.unit_leases = (u.unit_leases ?? []).filter((l) => !l.deleted_at);
  return row;
}

const ownerIdsOf = (state) => (state.listing_landlords ?? []).map((l) => l.user_id);
const primaryOwner = (state) => (state.listing_landlords ?? []).find((l) => l.is_primary)?.user_id ?? ownerIdsOf(state)[0] ?? null;
const isMine = (lease, ownerIds) => !lease.owner_id || ownerIds.includes(lease.owner_id);

// ---------------------------------------------------------------- matching

import { matchUnits, sameName, nameMatchAliases, norm, nameWithin, genericName, namesAUnit, stableJson } from "./match.js";
import { saveShadowScores, ledgerDecides, ledgerReleasesBatch } from "./shadowStore.js";
import { changeKey } from "./shadow.js";
import { checkStuck } from "./checker.js";
import { markLandlordSet, relistBlocked, restoreCoreProvenance } from "@/lib/agents/coreWrites";
export { matchUnits, sameName, nameMatchAliases };

const leaseKey = (rent, perPerson) => (rent == null ? "none" : `${Math.round(Number(rent))}:${perPerson ? "pp" : "whole"}`);
// A lease column against its key in a change's old and new values.
const DIFF_KEY = { rent: "rent", rent_is_per_person: "rentIsPerPerson", lease_term_months: "leaseTermMonths", available_from: "availableFrom", description: "apartments" };

/* The rent basis (per person true, whole unit false) these leases all share, else null. */
const basisAgreed = (leases) => {
  const b = new Set((leases ?? []).filter((l) => l.rent != null && l.rent_is_per_person != null).map((l) => !!l.rent_is_per_person));
  return b.size === 1 ? [...b][0] : null;
};
const sameTerms = (a, b) => JSON.stringify([...(a ?? [])].map(Number).sort((x, y) => x - y)) === JSON.stringify([...(b ?? [])].map(Number).sort((x, y) => x - y));

// ---------------------------------------------------------------- the listing gate

/*
 * A change that puts a lease in front of students: a new published lease, or
 * a withdrawn one coming back. Those pass the same listing gate a landlord's
 * publish does (payment method, commission agreement, coverage), Wyatt
 * 2026-11-06; until then they wait for the landlord.
 */
export function putsLeaseLive(c) {
  const d = c.detail ?? {};
  if (c.kind === "lease_new") return !d.draft;
  // A new unit a sync publishes (Wyatt, 2026-11-11) goes live with its leases.
  if (c.kind === "unit_new") return !!d.publish && !d.draft;
  if (c.kind === "unit_relisted") return true;
  return d.op === "lease_update" && d.patch?.unavailable === false;
}

/*
 * The gate for one owner and listing, and the units going live (each must be on
 * the agreement, not just the building; review of 2026-11-07). Fails closed: an
 * error holds the change.
 */
async function gateFor(userId, listingId, unitIds = [], newUnitName = null) {
  if (!userId) return { allowed: true };
  try {
    // A unit the sync is about to add has no row yet: checked by name, so a
    // property covered by named units (Exhibit A) needs an addendum for it.
    const newUnits = newUnitName ? [{ listingId, name: newUnitName }] : [];
    const g = await checkListingGate(supabase, userId, { listingIds: [listingId], unitIds: unitIds.filter(Boolean), newUnits });
    if (g.allowed) return { allowed: true, message: null };
    const missing = g.missing ?? [];
    const uncovered = g.uncovered ?? [];
    /*
     * Only the agreement stands in the way: an addendum. A new unit at an
     * address the agreement covers is covered by its terms (option A,
     * 2026-11-07), so this is a property not on it yet, or named units that
     * are not.
     */
    const units = uncovered.flatMap((u) => u.missingUnits ?? []);
    const address = uncovered[0]?.address ?? null;
    const addendum = missing.length === 1 && missing[0] === "agreement" && uncovered.length
      ? { what: units.length ? `${units.join(", ")}${address ? ` at ${address}` : ""}` : address ?? "this property" }
      : null;
    // Named for an account with an authorized signer: the paper copy and payment method are theirs.
    return { allowed: false, message: gateMessage(missing, uncovered, { signerName: g.payer?.name ?? null }), addendum };
  } catch (err) {
    console.error(`[source-import] listing gate for ${listingId}: ${err?.message}`);
    return { allowed: false, message: "Could not check the listing gate; held for the landlord." };
  }
}

// One gate answer per unit for a run (a sync can put several leases on one unit live).
// A new unit is keyed by its name, since it has no id yet.
function cachedGate(userId, listingId) {
  const seen = new Map();
  return (unitId, newUnitName = null) => {
    const key = unitId ?? (newUnitName ? `new:${newUnitName}` : "");
    if (!seen.has(key)) seen.set(key, gateFor(userId, listingId, unitId ? [unitId] : [], unitId ? null : newUnitName));
    return seen.get(key);
  };
}

// The name a new unit will be saved under, for the agreement check.
function newUnitNameOf(c) {
  if (c.kind !== "unit_new") return null;
  const name = c.detail?.unit?.name;
  return name ? cleanUnitName(name) || null : null;
}

// The note on a new unit the agreement does not cover yet.
function addendumNote(gate) {
  return `added as a draft: ${gate.addendum.what} is not on the marketing agreement yet, so the landlord needs to sign an addendum before it can go live`;
}

// ---------------------------------------------------------------- planning

/*
 * Everything the snapshot would change, as replayable change records. Pure:
 * reads the loaded state, writes nothing.
 *
 * mode "import" fills a fresh draft; mode "sync" reconciles a listing that
 * already has data. The difference shows up in a few places: a sync leaves
 * prose alone and withdraws what the website stopped showing, an import
 * writes everything.
 *
 * A sync's new unit is published (Wyatt, 2026-11-11), unless its name is in a
 * different shape from the listing's units ("Apt 201" on a listing of floor
 * plans, utils/unitFormat.js): then it is added as a draft for a person.
 */
/*
 * Unit tabs in layout order: studios first, then bedrooms, bathrooms, size,
 * then name. The same order as the editor's "Sort by beds and baths".
 */
const layoutCompare = (a, b) =>
  (a.bedrooms ?? 99) - (b.bedrooms ?? 99) ||
  (Number(a.bathrooms) || 99) - (Number(b.bathrooms) || 99) ||
  (Number(a.area) || 0) - (Number(b.area) || 0) ||
  String(a.name ?? "").localeCompare(String(b.name ?? ""), undefined, { numeric: true });

async function unitsInOrder(listingId) {
  const { data } = await supabase.from("listing_units").select("id, name, bedrooms, bathrooms, area, sort_order").eq("listing_id", listingId).is("deleted_at", null).order("sort_order", { ascending: true });
  return data ?? [];
}

/* Whether the listing's tabs are already in layout order (nobody rearranged them). */
async function inLayoutOrder(listingId) {
  const units = await unitsInOrder(listingId);
  return units.map((u) => u.id).join() === [...units].sort(layoutCompare).map((u) => u.id).join();
}

/* Put the listing's units in layout order. */
export async function sortUnitsByLayout(listingId) {
  const units = await unitsInOrder(listingId);
  const sorted = [...units].sort(layoutCompare);
  await Promise.all(
    sorted.map((u, i) => (u.sort_order === i ? null : supabase.from("listing_units").update({ sort_order: i }).eq("id", u.id).eq("listing_id", listingId))).filter(Boolean)
  );
}

/* Delete the property's cover when it is a Street View placeholder. */
async function dropStreetViewCover(listingId) {
  const { data: cover } = await supabase
    .from("listing_images")
    .select("id, source")
    .eq("listing_id", listingId)
    .is("unit_id", null)
    .order("sort_order", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (cover?.source !== "street_view") return false;
  const { error } = await supabase.from("listing_images").delete().eq("id", cover.id);
  if (error) {
    console.error("[source-import] street view cover not removed:", error.message);
    return false;
  }
  return true;
}

/*
 *   images   photos and floor plan drawings are part of this run. The daily
 *            sync leaves them to the weekly deep read (Wyatt, 2026-11-12): a
 *            new plan goes up without them, and Sunday's read fills them in
 *            (a unit with no photos or no drawing is always topped up).
 */
export function planChanges({ state, snapshot, mode, ownerIds, withdrawnBySync = new Set(), takeover = null, shadowedBy = new Map(), images = true, hidden = null, syncBlanks = new Set() }) {
  const changes = [];
  const push = (c) => changes.push({ auto: true, ...c });
  const p = snapshot.property;

  // ---- property fields
  const patch = {};
  if (mode === "import") {
    if (p.name && !state.title) patch.title = p.name;
    if (p.description && !state.description?.trim()) patch.description = p.description;
    if (p.furnished != null) patch.furnished = p.furnished;
    for (const [k, v] of [["contact_name", p.contactName], ["contact_email", p.contactEmail], ["contact_phone", p.contactPhone]]) {
      if (v && !state[k]) patch[k] = v;
    }
    // A fuller address from the site than the picker had, same street number.
    const num = (a) => String(a ?? "").match(/^\s*(\d+)/)?.[1];
    if (p.address && num(p.address) && (!num(state.address) || (num(p.address) === num(state.address) && p.address.length > (state.address ?? "").length + 4))) {
      patch.address = p.address;
    }
  } else if (takeover) {
    /*
     * A building Proximity listed with nobody behind it (from student
     * reviews), just claimed. What it had was a stub: the landlord's own
     * website writes the description, and the landlord's contact replaces
     * whatever the stub carried. Units and leases stay proposed changes.
     */
    if (p.description) patch.description = p.description;
    for (const [k, v] of [["contact_name", takeover.contact?.name], ["contact_email", takeover.contact?.email], ["contact_phone", takeover.contact?.phone]]) {
      if (v && state[k] !== v) patch[k] = v;
    }
  } else if (p.description && !state.description?.trim()) {
    patch.description = p.description;
  }
  const amenities = mode === "import" ? p.amenities : [];
  const utilities = mode === "import" ? p.utilities : [];
  const have = new Set((state.listing_custom_amenities ?? []).map((a) => a.label.toLowerCase()));
  const customAmenities = mode === "import" ? p.customAmenities.filter((a) => !have.has(a.toLowerCase())) : [];
  // A special reworded between reads ("Two Months FREE!" one day, "Receive
  // 2 months free" the next) is the same special, not a new one and a gone one.
  const activeConcessions = (state.listing_concessions ?? []).filter((c) => c.active);
  const concessions = p.concessions.filter((c) => !activeConcessions.some((h) => sameSpecial(h.description, c)));
  const staleConcessions =
    mode === "sync"
      ? activeConcessions
          .filter((c) => c.last_verified_source === "source-sync" && !p.concessions.some((n) => sameSpecial(n, c.description)))
          .map((c) => c.id)
      : [];
  if (Object.keys(patch).length || amenities.length || utilities.length || customAmenities.length || concessions.length || staleConcessions.length) {
    push({
      kind: "property_updated",
      field: Object.keys(patch).join(",") || "extras",
      old: null,
      new: patch,
      detail: { op: "property_update", patch, amenities, utilities, customAmenities, concessions, staleConcessions, homeType: mode === "import" ? p.homeType : null },
    });
  }

  // ---- property photos: only when the listing has none of its own
  const propertyPhotoCount = (state.listing_images ?? []).filter((i) => !i.unit_id && i.source !== "street_view").length;
  if (images && p.photos.length && propertyPhotoCount === 0) {
    push({ kind: "photos_added", field: "property", old: 0, new: p.photos.length, detail: { op: "photos_add", unitId: null, urls: p.photos.map((x) => x.url) } });
  }

  // ---- units and leases
  // Studios first, then by bedrooms, bathrooms and size: the order students
  // and landlords expect, whatever order the site listed them in.
  const ordered = [...snapshot.units].sort(
    (a, b) => (a.bedrooms ?? 99) - (b.bedrooms ?? 99) || (a.bathrooms ?? 99) - (b.bathrooms ?? 99) || (a.area ?? 0) - (b.area ?? 0) || String(a.name ?? "").localeCompare(String(b.name ?? ""))
  );
  const place = `${state.address ?? ""} ${state.title ?? ""}`;
  // Whether the listing names its homes ("Apt B", "Tokyo", "302"), not just its layouts.
  const tracksNamedUnits = state.listing_units.some((u) => namesAUnit(u.name, place));
  const { pairs, unmatched } = matchUnits(ordered, state.listing_units, { place });
  /*
   * A site that prices nothing ("Call For Price" on every plan, LOCAL on
   * Delmar, Wyatt 2026-11-09) says nothing about which plans are let, even
   * the ones on a waitlist: every plan is offered at a price to ask for. The
   * sync keeps the leases a plan has, and a new plan gets one live lease with
   * no price.
   */
  const pricesUnknown = mode === "sync" && ordered.length > 0 && !ordered.some((u) => (u.offers ?? []).some((o) => o.rent != null));
  const askForPrice = { rent: null, rentIsPerPerson: null, leaseTermMonths: [], availableFrom: null, apartments: [] };
  const listingFormat = mode === "sync" ? listingUnitFormat(state.listing_units.map((u) => u.name)) : null;
  const listingLeases = state.listing_units.flatMap((u) => u.unit_leases.filter((l) => isMine(l, ownerIds)));
  // A new plan's price with no stated basis takes the basis the listing's
  // leases agree on (sync only; an import says so in its notes instead).
  const listingBasis = mode === "sync" ? basisAgreed(listingLeases) : null;
  const withBasis = (offers) => (listingBasis === null ? offers : offers.map((o) => (o.rent != null && o.rentIsPerPerson == null ? { ...o, rentIsPerPerson: listingBasis } : o)));
  /*
   * Hidden prices (Wyatt, 2026-11-20; PR 474 review answers 2026-11-23). A
   * lease with no public rent is the landlord's choice, unless the sync
   * itself wrote it blank (a "call for price" read, `syncBlanks`): that is
   * only a price not known yet, and a later read may publish one. On a
   * sync, the website's price for a chosen blank goes to the server-only
   * hidden store (lib/listings/hiddenRents.js, pushed onto `hidden`), never
   * to the public rent, and is neither a new lease nor a reason to withdraw
   * that lease. A listing whose landlord chose no prices at all keeps every
   * plan unpriced, new ones and sold-out ones included, with the website
   * price hidden. A plan the website marks sold out is still withdrawn.
   */
  const hideFor = mode === "sync" && !pricesUnknown;
  const listingNoPrice =
    hideFor && listingLeases.some((l) => l.rent == null && !syncBlanks.has(l.id)) && !listingLeases.some((l) => l.rent != null);
  const blankIsChoice = (l) => l.rent == null && (listingNoPrice || !syncBlanks.has(l.id));
  // Cheapest per person: a whole-unit price is split across its bedrooms
  // before comparing, so the basis never decides which price wins.
  const cheapestOffer = (offers, beds) => {
    const each = (o) => (o.rentIsPerPerson === false ? o.rent / Math.max(1, Number(beds) || 1) : o.rent);
    return (offers ?? []).filter((o) => o.rent != null).reduce((best, o) => (!best || each(o) < each(best) ? o : best), null);
  };
  const hiddenFrom = (o, basis, lease = null) => ({ rent: o.rent, perPerson: o.rentIsPerPerson ?? basis ?? lease?.rent_is_per_person ?? null });
  for (const { snap, db } of pairs) {
    const label = snap.name ?? `${snap.bedrooms ?? "?"} bed / ${snap.bathrooms ?? "?"} bath`;
    if (!db) {
      if (mode === "sync" && bareCoveredPlan(snap, state.listing_units)) continue;
      /*
       * A plan the website does not name ("1 bed / 1 bath", "Studio") says
       * nothing reliable about which home it is, so a sync never adds it as
       * a new unit to a listing that already has units (Wyatt, 2026-11-28:
       * University Square's page showing three bare layouts next to Tokyo,
       * London and Rome). It is kept as a note. A listing with no units yet
       * still takes it, or a site that never names its plans could never be
       * listed. Only a listing that tracks named units: one made of layout
       * plans alone ("Studio", "1 Bedroom", LOCAL on Delmar) still gains a
       * new layout (PR 508 review).
       */
      if (mode === "sync" && tracksNamedUnits && !namesAUnit(snap.name, place)) {
        push({ kind: "unit_new", unitKey: snap.key, field: "unit", old: null, unnamedPlan: true, note: DENY.unnamedPlan,
          new: { name: snap.name, bedrooms: snap.bedrooms, bathrooms: snap.bathrooms, area: snap.area, offers: (snap.offers ?? []).length },
          detail: { op: "none", label, draft: true } });
        continue;
      }
      const misshapen = mode === "sync" && formatConflict(listingFormat, snap.name);
      const hiddenNew = listingNoPrice ? cheapestOffer(snap.offers, snap.bedrooms) : null;
      const noPublicPrice = pricesUnknown || listingNoPrice;
      push({
        ...(misshapen ? { note: `listed as ${listingFormat === "plan" ? "floor plans" : "apartments"} here, so added as a draft` } : {}),
        // On the change, never in `detail`: detail is saved on the event,
        // which landlords can read (PR 478 review).
        ...(hiddenNew ? { hiddenRent: hiddenFrom(hiddenNew, listingBasis) } : {}),
        kind: "unit_new",
        unitKey: snap.key,
        field: "unit",
        old: null,
        new: { name: snap.name, bedrooms: snap.bedrooms, bathrooms: snap.bathrooms, area: snap.area, offers: noPublicPrice ? 1 : snap.offers.length },
        detail: {
          op: "unit_insert",
          label,
          unit: { name: snap.name, bedrooms: snap.bedrooms, bathrooms: snap.bathrooms, area: snap.area, floorPlanImageUrl: images ? snap.floorPlanImageUrl : null },
          offers: noPublicPrice ? [askForPrice] : withBasis(snap.offers),
          ...(snap.recipeAdded ? { recipeAdded: true } : {}),
          // A blank written because the website prices nothing, marked so a
          // later read can tell it from a landlord's blank (learnRules.js).
          ...(pricesUnknown ? { askForPrice: true } : {}),
          available: pricesUnknown ? true : snap.available,
          photos: images ? snap.photos : [],
          draft: misshapen,
          publish: mode === "sync" && !misshapen,
          ...(misshapen ? { formatConflict: listingFormat } : {}),
        },
      });
      continue;
    }

    // Specs: an import fills blanks; a sync only flags a disagreement.
    const specPatch = {};
    const specDiff = {};
    for (const f of ["bedrooms", "bathrooms", "area"]) {
      const sv = snap[f];
      const dv = db[f] == null ? null : Number(db[f]);
      if (sv == null) continue;
      if (dv == null) specPatch[f] = sv;
      else if (Number(sv) !== dv) specDiff[f] = { old: dv, new: sv };
    }
    if (images && snap.floorPlanImageUrl && !db.floor_plan_image_url) specPatch.floorPlanImageUrl = snap.floorPlanImageUrl;
    // Paired by layout and size, but the site calls it something else: say so.
    // ...unless the sync already knows the site's name for this unit (learn.js).
    if (snap.name && db.name && !sameName(snap.name, db.name) && !snap.aliasOf && !(snap.aka ?? []).some((a) => sameName(a, db.name))) {
      specDiff.name = { old: db.name, new: snap.name };
    }
    if (Object.keys(specPatch).length) {
      push({ kind: "unit_updated", unitKey: snap.key, unitId: db.id, field: Object.keys(specPatch).join(","), old: null, new: specPatch, detail: { op: "unit_update", unitId: db.id, label, patch: specPatch } });
    }
    if (Object.keys(specDiff).length) {
      const patchFromSite = Object.fromEntries(Object.entries(specDiff).map(([k, v]) => [k, v.new]));
      push({
        kind: "spec_mismatch",
        unitKey: snap.key,
        unitId: db.id,
        field: Object.keys(specDiff).join(","),
        old: Object.fromEntries(Object.entries(specDiff).map(([k, v]) => [k, v.old])),
        new: patchFromSite,
        auto: false,
        judge: true,
        detail: { op: "unit_update", unitId: db.id, label, patch: patchFromSite },
      });
    }
    const unitPhotoCount = (state.listing_images ?? []).filter((i) => i.unit_id === db.id).length;
    if (images && snap.photos.length && unitPhotoCount === 0) {
      push({ kind: "photos_added", unitKey: snap.key, unitId: db.id, field: "unit", old: 0, new: snap.photos.length, detail: { op: "photos_add", unitId: db.id, label, urls: snap.photos } });
    }
    if (pricesUnknown) continue;

    // Leases: one per price. The site's offers against the owner's leases.
    const mine = db.unit_leases.filter((l) => isMine(l, ownerIds));
    const byKey = new Map();
    for (const l of mine) {
      const k = leaseKey(l.rent, l.rent_is_per_person);
      // Two leases at one price is the duplicate this writer exists to stop;
      // the live one, else the first, is the one the site's offer lands on.
      if (!byKey.has(k) || (byKey.get(k).unavailable && !l.unavailable)) byKey.set(k, l);
    }
    const offers = snap.available ? snap.offers : [];
    /*
     * The landlord's unpriced leases on this plan, live or withdrawn, take
     * the website's cheapest price as their hidden price. One withdrawn
     * while the plan was off the website comes back unpriced. When the plan
     * has no public price at all, nothing else public changes here.
     */
    const blankMine = hideFor ? mine.filter(blankIsChoice) : [];
    const hiddenOffer = blankMine.length ? cheapestOffer(offers, snap.bedrooms) : null;
    if (hiddenOffer) {
      const basis = basisAgreed(mine) ?? listingBasis;
      for (const l of blankMine) hidden?.push({ leaseId: l.id, ...hiddenFrom(hiddenOffer, basis, l) });
      if (!blankMine.some((l) => !l.unavailable)) {
        const l = blankMine[0];
        push({
          kind: "unit_relisted",
          unitKey: snap.key,
          unitId: db.id,
          leaseId: l.id,
          field: "unavailable",
          old: true,
          new: false,
          auto: withdrawnBySync.has(l.id),
          judge: !withdrawnBySync.has(l.id),
          detail: { op: "lease_update", leaseId: l.id, label, patch: { unavailable: false, is_active: true } },
        });
      }
      if (!mine.some((l) => l.rent != null && !l.unavailable)) continue;
    }
    // A plan with none of the owner's leases on a listing that shows no
    // prices: it gets one unpriced lease, its website price hidden.
    const noLeaseOffer = listingNoPrice && !mine.length ? cheapestOffer(offers, snap.bedrooms) : null;
    if (noLeaseOffer) {
      push({
        kind: "lease_new",
        unitKey: snap.key,
        unitId: db.id,
        field: "rent",
        old: null,
        new: { rent: null, rentIsPerPerson: null, leaseTermMonths: [], availableFrom: null, apartments: [] },
        hiddenRent: hiddenFrom(noLeaseOffer, listingBasis),
        detail: { op: "lease_insert", unitId: db.id, label, offer: askForPrice, draft: false },
      });
      continue;
    }
    /*
     * A price the website gives no basis for (per person or whole unit) is
     * the lease at that number, whichever basis the landlord gave it, so an
     * unsure read never flips a per-person lease to a whole-unit one. A new
     * lease at such a price takes the basis the unit's (else the listing's)
     * leases agree on.
     */
    const keyFor = (o) => {
      if (o.rent == null || o.rentIsPerPerson != null) return leaseKey(o.rent, o.rentIsPerPerson);
      const pp = leaseKey(o.rent, true);
      const whole = leaseKey(o.rent, false);
      if (byKey.has(whole) && !byKey.get(whole).unavailable) return whole;
      if (byKey.has(pp)) return pp;
      return whole;
    };
    const seen = new Set();
    const unmatchedOffers = [];
    for (const o of offers) {
      const k = keyFor(o);
      seen.add(k);
      const l = byKey.get(k);
      if (!l) {
        if (o.rent == null && mine.some((x) => x.rent == null)) continue;
        unmatchedOffers.push(o);
        continue;
      }
      planLeaseUpdate(o, l);
    }
    /*
     * A price change edits the lease in place (Wyatt, 2026-10-26): on a sync,
     * an offer at a price the unit does not have and a live lease at a price
     * the site no longer shows are the same lease repriced, paired cheapest
     * to cheapest. Only what is left over is a new lease or a withdrawal, so
     * a plan that gains a second price gets a second lease and one that loses
     * a price loses one. An import still creates one lease per price.
     */
    // An unpriced lease the website prices is kept: its price went to hidden.
    const goneLeases = mine.filter((l) => !l.unavailable && !seen.has(leaseKey(l.rent, l.rent_is_per_person)) && !(hiddenOffer && blankIsChoice(l)));
    if (mode === "sync") {
      const byRent = (a, b) => (a.rent ?? 0) - (b.rent ?? 0);
      const pairsOffers = unmatchedOffers.filter((o) => o.rent != null).sort(byRent);
      const pairsLeases = goneLeases.filter((l) => l.rent != null).sort(byRent);
      while (pairsOffers.length && pairsLeases.length) {
        const o = pairsOffers.shift();
        const l = pairsLeases.shift();
        unmatchedOffers.splice(unmatchedOffers.indexOf(o), 1);
        goneLeases.splice(goneLeases.indexOf(l), 1);
        seen.add(leaseKey(l.rent, l.rent_is_per_person));
        planLeaseUpdate(o, l, { rent: o.rent, rent_is_per_person: o.rentIsPerPerson ?? l.rent_is_per_person });
      }
    }
    for (const site of unmatchedOffers) {
      const basis = mode === "sync" && site.rent != null && site.rentIsPerPerson == null ? basisAgreed(mine) ?? listingBasis : null;
      const o = basis === null ? site : { ...site, rentIsPerPerson: basis };
      push({
        kind: "lease_new",
        unitKey: snap.key,
        unitId: db.id,
        field: "rent",
        old: null,
        facts: { rentOnlyUnit: o.rentOnlyUnit === true },
        new: { rent: o.rent, rentIsPerPerson: o.rentIsPerPerson, leaseTermMonths: o.leaseTermMonths, availableFrom: o.availableFrom, apartments: o.apartments },
        detail: { op: "lease_insert", unitId: db.id, label, offer: o, draft: false },
      });
    }

    function planLeaseUpdate(o, l, repriced = null) {
      const apartments = leaseBlurb(o);
      const lp = { ...(repriced ?? {}) };
      const diff = {};
      if (repriced) diff.rent = { old: l.rent, new: o.rent };
      // Per person against whole unit at the same number is a different
      // price (4x on a 4 bed), so a basis the website states and the lease
      // does not share is a change of its own, always counted as churn.
      if (repriced && o.rentIsPerPerson != null && l.rent_is_per_person != null && !!o.rentIsPerPerson !== !!l.rent_is_per_person) {
        diff.rentIsPerPerson = { old: !!l.rent_is_per_person, new: !!o.rentIsPerPerson };
      }
      /*
       * A sync changes only what the site states (Wyatt, 2026-11-11: missing
       * facts never cause a change). Lease lengths read off the site's general
       * text rather than this plan, and a page read by the model that gives no
       * date, leave the lease's own values alone.
       */
      const termsStated = !(mode === "sync" && o.termsInferred);
      const dateStated = !(mode === "sync" && snap.fromModel && !o.dateStated);
      if (termsStated && o.leaseTermMonths.length && !sameTerms(o.leaseTermMonths, l.lease_term_months)) {
        lp.lease_term_months = o.leaseTermMonths;
        diff.leaseTermMonths = { old: l.lease_term_months ?? [], new: o.leaseTermMonths };
      }
      // A date that has arrived means available now: a site that says
      // "today" one day and "now" the next has not changed anything.
      if (dateStated && moveInKey(o.availableFrom) !== moveInKey(l.available_from)) {
        lp.available_from = o.availableFrom;
        diff.availableFrom = { old: l.available_from ?? null, new: o.availableFrom };
      }
      if (apartments && apartments !== l.description) {
        lp.description = apartments;
        diff.apartments = { old: l.description ?? null, new: apartments };
      }
      if (l.unavailable) {
        // Back on the site. Automatic only when it was the sync that took it down.
        push({
          kind: "unit_relisted",
          unitKey: snap.key,
          unitId: db.id,
          leaseId: l.id,
          field: "unavailable",
          old: true,
          new: false,
          auto: withdrawnBySync.has(l.id) || mode === "import",
          judge: !withdrawnBySync.has(l.id),
          detail: { op: "lease_update", leaseId: l.id, label, patch: { ...lp, unavailable: false, is_active: true } },
        });
      } else if (Object.keys(lp).length) {
        push({ kind: repriced ? "rent_change" : "lease_updated", facts: { fromModel: !!snap.fromModel, rentExact: o.rentExact !== false, rentOnlyUnit: o.rentOnlyUnit === true }, unitKey: snap.key, unitId: db.id, leaseId: l.id, field: Object.keys(diff).join(","), old: Object.fromEntries(Object.entries(diff).map(([k, v]) => [k, v.old])), new: Object.fromEntries(Object.entries(diff).map(([k, v]) => [k, v.new])), detail: { op: "lease_update", leaseId: l.id, label, patch: lp } });
      }
    }
    // A price the site no longer offers (or a unit it stopped offering).
    // What the site said about this plan's prices, for the policy: a page read
    // by the model that shows only a "starting at", or no price for a plan it
    // still lists as available, cannot say one of the listing's prices is gone
    // (Mansions on the Plaza, 2026-11-11: one "from $2,133" per plan read as
    // every per-length portal price withdrawn).
    const priceFacts = {
      fromModel: !!snap.fromModel,
      rentsExact: snap.offers.every((o) => o.rent == null || o.rentExact !== false),
      noPrice: snap.available && !snap.offers.some((o) => o.rent != null),
    };
    for (const l of goneLeases) {
      if (mode === "import") continue;
      // A Zillow page that says the apartment is off the market (the listing's own page): stated, like a unit page.
      const offMarket = !!snapshot.offMarket && !snap.available;
      push({ kind: "lease_withdrawn", facts: priceFacts, unitKey: snap.key, unitId: db.id, leaseId: l.id, field: "unavailable", old: false, new: true, ...(offMarket ? { note: "the listing's Zillow page says it is off the market, so it is treated as let" } : {}), detail: { op: "lease_withdraw", leaseId: l.id, label, rent: l.rent, ...(offMarket ? { offMarket: true } : {}) } });
    }
  }
  /*
   * A unit the website no longer shows has been let (Wyatt, 2026-11-11: "when
   * it can't find it, it withdraws"): its live leases are withdrawn, never
   * deleted, and come back on their own if the website shows the unit again.
   * Only flagged, as before, when the read says nothing about what is let:
   * no units at all (a blocked or broken page) or no prices anywhere.
   * Held for a person when a new unit of the same layout could be this one
   * under a new name.
   */
  if (mode === "sync") {
    // A page that still answered 404 a day after the first time (snapshot.pageGone) says every unit it showed is let.
    // So does a zero-unit read the sync believed (sync.js: a whole, confident list from a reader that has read this listing before).
    const readsLettings = !!snapshot.pageGone || !!snapshot.believedEmpty || (ordered.length > 0 && !pricesUnknown);
    // Units whose own page could not be read today: no reading, no verdict.
    // A page that keeps failing shows in the sources report instead.
    const unread = new Set(snapshot.unreadUnitIds ?? []);
    for (const u of unmatched) {
      if (unread.has(u.id)) continue;
      const live = u.unit_leases.filter((l) => isMine(l, ownerIds) && !l.unavailable);
      if (!live.length) continue;
      const label = u.name ?? `${u.bedrooms} bed / ${u.bathrooms} bath`;
      /*
       * Only a unit the website has shown can be gone from it (PR #418
       * review): one the landlord added by hand, one from another import
       * link or one the team loaded was never there, and stays as it is.
       */
      if (!u.source_seen_at) {
        push({ kind: "missing_unit", unitId: u.id, field: "unit", old: { name: u.name, bedrooms: u.bedrooms, bathrooms: u.bathrooms }, new: null, auto: false, notFromSite: true, detail: { op: "none", unitId: u.id, label, notFromSite: true } });
        continue;
      }
      if (!readsLettings) {
        push({ kind: "missing_unit", unitId: u.id, field: "unit", old: { name: u.name, bedrooms: u.bedrooms, bathrooms: u.bathrooms }, new: null, auto: false, detail: { op: "none", unitId: u.id, label } });
        continue;
      }
      // A note about an unnamed plan never becomes a unit, so it is not this one renamed (PR 508 review).
      const lookalike = changes.find(
        (c) => c.kind === "unit_new" && !c.unnamedPlan && Number(c.new?.bedrooms) === Number(u.bedrooms) && Number(c.new?.bathrooms) === Number(u.bathrooms)
      );
      /*
       * Perhaps the same unit under a new name. Neither side is acted on as if
       * it were certain: the old unit's leases stay up and the new one goes in
       * as a draft, so students never see the same home twice.
       */
      if (lookalike && !lookalike.detail?.draft) {
        lookalike.detail = { ...lookalike.detail, draft: true, publish: false, lookalikeOf: u.id };
        lookalike.note = `added as a draft: it has the same layout as ${label} and may be that unit renamed`;
      }
      /*
       * ...and on the runs after, while that draft is still a draft, the old
       * unit stays up: the draft now matches the website, so the old unit
       * looks gone, but which of the two is real is still the landlord's
       * call. Publishing or deleting the draft settles it.
       */
      const shadow = shadowedBy.get(u.id);
      /*
       * Two cases where the unit's absence is certain whatever the page read
       * missed (Wyatt, 2026-11-25):
       *   a duplicate   another unit on the listing, which the website does
       *                 show, has this unit's name plus the address and the
       *                 same leases (7350 Lindell: "302" beside "7350
       *                 Lindell Blvd. -302")
       *   superseded    the unit is named for its layout alone ("1 Bedroom")
       *                 and the website now names its plans of that layout
       *                 (5655 Pershing: Azure, Ruby and seven more)
       */
      const layoutOf = (x) => Number(x.bedrooms) === Number(u.bedrooms) && Number(x.bathrooms) === Number(u.bathrooms);
      const twin = lookalike || shadow ? null : pairs.find(({ db }) => db && db.id !== u.id && layoutOf(db) && nameWithin(u.name, db.name, place)
        && live.every((l) => (db.unit_leases ?? []).some((x) => !x.unavailable && Number(x.rent) === Number(l.rent) && sameTerms(x.lease_term_months, l.lease_term_months))))?.db ?? null;
      const namedPlans = lookalike || shadow || twin || !genericName(u.name) ? []
        : pairs.filter(({ snap, db }) => db && db.id !== u.id && norm(snap.name) && !genericName(snap.name) && Number(snap.bedrooms) === Number(u.bedrooms)
          && (snap.bathrooms == null || u.bathrooms == null || Number(snap.bathrooms) === Number(u.bathrooms)) && (snap.offers ?? []).some((o) => o.rent != null)).map(({ snap }) => snap.name);
      for (const l of live) {
        push({
          kind: "lease_withdrawn",
          unitId: u.id,
          leaseId: l.id,
          field: "unavailable",
          old: false,
          new: true,
          ...(lookalike ? { auto: false, judge: false, lookalike: true, note: `the website's new ${lookalike.detail?.label ?? "unit"} has the same layout and may be this unit renamed` } : {}),
          ...(!lookalike && shadow ? { auto: false, judge: false, lookalike: true, note: `the draft ${shadow} may be this unit renamed; publishing or deleting that draft settles it` } : {}),
          ...(twin ? { note: `a duplicate of ${twin.name}, which the website shows with the same lease` } : {}),
          ...(namedPlans.length ? { note: `the website now names its ${label} plans (${namedPlans.slice(0, 4).join(", ")}${namedPlans.length > 4 ? " and more" : ""})` } : {}),
          ...(snapshot.pageGone ? { note: "the listing's page still answered 404 a day after it first did, so it is treated as let" } : {}),
          detail: { op: "lease_withdraw", leaseId: l.id, unitId: u.id, label, rent: l.rent, unitGone: true, ...(snapshot.pageGone ? { pageGone: true } : {}), ...(twin ? { duplicateOf: twin.id, duplicateOfName: twin.name } : {}), ...(namedPlans.length ? { supersededBy: namedPlans } : {}) },
        });
      }
    }
  }
  // Which changes came from a unit's own page, and whether that page is gone
  // (the unit is let: its leases are withdrawn, never deleted).
  const pinned = new Map((snapshot.units ?? []).filter((u) => u.pinnedUnitId).map((u) => [u.pinnedUnitId, u]));
  if (pinned.size) {
    for (const c of changes) {
      const u = pinned.get(c.unitId ?? c.detail?.unitId);
      if (!u) continue;
      c.detail = { ...c.detail, fromUnitPage: u.fromUnitPage, ...(u.unitPageGone ? { unitPageGone: true } : {}), ...(u.offMarket ? { offMarket: true } : {}), ...(u.confirmedGone ? { confirmedGone: true } : {}) };
      if (u.unitPageGone && c.kind === "lease_withdrawn") {
        c.note = u.offMarket ? "the unit's own page says it is off the market, so it is treated as let" : u.confirmedGone ? "the unit's own page still answered 404 a day after it first did, so it is treated as let" : "the unit's own page is gone, so it is treated as let";
      }
    }
  }
  // The listing's units the website showed this time (source_seen_at).
  changes.seenUnitIds = pairs.filter((p) => p.db).map((p) => p.db.id);
  return changes;
}

// ---------------------------------------------------------------- executing

async function homeTypeIdFor(label) {
  if (!label) return null;
  const { data } = await supabase.from("home_types").select("id").ilike("label", label).maybeSingle();
  return data?.id ?? null;
}

const AMENITY_COLS = ["air_conditioning", "dishwasher", "gym", "laundry", "mailroom", "microwave", "oven", "parking", "pets_allowed", "pool", "refrigerator", "rooftop", "storage", "stove", "study_room"];
const UTILITY_COLS = ["electric", "gas", "heat", "water", "internet", "trash", "cable", "sewer", "cooling"];

async function insertImages({ state, userId, unitId, urls, slug }) {
  const copied = await copyRemoteImages(urls, { kind: unitId ? "unit-photo" : "photo", slug });
  if (!copied.length) return 0;
  const { data: last } = await supabase.from("listing_images").select("sort_order").eq("listing_id", state.id).order("sort_order", { ascending: false }).limit(1);
  let sort = (last?.[0]?.sort_order ?? -1) + 1;
  const { data: rows, error } = await supabase
    .from("listing_images")
    .insert(copied.map((c) => ({ listing_id: state.id, url: c.stored, sort_order: sort++, media_type: "image", source: "import", owner_id: userId, unit_id: unitId })))
    .select("id");
  if (error) throw new Error(`photos: ${error.message}`);
  if (unitId && rows?.length) {
    await supabase.from("listing_image_units").insert(rows.map((r) => ({ image_id: r.id, unit_id: unitId, created_by: userId })));
  }
  return rows?.length ?? 0;
}

/*
 * What the lease says about itself, apartments first so a student reading
 * two cards under one floor plan sees which is which: "Apts 10E, 12E.
 * Available now. 6 Weeks Free! Sign by 10/31...". The editor caps this at
 * 300 characters.
 */
/*
 * Two wordings of one special: the same opening, or the same numbers (months
 * free, dollar amounts) with most of the same words.
 */
const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const SPECIAL_STOP = new Set(["when", "with", "your", "this", "that", "from", "receive", "apply", "some", "please", "more", "information", "contact", "office", "leasing", "lease", "free", "month", "months"]);
export function sameSpecial(a, b) {
  const na = norm(a), nb = norm(b);
  if (!na || !nb) return false;
  if (na.slice(0, 40) === nb.slice(0, 40)) return true;
  const nums = (t) => new Set((t.match(/\d[\d,]*/g) ?? []).map((x) => x.replace(/,/g, "")));
  const words = (t) => new Set(t.split(/[^a-z]+/).filter((w) => w.length >= 4 && !SPECIAL_STOP.has(w)));
  const jac = (x, y) => { const u = new Set([...x, ...y]); if (!u.size) return 0; let i = 0; for (const v of x) if (y.has(v)) i++; return i / u.size; };
  const words2nums = (t) => t.replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/g, (w) => String(NUMBER_WORDS[w]));
  const la = words2nums(String(a).toLowerCase()), lb = words2nums(String(b).toLowerCase());
  const xa = nums(la), xb = nums(lb);
  const sameNums = xa.size > 0 && xa.size === xb.size && [...xa].every((v) => xb.has(v));
  const overlap = jac(words(la), words(lb));
  if (xa.size || xb.size) return sameNums && (overlap >= 0.3 || (/free/.test(la) && /free/.test(lb)));
  return overlap >= 0.7;
}

/* A move-in date for comparing: null when it is today, past or unknown. */
export function moveInKey(date, today = new Date().toISOString().slice(0, 10)) {
  const d = date ? String(date).slice(0, 10) : null;
  return d && d > today ? d : null;
}

export function leaseBlurb(offer) {
  const parts = [apartmentsLabel(offer.apartments), offer.availableNow && !offer.availableFrom ? "Available now" : null, offer.special].filter(Boolean);
  if (!parts.length) return null;
  return parts.join(". ").replace(/\.\.(\s|$)/g, ".$1").slice(0, 300);
}

/**
 * The lead address a new apartment should take when the property itself has no
 * contact email: the one this owner already uses on the rest of the building.
 * Landlords can set the address per apartment rather than per property, and an
 * apartment added by a later sync would otherwise fall back to their account inbox.
 * Two or more different addresses is ambiguous, so it stays empty.
 */
export function buildingContactEmail(state, userId) {
  const emails = new Set();
  for (const unit of state.listing_units ?? []) {
    if (unit.deleted_at) continue;
    for (const lease of unit.unit_leases ?? []) {
      const email = lease.contact_email?.trim().toLowerCase();
      if (email && !lease.deleted_at && lease.owner_id === userId) emails.add(email);
    }
  }
  return emails.size === 1 ? [...emails][0] : null;
}

function leaseRow({ state, userId, unitId, offer, available, draft }) {
  return {
    unit_id: unitId,
    owner_id: userId,
    rent: offer.rent,
    rent_is_per_person: offer.rent == null ? null : !!offer.rentIsPerPerson,
    lease_term_months: offer.leaseTermMonths ?? [],
    available_from: offer.availableFrom ?? null,
    sublease: false,
    is_active: true,
    unavailable: !available,
    description: leaseBlurb(offer),
    furnished: state.furnished ?? null,
    contact_email: state.contact_email ?? buildingContactEmail(state, userId),
    contact_phone: state.contact_phone ?? null,
    contact_name: state.contact_name ?? null,
    ...(draft ? { published_at: null } : {}),
  };
}

/* Run one change record. Returns a short note of what was written. */
export async function executeChange(change, { state, userId, actorId = null }) {
  const d = change.detail;
  // A person's own action (Apply now): edits to existing rows go through the
  // write-as-user path, so action_log names them (PR 483 review).
  const edit = (table, id, values) => (actorId ? writeAsPerson(table, id, values, actorId) : supabase.from(table).update(values).eq("id", id));
  const slug = addressSlug(state.address);
  switch (d.op) {
    case "none":
      return "flagged";
    case "property_update": {
      const patch = { ...(d.patch ?? {}) };
      if (d.homeType) {
        const id = await homeTypeIdFor(d.homeType);
        if (id && !state.home_type_id) patch.home_type_id = id;
      }
      if (Object.keys(patch).length) {
        const { error } = await edit("listings", state.id, patch);
        if (error) throw new Error(`property: ${error.message}`);
      }
      if (d.amenities?.length) {
        const row = Object.fromEntries(AMENITY_COLS.map((c) => [c, d.amenities.includes(c)]));
        await supabase.from("listing_amenities").upsert({ listing_id: state.id, ...row }, { onConflict: "listing_id" });
      }
      if (d.utilities?.length) {
        const row = Object.fromEntries(UTILITY_COLS.map((c) => [c, d.utilities.includes(c)]));
        await supabase.from("listing_utilities").upsert({ listing_id: state.id, ...row }, { onConflict: "listing_id" });
      }
      if (d.customAmenities?.length) {
        await supabase.from("listing_custom_amenities").insert(d.customAmenities.map((label) => ({ listing_id: state.id, label })));
      }
      if (d.concessions?.length) {
        await supabase.from("listing_concessions").insert(
          d.concessions.map((description) => ({ listing_id: state.id, description, active: true, last_verified_at: new Date().toISOString(), last_verified_source: "source-sync" }))
        );
      }
      if (d.staleConcessions?.length) {
        await supabase.from("listing_concessions").update({ active: false }).in("id", d.staleConcessions);
      }
      return "property details";
    }
    case "photos_add": {
      const n = await insertImages({ state, userId, unitId: d.unitId, urls: d.urls, slug });
      // Real photos of the building retire the Street View stand-in that
      // was its cover (added when it was listed with nothing else).
      if (n > 0 && !d.unitId) {
        const removed = await dropStreetViewCover(state.id);
        if (removed) return `${n} photo${n === 1 ? "" : "s"}, Street View cover removed`;
      }
      return `${n} photo${n === 1 ? "" : "s"}`;
    }
    case "unit_insert": {
      const floorPlan = d.unit.floorPlanImageUrl ? await copyRemoteImage(d.unit.floorPlanImageUrl, { kind: "floor-plan", slug }) : null;
      const { data: unit, error } = await supabase
        .from("listing_units")
        .insert({
          listing_id: state.id,
          name: cleanUnitName(d.unit.name),
          bedrooms: d.unit.bedrooms ?? 0,
          bathrooms: d.unit.bathrooms ?? 1,
          area: d.unit.area,
          floor_plan_image_url: floorPlan,
          sort_order: await nextUnitSortOrder(state.id),
          // Created from the website, so the website has shown it.
          ...(state.seenColumn ? { source_seen_at: new Date().toISOString() } : {}),
          ...(d.draft ? { published_at: null } : {}),
        })
        .select("id")
        .single();
      if (error) throw new Error(`unit: ${error.message}`);
      const offers = (d.offers ?? []).slice(0, MAX_LEASES_PER_UNIT);
      let leaseRows = [];
      if (offers.length) {
        const { data: inserted, error: le } = await supabase
          .from("unit_leases")
          .insert(offers.map((o) => leaseRow({ state, userId, unitId: unit.id, offer: o, available: d.available !== false, draft: d.draft })))
          .select("id, rent, rent_is_per_person, lease_term_months, available_from, description");
        if (le) throw new Error(`leases: ${le.message}`);
        leaseRows = inserted ?? [];
      }
      // A new plan on a listing with no public prices: its website price is
      // kept hidden on the unpriced lease it got. It rides on the change, not
      // its detail, so a change applied later from its saved event has none:
      // the next read saves it then.
      if (change.hiddenRent && leaseRows[0]) {
        await saveHiddenRents({ listingId: state.id, rows: [{ leaseId: leaseRows[0].id, ...change.hiddenRent }], sourceUrl: state.source_url ?? null });
      }
      // What the sync wrote, so a landlord's later edit can be told apart (learn.js).
      change.written = { unit: { id: unit.id, name: cleanUnitName(d.unit.name), siteKey: change.unitKey ?? null, lookalikeOf: d.lookalikeOf ?? null }, leases: leaseRows.map((r) => ({ id: r.id, values: r, ...(d.askForPrice ? { askForPrice: true } : {}) })) };
      let photos = 0;
      if (d.photos?.length) photos = await insertImages({ state, userId, unitId: unit.id, urls: d.photos, slug });
      change.unitId = unit.id;
      change.undo = { op: "unit_remove", unitId: unit.id, leaseIds: leaseRows.map((r) => r.id), wrote: Object.fromEntries(leaseRows.map((r) => [r.id, leaseWritten(r)])) };
      return `${offers.length} lease${offers.length === 1 ? "" : "s"}${photos ? `, ${photos} photos` : ""}`;
    }
    case "unit_update": {
      const patch = {};
      for (const [k, v] of Object.entries(d.patch ?? {})) {
        if (k === "floorPlanImageUrl") {
          const stored = await copyRemoteImage(v, { kind: "floor-plan", slug });
          if (stored) patch.floor_plan_image_url = stored;
        } else patch[k] = v;
      }
      if (Object.keys(patch).length) {
        const was = state.listing_units.find((u) => u.id === d.unitId) ?? {};
        const { error } = await edit("listing_units", d.unitId, patch);
        if (error) throw new Error(`unit: ${error.message}`);
        change.undo = { op: "unit_restore", unitId: d.unitId, values: Object.fromEntries(Object.keys(patch).map((k) => [k, was[k] ?? null])), wrote: patch };
      }
      return Object.keys(patch).join(", ") || "nothing";
    }
    case "lease_insert": {
      const { data: row, error } = await supabase.from("unit_leases").insert(leaseRow({ state, userId, unitId: d.unitId, offer: d.offer, available: true, draft: !!d.draft })).select("id, rent, rent_is_per_person, lease_term_months, available_from, description").single();
      if (error) throw new Error(`lease: ${error.message}`);
      change.written = { leases: [{ id: row.id, values: row }] };
      change.undo = { op: "lease_remove", leaseId: row.id, wrote: leaseWritten(row) };
      if (change.hiddenRent) await saveHiddenRents({ listingId: state.id, rows: [{ leaseId: row.id, ...change.hiddenRent }], sourceUrl: state.source_url ?? null });
      return d.offer.rent != null ? `$${d.offer.rent}` : "unpriced";
    }
    case "lease_update": {
      const was = state.listing_units.flatMap((u) => u.unit_leases).find((l) => l.id === d.leaseId) ?? {};
      const { error } = await edit("unit_leases", d.leaseId, d.patch);
      // The database keeps a lease withdrawn for an overdue invoice off the market
      // until an admin restores it (202611010003_billing_holds.sql).
      if (error && /lease_held_for_billing/.test(error.message ?? "")) throw new Error(HELD_FOR_BILLING_MESSAGE);
      if (error) throw new Error(`lease: ${error.message}`);
      change.written = { leases: [{ id: d.leaseId, values: d.patch }] };
      // What was there before, so the change can be undone to the last different value.
      change.undo = { op: "lease_restore", leaseId: d.leaseId, values: Object.fromEntries(Object.keys(d.patch).map((k) => [k, was[k] ?? null])), wrote: d.patch };
      return Object.keys(d.patch).join(", ");
    }
    case "lease_withdraw": {
      const { error } = await edit("unit_leases", d.leaseId, { unavailable: true });
      if (error) throw new Error(`lease: ${error.message}`);
      change.undo = { op: "lease_restore", leaseId: d.leaseId, values: { unavailable: false }, wrote: { unavailable: true } };
      return "withdrawn";
    }
    default:
      throw new Error(`unknown op ${d.op}`);
  }
}

// ---------------------------------------------------------------- events

/*
 * A value as text with object keys sorted, for matching a change against a
 * saved event: jsonb hands keys back in its own order ({rent, availableFrom,
 * leaseTermMonths} for what was written as {rent, leaseTermMonths,
 * availableFrom}), so a plain JSON.stringify never matched a change with
 * several fields and the same change was saved again every run.
 */
// stableJson (match.js): JSON with its keys in order.

// The fields of a lease the sync created, as it wrote them: an Undo checks them first.
const LEASE_WRITTEN = ["rent", "rent_is_per_person", "lease_term_months", "available_from", "description"];
const leaseWritten = (row) => Object.fromEntries(LEASE_WRITTEN.filter((k) => k in (row ?? {})).map((k) => [k, row[k] ?? null]));

/*
 * Changes held for the team by an earlier skipped run that this run no
 * longer holds: the website moved on, or this run applied them itself. They
 * are cleared, so the team never applies a price the website has dropped.
 * One the run still holds stays as the same open event (recordEvents).
 *
 * Only for what this read actually saw (Wyatt, 2026-12-08): a read that
 * missed a unit says nothing about that unit's held change. Union at the
 * Grove's ten real $125 drops were cleared twice by reads that never saw
 * those units (a read finding 0 units on 11/27, a weekday code read on
 * 12/7 that sees 34 of 60). A held change for a unit the read missed waits
 * for a read that sees it, or expires (expireHeldChanges).
 */
async function settleHeldForTeam({ listingId, current, seen }) {
  const { data: open } = await supabase.from("listing_source_events").select("id, kind, unit_key, field, new_value, detail")
    .eq("listing_id", listingId).eq("status", "open").contains("detail", { churnHeld: true }).limit(500);
  if (!open?.length) return;
  const now = new Date().toISOString();
  for (const e of heldToSettle(open, { current, ...seen })) {
    await supabase.from("listing_source_events")
      .update({ status: "rejected", verdict: "rejected", verdict_at: now, detail: { ...e.detail, clearedBy: "superseded" } })
      .eq("id", e.id).eq("status", "open");
  }
}

/*
 * A held change nobody decided within HELD_DAYS expires (Wyatt, 2026-11-28:
 * six changes sat waiting from Nov 24 to 28). Expired is rejected with no
 * person's verdict and a note, so nothing on the listing moves and the next
 * read proposes it again if the website still says it. Not marked as the
 * sync's own denial (autoDenied), or it would come back in Sync decisions
 * with an Apply now button for a week-old price (PR 508 review).
 */
export const HELD_DAYS = 7;
export async function expireHeldChanges({ now = Date.now() } = {}) {
  const before = new Date(now - HELD_DAYS * 86400000).toISOString();
  const { data: old } = await supabase.from("listing_source_events").select("id, detail")
    .eq("status", "open").eq("applied", false).contains("detail", { churnHeld: true }).lt("created_at", before).limit(500);
  const at = new Date(now).toISOString();
  for (const e of old ?? []) {
    await supabase.from("listing_source_events")
      .update({ status: "rejected", verdict: "rejected", verdict_at: at, detail: { ...e.detail, clearedBy: "expired", expiredNote: `nobody decided it within ${HELD_DAYS} days` } })
      .eq("id", e.id).eq("status", "open");
  }
  return (old ?? []).length;
}

async function recordEvents({ monitorId, listingId, changes, applied, status }) {
  if (!monitorId || !changes.length) return [];
  let fresh = changes;
  if (status === "open") {
    // The same held change, run after run, is one open event, not a pile.
    // A change a person rejected stays rejected while the website still says
    // the same thing (a month, then it is asked again); a new value on the
    // website is a new change. Rejections from a bulk clear-out do not count.
    const since = new Date(Date.now() - REJECTED_QUIET_DAYS * 86400000).toISOString();
    const [{ data: open }, { data: rejected }] = await Promise.all([
      supabase.from("listing_source_events").select("kind, unit_key, field, new_value, detail").eq("listing_id", listingId).eq("status", "open"),
      supabase.from("listing_source_events").select("kind, unit_key, field, new_value, detail").eq("listing_id", listingId).eq("status", "rejected").gte("verdict_at", since).limit(2000),
    ]);
    // The lease is part of the key: two leases of one floor plan given the
    // same update are two changes, not one (the second used to be dropped).
    const keyOf = (e) => `${e.kind}|${e.unit_key ?? ""}|${e.detail?.leaseId ?? ""}|${e.field ?? ""}|${stableJson(e.new_value ?? null)}`;
    // Nor do the sync's own denials: a landlord reviewing a change is asked even if the sync said no.
    const seen = new Set([...(open ?? []), ...(rejected ?? []).filter((e) => !e.detail?.clearedBy && !e.detail?.autoDenied)].map(keyOf));
    fresh = changes.filter((c) => {
      const key = `${c.kind}|${c.unitKey ?? ""}|${c.leaseId ?? c.detail?.leaseId ?? ""}|${c.field ?? ""}|${stableJson(c.new ?? null)}`;
      if (seen.has(key)) return false;
      // ...and the same change twice in one read is one event too.
      seen.add(key);
      return true;
    });
    if (!fresh.length) return [];
  } else if (status === "rejected") {
    /*
     * A change the sync denied on its own (syncPolicy.js) is recorded once:
     * the website saying the same thing tomorrow is the same denial, not a
     * new one for the digest. The decision itself is made fresh every run,
     * so a lease that waited on the listing gate applies once the gate opens.
     */
    const since = new Date(Date.now() - REJECTED_QUIET_DAYS * 86400000).toISOString();
    const { data: before } = await supabase.from("listing_source_events").select("kind, unit_key, field, new_value, detail")
      .eq("listing_id", listingId).eq("status", "rejected").is("verdict_by", null).gte("created_at", since).limit(2000);
    const keyOf = (kind, unitKey, leaseId, field, value, reason) => `${kind}|${unitKey ?? ""}|${leaseId ?? ""}|${field ?? ""}|${stableJson(value ?? null)}|${reason ?? ""}`;
    // The kind of reason, not its figures: a score's reason moves with every read.
    const reasonKind = (r) => String(r ?? "").replace(/\d+(?:\.\d+)?/g, "#");
    const seen = new Set((before ?? []).filter((e) => e.detail?.autoDenied).map((e) => keyOf(e.kind, e.unit_key, e.detail?.leaseId, e.field, e.new_value, reasonKind(e.detail.autoDenied))));
    fresh = changes.filter((c) => {
      const key = keyOf(c.kind, c.unitKey, c.leaseId ?? c.detail?.leaseId, c.field, c.new, reasonKind(c.denyReason));
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (!fresh.length) return [];
  }
  const rows = fresh.map((c) => ({
    monitor_id: monitorId,
    listing_id: listingId,
    kind: c.kind,
    unit_key: c.unitKey ?? null,
    field: c.field ?? null,
    old_value: c.old ?? null,
    new_value: c.new ?? null,
    confidence: c.auto ? "high" : "low",
    status,
    applied,
    // Denied by the sync itself: a verdict with nobody behind it.
    ...(status === "rejected" ? { verdict: "rejected", verdict_at: new Date().toISOString() } : {}),
    detail: {
      ...c.detail,
      note: c.note ?? null,
      judge: c.judgeResult ?? null,
      ...(c.ledger ? { ledger: c.ledger } : {}),
      ...(applied && c.undo ? { undo: c.undo } : {}),
      ...(c.rulesVerdict ? { rules: { apply: !!c.rulesVerdict.apply, reason: c.rulesVerdict.reason ?? null } } : {}),
      unitId: c.unitId ?? c.detail.unitId ?? null,
      leaseId: c.leaseId ?? c.detail.leaseId ?? null,
      // The key its score was saved under, so the decisions list finds it (decisions.js).
      changeKey: changeKey(c),
      ...(status === "rejected" ? { autoDenied: c.denyReason ?? "denied" } : {}),
    },
  }));
  const { data, error } = await supabase.from("listing_source_events").insert(rows).select("id");
  if (!error) return data ?? [];
  // One row the table refuses must not lose the rest: save them one by one.
  console.error(`[source-import] events: ${error.message}; saving ${rows.length} one at a time`);
  const saved = [];
  for (const row of rows) {
    const one = await supabase.from("listing_source_events").insert(row).select("id");
    if (one.error) console.error(`[source-import] event ${row.kind} ${row.unit_key ?? ""} not saved: ${one.error.message}`);
    else saved.push(...(one.data ?? []));
  }
  return saved;
}

/*
 * What a landlord has set by hand since launch: lease and unit ids, and
 * property fields as "property:<field>", from the knowledge store's core
 * provenance rows (lib/agents/store.js).
 */
async function landlordSetScopes(listingId) {
  const { data } = await supabase.from("listing_facts").select("field_key, scope_level, scope_id")
    .eq("listing_id", listingId).eq("section", "core").eq("landlord_set", true).eq("is_current", true).limit(2000);
  const out = new Set();
  for (const f of data ?? []) {
    if ((f.scope_level === "lease" || f.scope_level === "unit") && f.scope_id) out.add(f.scope_id);
    else if (f.scope_level === "property" && f.field_key.startsWith("core.property.")) out.add(`property:${f.field_key.slice("core.property.".length)}`);
  }
  return out;
}

/*
 * Lease ids a previous sync withdrew, so a relist of one is routine. Not
 * the ones a landlord took down in a chat message (lib/agents/
 * chatListingUpdates.js): a website still showing them must not put back
 * what the landlord said is taken.
 */
async function withdrawnBySyncFor(listingId) {
  const { data } = await supabase.from("listing_source_events").select("detail").eq("listing_id", listingId).eq("kind", "lease_withdrawn").eq("applied", true);
  return new Set((data ?? []).filter((e) => e.detail?.source !== "chat").map((e) => e.detail?.leaseId).filter(Boolean));
}

// ---------------------------------------------------------------- entry

/*
 * A website can show more than one building (Wyatt, 2026-11-05): Mac
 * Properties' Coronado Place page also lists Lindell Tower East's floor plans,
 * which are their own listing on Proximity, and the 11/4 sync added all of
 * them to Coronado Place. And a sync used to put back any unit a person had
 * deleted, since it only compares the website with the units still there.
 *
 * So a new unit from the website is held for a person, never added, when
 *   - a unit with the same name is on another listing this landlord owns that
 *     is read from the same website (Wyatt, 2026-11-06: Coronado Place and
 *     Lindell Tower East are both on macapartments.com; buildings on their own
 *     websites often share names like "Studio" or "Apt 201" for real, and were
 *     held for nothing: 80 of 82 shared names in prod), or
 *   - a unit with the same name was removed from this listing.
 * Held, not dropped: it shows once in the review queue with the reason, and
 * applying it there still adds it on purpose.
 */
export async function holdUnitsBelongingElsewhere({ state, changes, ownerIds }) {
  const fresh = changes.filter((c) => c.kind === "unit_new" && c.auto !== false);
  if (!fresh.length) return;
  const removed = new Set((state.removedUnitNames ?? []).map(unitKeyOf));
  const elsewhere = new Map();
  if (ownerIds.length) {
    const { data: links } = await supabase.from("listing_landlords").select("listing_id").in("user_id", ownerIds).limit(2000);
    const others = [...new Set((links ?? []).map((l) => l.listing_id))].filter((id) => id !== state.id);
    for (let i = 0; i < others.length; i += 100) {
      const { data: units } = await supabase
        .from("listing_units")
        .select("name, listings!listing_id(title, address, deleted_at, source_url)")
        .in("listing_id", others.slice(i, i + 100))
        .is("deleted_at", null)
        .not("name", "is", null)
        .limit(5000);
      for (const u of units ?? []) {
        if (u.listings?.deleted_at) continue;
        // Another building on its own website: a shared name is just a shared name.
        if (!state.source_url || !u.listings?.source_url || !sameSite(state.source_url, u.listings.source_url)) continue;
        const key = unitKeyOf(u.name);
        if (key && !elsewhere.has(key)) elsewhere.set(key, u.listings?.title || u.listings?.address || "another listing");
      }
    }
  }
  for (const c of fresh) {
    const key = unitKeyOf(c.new?.name ?? c.detail?.unit?.name);
    if (!key) continue;
    const where = elsewhere.get(key);
    if (where || removed.has(key)) {
      c.auto = false;
      c.judge = false;
      c.elsewhere = true;
      c.note = where ? `already on ${where}; held instead of added` : "removed from this listing before; held instead of added back";
    }
  }
}

const unitKeyOf = (name) => norm(cleanUnitName(name ?? ""));

/*
 * Apply a snapshot. Returns { applied, held, holdReason, summary }.
 *
 *   mode       "import" onto a draft, "sync" onto a listing with data
 *   autoApply  false records every change as open and writes nothing: the
 *              "proposed changes" a landlord reviews on an existing listing
 */
export async function applySnapshot({ snapshot, listingId, userId = null, mode = "sync", monitorId = null, autoApply = true, listingLabel = null, takeover = null, churnGuard = true, images = true, dryRun = false, jevDeadline = null }) {
  const state = await loadListingState(listingId);
  if (!state) throw new Error("listing not found");
  const ownerIds = ownerIdsOf(state);
  const actor = userId ?? primaryOwner(state);
  if (actor && !ownerIds.includes(actor)) ownerIds.push(actor);
  const withdrawnBySync = mode === "sync" ? await withdrawnBySyncFor(listingId) : new Set();

  /*
   * What the sync has learned from the landlord's edits (learnRules.js):
   * units they renamed, and rents they state per person. Read from the
   * listing as it is now, then laid over a copy of the snapshot.
   */
  const learnings = await loadLearnings(listingId);
  const learned = [];
  for (const u of state.listing_units) {
    const key = renamedUnitKey(u, learnings.synced.get(`unit:${u.id}`));
    if (key && learnings.aliases.get(key) !== u.id) {
      learnings.aliases.set(key, u.id);
      learned.push({ kind: "unit_alias", source_key: key, unit_id: u.id, value: { siteName: learnings.synced.get(`unit:${u.id}`)?.name ?? null, unitName: u.name }, learned_from: "landlord_rename" });
    }
    if (learnings.rentBasis) continue;
    for (const l of u.unit_leases) {
      const basis = rentBasisFrom(l, learnings.synced.get(`lease:${l.id}`), u.bedrooms);
      if (!basis) continue;
      learnings.rentBasis = basis;
      learned.push({ kind: "rent_basis", source_key: "*", value: { basis, unitId: u.id, leaseId: l.id }, learned_from: "landlord_edit" });
      break;
    }
  }
  if (mode === "sync" && (learnings.aliases.size || learnings.rentBasis)) {
    snapshot = structuredClone(snapshot);
    applyAliases(snapshot.units, learnings.aliases, new Set(state.listing_units.map((u) => u.id)));
    convertRentBasis(snapshot.units, learnings.rentBasis);
  }

  // Units a still-unpublished "may be renamed" draft stands in for.
  const shadowedBy = new Map();
  for (const u of state.listing_units) {
    const of = learnings.synced.get(`unit:${u.id}`)?.lookalikeOf;
    if (of && !u.published_at) shadowedBy.set(of, u.name ?? "unit");
  }
  /*
   * Leases the sync itself created blank on a "call for price" read and
   * nobody has priced since: not the landlord's choice. Told by the marker
   * that read left (learnRules.js isSyncBlank), never by a blank rent in
   * what the sync last wrote: any later sync write to a landlord's blank
   * lease (a relist, new dates) records its blank rent too (PR 478 review).
   */
  const syncBlanks = new Set();
  for (const u of state.listing_units) {
    for (const l of u.unit_leases) {
      if (isSyncBlank(l, learnings.synced.get(`lease:${l.id}`))) syncBlanks.add(l.id);
    }
  }
  const hidden = [];
  const changes = planChanges({ state, snapshot, mode, ownerIds, withdrawnBySync, takeover, shadowedBy, images, hidden, syncBlanks });
  const label = listingLabel ?? state.title ?? state.address;
  // The website's own name for a unit the landlord calls something else,
  // learned only from a run that was not skipped (learnableSiteName).
  const siteNames = changes
    .filter((c) => learnableSiteName(c) && learnings.aliases.get(c.unitKey) !== c.unitId)
    .map((c) => ({ kind: "unit_alias", source_key: c.unitKey, unit_id: c.unitId, value: { siteName: c.new.name, unitName: c.old?.name ?? null }, learned_from: "site_name" }));
  // Units matched by name this run, pinned for every run after.
  const pinned = mode === "sync" ? nameMatchAliases(snapshot.units, state.listing_units, learnings.aliases) : [];
  const remember = async (applied, { skipped = false } = {}) => {
    if (learnings.ok) await saveLearnings(listingId, [...learned, ...(skipped ? [] : [...siteNames, ...pinned]), ...writtenRows(applied, { learnings, state })]);
  };
  if (mode === "sync") await holdUnitsBelongingElsewhere({ state, changes, ownerIds });

  /*
   * The recurring sync decides every change itself, with no queue (Wyatt,
   * 2026-11-11; lib/sourceImport/syncPolicy.js). A takeover, and a sync that
   * only proposes (a landlord adding a website), keep the review flow.
   */
  const policyRun = mode === "sync" && autoApply && !takeover;

  // Holds: a snapshot the reader was unsure of, or too much churn at once.
  let holdReason = null;
  // A claim is the first real read of the building: its changes are already
  // checked one by one on the tab, so a cautious read does not hold them all.
  // The policy judges each change on its own, so it never holds a whole run
  // for a cautious read either.
  if (mode === "sync" && snapshot.confidence === "low" && !takeover && !policyRun) holdReason = "low_confidence";

  /*
   * Landlord-set values are never overwritten by a sync (PRD v3, "When
   * sources disagree"): a lease, unit or property field a landlord set after
   * launch has a core provenance row with landlord_set, and any change to it
   * is held for the landlord (denied, under the policy) instead of applied.
   */
  if (mode === "sync") {
    const protectedIds = await landlordSetScopes(listingId);
    if (protectedIds.size) {
      for (const c of changes) {
        const leaseId = c.leaseId ?? c.detail?.leaseId ?? null;
        const unitId = c.unitId ?? c.detail?.unitId ?? null;
        const propertyHit = c.kind === "property_updated" && Object.keys(c.detail?.patch ?? {}).some((f) => protectedIds.has(`property:${f}`));
        if ((leaseId && protectedIds.has(leaseId)) || (unitId && protectedIds.has(unitId) && c.kind !== "lease_new") || propertyHit) {
          c.auto = false;
          c.judge = false;
          c.protected = true;
          c.note = "set by the landlord; held for their approval";
        }
      }
    }
    /*
     * A lease field the landlord changed after the sync wrote it stays
     * theirs while the website still says what the sync wrote; a website
     * value that has moved since is a real change (learnRules.js).
     */
    const leasesById = new Map(state.listing_units.flatMap((u) => u.unit_leases).map((l) => [l.id, l]));
    for (const c of changes) {
      if (c.protected || !["lease_updated", "rent_change", "unit_relisted"].includes(c.kind)) continue;
      const leaseId = c.leaseId ?? c.detail?.leaseId;
      const synced = learnings.synced.get(`lease:${leaseId}`);
      if (!synced || !c.detail?.patch) continue;
      const { patch, dropped } = trimForLandlord(c.detail.patch, leasesById.get(leaseId), synced);
      if (!dropped.length) continue;
      const meaningful = Object.keys(patch).filter((f) => !["is_active"].includes(f));
      if (!meaningful.length) {
        c.auto = false;
        c.judge = false;
        c.protected = true;
        c.note = `the landlord changed ${dropped.join(", ")} since the sync last wrote it`;
        continue;
      }
      c.detail = { ...c.detail, patch, landlordKept: dropped };
      c.note = `kept the landlord's ${dropped.join(", ")}`;
      // What is kept is not part of the change: the churn guard and the
      // review card judge only what will be written.
      const keptKeys = new Set(dropped.map((f) => DIFF_KEY[f]).filter(Boolean));
      if (keptKeys.size && c.old && typeof c.old === "object" && c.new && typeof c.new === "object") {
        c.old = Object.fromEntries(Object.entries(c.old).filter(([k]) => !keptKeys.has(k)));
        c.new = Object.fromEntries(Object.entries(c.new).filter(([k]) => !keptKeys.has(k)));
        c.field = Object.keys(c.new).join(",");
      }
      if (c.kind === "rent_change" && !("rent" in patch)) c.kind = "lease_updated";
    }
  }

  // A lease going live passes the listing gate, as the landlord's own publish
  // would; the importer and sync used to skip it.
  // Every such change is checked, for its own unit, before the model's second
  // opinion can promote it (a relist it promoted used to skip the gate).
  if (mode === "sync" && changes.some(putsLeaseLive)) {
    const gateOf = cachedGate(primaryOwner(state), listingId);
    for (const c of changes.filter(putsLeaseLive)) {
      const gate = await gateOf(c.unitId ?? c.detail?.unitId ?? null, newUnitNameOf(c));
      if (gate.allowed) continue;
      if (c.kind === "unit_new") {
        // The unit is still worth having: added as a draft the landlord
        // publishes once the gate lets them (Wyatt, 2026-11-11: a unit the
        // agreement does not cover yet is a draft with an addendum note).
        c.detail = { ...c.detail, draft: true, publish: false, ...(gate.addendum ? { needsAddendum: gate.addendum.what } : {}) };
        c.gated = true;
        c.note = gate.addendum ? addendumNote(gate) : `goes in as a draft until the landlord can publish: ${gate.message}`;
        continue;
      }
      c.auto = false;
      c.judge = false;
      c.gated = true;
      c.note = `waiting for the landlord to publish: ${gate.message}`;
    }
  }

  // The policy's verdict on every change, before the churn guard counts them.
  // A claim is judged by the same rules (Wyatt, 2026-11-26, PR 483 review).
  const undone = mode === "sync" ? await undoneKeysFor(listingId) : new Map();
  if (policyRun || takeover) {
    for (const c of changes) {
      const v = decideSyncChange(c, { snapshot });
      c.verdict = v;
      if (v.reason && v.apply) c.note = v.reason;
      // Undone by a person: not made again while the website still says the same.
      const u = undone.get(undoKey(c.kind, c.unitKey, c.leaseId ?? c.detail?.leaseId, c.field, c.new))?.at;
      if (u) {
        c.undoneAt = u;
        c.verdict = { apply: false, reason: `undone on ${u.slice(0, 10)}, and the website still says the same` };
      }
    }
  }

  /*
   * The churn guard. More than a fifth of the listing's leases changing at
   * once is more likely a misread than a building re-let overnight, so the
   * run is skipped and the team is told (the policy run applies nothing from
   * it; the review flow holds it).
   *
   * A leasing portal read in full (RealPage) is the landlord's own price
   * list, and its pricing engine moves every rent between one week and the
   * next. That is not the building-wide surprise the churn hold exists for,
   * and holding it would leave last week's prices up (Wyatt, 2026-11-10).
   */
  const portalPriced = !!snapshot.portal?.walked && snapshot.confidence === "high";
  // A sync someone asked for by hand (Sync now) is theirs to apply in full.
  let churn = null;
  if (mode === "sync" && !holdReason && churnGuard) {
    const existing = state.listing_units.flatMap((u) => u.unit_leases.filter((l) => isMine(l, ownerIds))).length;
    // Read by code alone (a recipe or the building's feed): a same-step
    // repricing across the building is let through (syncPolicy.uniformRepricing).
    const codeRead = !!snapshot.trace?.codeOnly;
    const unitBeds = new Map(state.listing_units.map((u) => [u.id, u.bedrooms]));
    churn = churnCheck({ changes, existingLeases: existing, existingUnits: state.listing_units.length, policyRun: policyRun || !!takeover, portalPriced, codeRead, unitBeds });
    if (churn) holdReason = "churn_hold";
  }

  // Shadow scores (stage 1): the ledger's verdict on each change, saved next
  // to today's. Writes only listing_sync_scores; never changes the run.
  if (policyRun) {
    const scored = await saveShadowScores({ listingId, monitorId, changes, snapshot, state, learnings, syncBlanks, holdReason, save: !dryRun, jevDeadline });
    /*
     * A dry run (the admin compare tool) stops here: every planned change
     * with the rules' verdict and the ledger's, and nothing written.
     */
    if (dryRun) return { dryRun: true, changes, scored, holdReason, churn };
    /*
     * The ledger decides (stage 3, SYNC_LEDGER_DECIDES): each change applies
     * or not by its score, in place of the rules above and the churn guard.
     * Nothing is held for a person; a change that misses is scored again on
     * the next read. A run the scores could not be made for keeps the rules.
     */
    const runPlatforms = scored.map((r) => r.platform);
    if (ledgerDecides(listingId, runPlatforms) && scored.length) {
      const byIndex = new Map(scored.map((r) => [r._i, r]));
      changes.forEach((c, i) => {
        const r = byIndex.get(i);
        if (!r) return;
        c.rulesVerdict = c.verdict;
        c.verdict = { apply: r.ledger_apply, reason: r.ledger_apply ? c.verdict?.reason ?? null : r.ledger_reason ?? "the score did not reach what this change needs" };
        c.ledger = { score: r.score, need: r.need, bar: r.bar, current: r.current_score, trust: r.trust, readQuality: r.read_quality, rightThing: r.right_thing, freshness: r.freshness, readsInRow: r.reads_in_row, borderline: r.borderline, source: r.source, platform: r.platform, hidden: r.ledger_hidden };
        if (c.protected && r.ledger_apply) c.protected = false;
        if (c.undoneAt) c.verdict = { apply: false, reason: `undone on ${c.undoneAt.slice(0, 10)}, and the website still says the same` };
        if (c.kind === "unit_new" && c.detail?.recipeAdded && !c.detail?.fromUnitPage) c.verdict = { apply: false, reason: DENY.recipeAdded };
      });
      /*
       * The churn guard stops a batch of changes that looks like a misread
       * (Lofts at Forest Park, 12/7: 67 out-of-date portal rents the ledger
       * scored 0.90). It is dropped only for reader types the team has
       * approved (SYNC_LEDGER_PLATFORMS), or when most of the batch is the
       * same as the last read planned, so a real repricing waits one read
       * rather than forever (Wyatt, 2026-12-10).
       */
      if (holdReason === "churn_hold" && ledgerReleasesBatch(scored)) {
        holdReason = null;
        churn = null;
      }
      // The rare checker: a change stuck just under what it needs, read after read.
      const checked = await checkStuck({ listingId, listingLabel: label, rows: scored, changes });
      for (const [i, v] of checked) {
        const c = changes[i];
        // Another building's unit, one a person removed, one that may be renamed or a note: never the checker's to apply.
        if (!c || c.undoneAt || (c.gated && c.kind !== "unit_new") || c.elsewhere || c.lookalike || c.unnamedPlan) continue;
        c.verdict = { apply: v.verdict === "apply", reason: v.reason };
        if (v.verdict === "apply") c.note = v.reason;
        c.ledger = { ...c.ledger, checker: v.verdict };
      }
    }
  }

  /*
   * Hidden prices change nothing a student or landlord sees, so they do not
   * wait on auto-apply or a high-confidence read (the reader rates most of
   * LOCAL on Delmar's correct reads low). A run held because too much
   * changed at once, the usual sign of a wrong website or a misread, saves
   * none (Wyatt, 2026-11-23); the next good read fills them in. Any other
   * read replaces that website's hidden prices, so one it no longer shows
   * is deleted, and a held read leaves the old ones to age out rather than
   * be kept fresh by unchanged pages after it (PR 478 review).
   */
  if (mode === "sync") {
    const hiddenUrl = snapshot.sourceUrl ?? state.source_url ?? null;
    if (holdReason === "churn_hold") await unconfirmHiddenRents(listingId, [hiddenUrl, state.source_url]);
    else {
      const saved = await replaceHiddenRents({ listingId, rows: hidden, sourceUrl: hiddenUrl, complete: !!snapshot.unitListComplete });
      if (saved) console.log(`[source-sync] ${listingLabel ?? state.title ?? listingId}: ${saved} hidden price${saved === 1 ? "" : "s"} saved`);
    }
  }

  /*
   * An Undo holds until the website says something different (Wyatt,
   * 2026-11-25): a read that saw the unit, or saw the whole list, and did not
   * plan the undone change again ends it, so the same change later (a lease
   * really let months on) is decided afresh.
   */
  if (mode === "sync" && !holdReason && undone.size) {
    const planned = new Set(changes.map((c) => undoKey(c.kind, c.unitKey, c.leaseId ?? c.detail?.leaseId, c.field, c.new)));
    const seen = new Set(changes.seenUnitIds ?? []);
    const unitOfLease = new Map(state.listing_units.flatMap((u) => u.unit_leases.map((l) => [l.id, u.id])));
    for (const [k, u] of undone) {
      if (planned.has(k)) continue;
      const unitId = u.unitId ?? (u.leaseId ? unitOfLease.get(u.leaseId) : null);
      if (!snapshot.unitListComplete && !(unitId && seen.has(unitId))) continue;
      await expireUndo(u.id);
    }
  }

  // The units the website showed this time, stamped unless the read is held.
  const stampSeen = async () => {
    const ids = changes.seenUnitIds ?? [];
    if (!state.seenColumn || holdReason || !ids.length) return;
    const { error } = await supabase.from("listing_units").update({ source_seen_at: new Date().toISOString() }).in("id", ids).eq("listing_id", listingId);
    if (error) console.error(`[source-import] source_seen_at for ${listingId}: ${error.message}`);
  };

  if (policyRun) {
    const applied = [];
    const denied = [];
    const held = [];
    for (const c of changes) {
      /*
       * A run skipped for churn holds what the policy would have applied for
       * a person to apply or reject, rather than dropping it (Wyatt,
       * 2026-11-15: The Koken's real price cuts sat unapplied for two nights
       * with no way to approve them). The team sees it in admin (Agents,
       * "Website changes waiting for the team") and the landlord on the
       * listing's Agent tab and import tab; either can decide it (Wyatt,
       * 2026-11-15). What the policy itself denies stays denied. A skipped
       * run still takes what a unit's own page said: the landlord pointed at
       * that page for that unit (Wyatt, 2026-11-06).
       */
      if (holdReason === "churn_hold" && !c.detail?.fromUnitPage && c.verdict?.apply) {
        c.auto = false;
        c.note = `Held: ${DENY.churn}`;
        c.detail = { ...c.detail, churnHeld: true };
        held.push(c);
        continue;
      }
      const verdict = c.verdict;
      if (!verdict.apply) {
        c.auto = false;
        c.denyReason = verdict.reason;
        denied.push(c);
        continue;
      }
      try {
        c.note = (await executeChange(c, { state, userId: actor })) + (c.note ? `; ${c.note}` : "");
        c.auto = true;
        applied.push(c);
      } catch (err) {
        c.auto = false;
        c.denyReason = `failed: ${err.message}`;
        denied.push(c);
      }
    }
    await recordEvents({ monitorId, listingId, changes: applied, applied: true, status: "applied" });
    const deniedNew = await recordEvents({ monitorId, listingId, changes: denied, applied: false, status: "rejected" });
    if (monitorId) await settleHeldForTeam({ listingId, current: held, seen: seenBy(snapshot, changes) });
    await recordEvents({ monitorId, listingId, changes: held, applied: false, status: "open" });
    if (holdReason && monitorId) {
      await recordEvents({ monitorId, listingId, changes: [{ kind: holdReason, field: "run", old: null, new: { changes: changes.length }, auto: false, denyReason: DENY.churn, detail: { op: "none", label } }], applied: false, status: "rejected" });
    }
    if (applied.length) {
      await supabase.from("listings").update({ last_verified_at: new Date().toISOString(), last_verified_source: "source-sync" }).eq("id", listingId);
    }
    await remember(applied, { skipped: !!holdReason });
    await stampSeen();
    return { applied, held, denied, deniedNew: deniedNew.length, holdReason, churn, summary: summarize(snapshot), takeover: false };
  }

  // The model's second opinion on the changes the rules would not apply.
  // Never on specs (beds, baths, size, name): those are the landlord's call,
  // then admin's (PRD v3).
  if (autoApply && !holdReason && mode === "sync") {
    for (const c of changes.filter((x) => !x.auto && x.judge && x.kind !== "spec_mismatch")) {
      const verdict = await judgeChange({ listingLabel: label, unitLabel: c.detail.label, field: c.field, oldValue: c.old, newValue: c.new, context: `kind ${c.kind}` });
      c.judgeResult = verdict;
      if (verdict.verdict === "apply") c.auto = true;
    }
  }

  const applied = [];
  const held = [];
  /*
   * A landlord claiming a building follows the same rules as the daily sync
   * (Wyatt, 2026-11-26, PR 483 review): each change applies when the sync
   * policy would apply it, a run with too much changing at once is held, and
   * the rest wait on the landlord's tab as proposed changes. The one claim
   * extra is the property itself: the stub's description and contact are
   * replaced by the landlord's own (planChanges, takeover). Each applied
   * change can be undone from their Agent tab.
   */
  if (takeover && (!autoApply || holdReason)) {
    for (const c of changes) {
      const claimProperty = c.kind === "property_updated" && !c.protected;
      const allowed = claimProperty || (c.verdict?.apply && c.detail?.op !== "none");
      const churnHeld = holdReason === "churn_hold" && !c.detail?.fromUnitPage;
      if (!allowed || churnHeld) {
        c.auto = false;
        if (!allowed && c.verdict?.reason) c.note = c.verdict.reason;
        else if (churnHeld) c.note = `Held: ${DENY.churn}`;
        held.push(c);
        continue;
      }
      try {
        c.note = await executeChange(c, { state, userId: actor });
        applied.push(c);
      } catch (err) {
        c.note = `failed: ${err.message}`;
        held.push(c);
      }
    }
  } else if (!autoApply) {
    held.push(...changes);
  } else {
    for (const c of changes) {
      // A held run still applies what a unit's own page said: the landlord
      // pointed at that page for that unit (Wyatt, 2026-11-06).
      if (!c.auto || (holdReason && !c.detail?.fromUnitPage)) {
        held.push(c);
        continue;
      }
      try {
        c.note = await executeChange(c, { state, userId: actor });
        applied.push(c);
      } catch (err) {
        c.note = `failed: ${err.message}`;
        c.auto = false;
        held.push(c);
      }
    }
  }

  await recordEvents({ monitorId, listingId, changes: applied, applied: true, status: "applied" });
  await recordEvents({ monitorId, listingId, changes: held, applied: false, status: "open" });
  await remember(applied, { skipped: !!holdReason });
  await stampSeen();
  if (holdReason && monitorId) {
    await recordEvents({ monitorId, listingId, changes: [{ kind: holdReason, field: "run", old: null, new: { changes: changes.length }, auto: false, detail: { op: "none", label } }], applied: false, status: "open" });
  }
  if (applied.length && mode === "sync") {
    await supabase.from("listings").update({ last_verified_at: new Date().toISOString(), last_verified_source: "source-sync" }).eq("id", listingId);
  }
  // A new import, or a building just claimed, gets its tabs in layout order.
  if ((mode === "import" || takeover) && applied.some((c) => c.kind === "unit_new")) await sortUnitsByLayout(listingId);
  return { applied, held, holdReason, summary: summarize(snapshot), takeover: !!takeover };
}

/*
 * Why a saved lease change no longer fits the lease, or null when it still
 * does: the lease is gone, already in the state the change would put it in,
 * or a field the change was read against has been edited since.
 */
const LEASE_CHANGE_FIELDS = {
  rent: ["the rent", (o, l) => (o.rent == null ? l.rent == null : Number(o.rent) === Number(l.rent))],
  rentIsPerPerson: ["per person or whole unit", (o, l) => !!o.rentIsPerPerson === !!l.rent_is_per_person],
  leaseTermMonths: ["the lease lengths", (o, l) => sameTerms(o.leaseTermMonths, l.lease_term_months)],
  availableFrom: ["the move-in date", (o, l) => moveInKey(o.availableFrom) === moveInKey(l.available_from)],
  apartments: ["the apartments", (o, l) => (o.apartments ?? null) === (l.description ?? null)],
};
export function changedSinceRead(e, lease) {
  if (!e.detail?.leaseId || !["lease_update", "lease_withdraw"].includes(e.detail?.op)) return null;
  if (!lease) return "This lease is no longer on the listing.";
  if (e.kind === "lease_withdrawn") return lease.unavailable ? "This lease is already marked unavailable." : null;
  if (e.kind === "unit_relisted") return lease.unavailable ? null : "This lease is already available again.";
  if (lease.unavailable) return "This lease was taken down since the website was read.";
  const o = e.old_value;
  if (!o || typeof o !== "object") return null;
  const moved = Object.entries(LEASE_CHANGE_FIELDS)
    .filter(([k, pair]) => k in o && !pair[1](o, lease))
    .map(([, pair]) => pair[0]);
  return moved.length ? `Changed on Proximity since the website was read: ${moved.join(", ")}.` : null;
}

/*
 * Replay held changes a person accepted: the "apply these changes" button on
 * an existing listing's import tab, or a reviewed sync hold. Events already
 * applied are skipped; each success is marked applied with the verdict.
 */
export async function applyEvents({ listingId, eventIds, userId, verdictBy = null, allowUnapplied = false, actorId = null }) {
  const state = await loadListingState(listingId);
  if (!state) throw new Error("listing not found");
  const { data: events } = await supabase.from("listing_source_events").select("id, kind, unit_key, field, old_value, new_value, detail, applied, status, verdict_by").in("id", eventIds).eq("listing_id", listingId);
  // New floor plans join in layout order, unless the landlord arranged the
  // tabs by hand, in which case they go at the end as before.
  const addsUnits = (events ?? []).some((e) => e.kind === "unit_new" && !e.applied);
  const wasSorted = addsUnits ? await inLayoutOrder(listingId) : false;
  const results = [];
  const written = [];
  /*
   * What a change creates (a lease, photos) belongs to the listing's landlord,
   * not to whoever approved it: the team approving a sync change during launch
   * review was becoming the lease's owner, shown to students as the landlord
   * and missed by the next sync (The Victor, 2026-11-08). A co-owner accepting
   * their own change still owns it.
   */
  const owner = userId && ownerIdsOf(state).includes(userId) ? userId : primaryOwner(state) ?? userId;
  // Accepting a change that puts a lease live is a publish: the same gate,
  // checked for the listing's landlord even when the team accepts it.
  const gateOf = cachedGate(primaryOwner(state) ?? userId, listingId);
  const leasesById = new Map(state.listing_units.flatMap((u) => u.unit_leases).map((l) => [l.id, l]));
  const ownerDecides = !!userId && ownerIdsOf(state).includes(userId);
  const protectedIds = !ownerDecides && (events ?? []).some((e) => e.detail?.churnHeld) ? await landlordSetScopes(listingId) : new Set();
  for (const e of events ?? []) {
    // A dismissed change stays dismissed (PR #365 review).
    // Apply now (allowUnapplied) also takes a change the sync itself left
    // unapplied; one a person rejected stays rejected.
    const leftBySync = e.status === "rejected" && !e.verdict_by && !!e.detail?.autoDenied;
    if (e.applied || (e.status === "rejected" && !(allowUnapplied && leftBySync)) || e.detail?.op === "none") continue;
    /*
     * A change is applied only to the listing it was read against. Anything
     * edited on Proximity since (a rent, a move-in date, a lease taken down
     * or put back) means the change is out of date and the Apply would
     * overwrite that edit, so it is refused and the next read decides. A
     * skipped run's held change also gives way to anything the landlord has
     * since set by hand, unless the landlord is the one applying it.
     */
    const stale = changedSinceRead(e, e.detail?.leaseId ? leasesById.get(e.detail.leaseId) : null);
    if (stale) {
      results.push({ id: e.id, ok: false, error: `${stale} Run Sync now to re-read the website.` });
      continue;
    }
    if (e.detail?.churnHeld && !ownerDecides) {
      const leaseId = e.detail?.leaseId ?? null;
      const unitId = e.detail?.unitId ?? null;
      if ((leaseId && protectedIds.has(leaseId)) || (unitId && protectedIds.has(unitId) && e.kind !== "lease_new")) {
        results.push({ id: e.id, ok: false, error: "The landlord has set this by hand since the website was read, and the landlord's data wins. They can still apply it from their Agent tab." });
        continue;
      }
    }
    let gatedNote = null;
    if (putsLeaseLive(e)) {
      const gate = await gateOf(e.detail?.unitId ?? null, newUnitNameOf(e));
      if (!gate.allowed && e.kind === "unit_new") {
        // Accepted, but the landlord cannot publish yet: added as a draft.
        e.detail = { ...e.detail, draft: true, publish: false, ...(gate.addendum ? { needsAddendum: gate.addendum.what } : {}) };
        gatedNote = gate.addendum ? addendumNote(gate) : `added as a draft until the landlord can publish: ${gate.message}`;
      } else if (!gate.allowed) {
        results.push({ id: e.id, ok: false, error: gate.message });
        continue;
      }
    }
    const change = { kind: e.kind, unitKey: e.unit_key, field: e.field, old: e.old_value, new: e.new_value, detail: e.detail };
    try {
      const done = await executeChange(change, { state, userId: owner, actorId });
      written.push(change);
      const note = gatedNote ? `${done}; ${gatedNote}` : done;
      await supabase.from("listing_source_events").update({ applied: true, status: "applied", verdict: "accepted", verdict_by: verdictBy, verdict_at: new Date().toISOString(), detail: { ...e.detail, note, ...(change.undo ? { undo: change.undo } : {}) } }).eq("id", e.id);
      results.push({ id: e.id, ok: true, note });
    } catch (err) {
      results.push({ id: e.id, ok: false, error: err.message });
    }
  }
  if (wasSorted && results.some((r) => r.ok)) await sortUnitsByLayout(listingId);
  if (written.length) {
    const learnings = await loadLearnings(listingId);
    if (learnings.ok) await saveLearnings(listingId, writtenRows(written, { learnings, state }));
  }
  return results;
}

export async function rejectEvents({ listingId, eventIds, verdictBy = null }) {
  await supabase.from("listing_source_events").update({ status: "rejected", verdict: "rejected", verdict_by: verdictBy, verdict_at: new Date().toISOString() }).in("id", eventIds).eq("listing_id", listingId).eq("applied", false);
}

// ---------------------------------------------------------------- undo

const undoKey = (kind, unitKey, leaseId, field, value) => `${kind}|${unitKey ?? ""}|${leaseId ?? ""}|${field ?? ""}|${stableJson(value ?? null)}`;

/*
 * Changes a person undid that still hold: key -> { at, id, unitId, leaseId }.
 * A new value on the website is a new key; an undo the website has since
 * moved on from has expired (expireUndo).
 */
async function undoneKeysFor(listingId) {
  const { data, error } = await supabase.from("listing_source_events").select("id, kind, unit_key, field, new_value, detail")
    .eq("listing_id", listingId).not("detail->undone", "is", null).limit(1000);
  if (error) {
    console.error(`[source-sync] undone changes for ${listingId}: ${error.message}`);
    return new Map();
  }
  // A chat change's Undo answers that message alone; the website is decided on its own.
  return new Map((data ?? []).filter((e) => !e.detail.undone.expiredAt && e.detail?.source !== "chat").map((e) => [undoKey(e.kind, e.unit_key, e.detail?.leaseId, e.field, e.new_value), { at: e.detail.undone.at, id: e.id, unitId: e.detail?.unitId ?? null, leaseId: e.detail?.leaseId ?? null }]));
}

async function expireUndo(eventId) {
  const { data: e } = await supabase.from("listing_source_events").select("detail").eq("id", eventId).maybeSingle();
  if (!e?.detail?.undone || e.detail.undone.expiredAt) return;
  const { error } = await supabase.from("listing_source_events").update({ detail: { ...e.detail, undone: { ...e.detail.undone, expiredAt: new Date().toISOString() } } }).eq("id", eventId);
  if (error) console.error(`[source-sync] expiring undo ${eventId}: ${error.message}`);
}

/*
 * Undo changes the sync applied (Wyatt, 2026-11-22): each goes back to the
 * value it replaced, the last different value, however many reads have seen
 * the new one since. An undo is the person's own edit: the sync does not make
 * the change again while the website still says the same thing. Refused when
 * the listing has been edited since, so an undo never overwrites newer work.
 * Returns [{ id, ok, note | error }].
 */
// A database error is logged; the person is told plainly, without table or column names.
const dbFail = (what, err) => {
  console.error(`[source-sync] undo ${what}: ${err?.message ?? err}`);
  return new Error("Could not undo that just now. Try again in a minute.");
};
/* A person's write, recorded in action_log as theirs (supabaseWithUser.js). */
async function writeAsPerson(table, id, values, userId) {
  if (!userId) return supabase.from(table).update(values).eq("id", id);
  return updateAsUser(supabase, { userId, table, data: values, rowId: id });
}

/* A lease the sync created, edited on Proximity since: names what moved, or null. */
async function editedSinceCreated(leaseIds, wrote) {
  const ids = (leaseIds ?? []).filter((id) => wrote?.[id]);
  if (!ids.length) return null;
  const { data, error } = await supabase.from("unit_leases").select(["id", ...LEASE_WRITTEN].join(", ")).in("id", ids);
  if (error) throw dbFail("read", error);
  for (const l of data ?? []) {
    const w = wrote[l.id];
    if (Object.keys(w).some((k) => stableJson(l[k] ?? null) !== stableJson(w[k] ?? null))) return true;
  }
  return null;
}

export async function undoEvents({ listingId, eventIds, userId }) {
  const { data: events, error } = await supabase.from("listing_source_events").select("*").in("id", eventIds).eq("listing_id", listingId);
  if (error) throw dbFail("events", error);
  const results = [];
  for (const e of events ?? []) {
    const u = e.detail?.undo;
    if (!e.applied || !u) {
      results.push({ id: e.id, ok: false, error: "This change cannot be undone here. Edit the listing instead." });
      continue;
    }
    if (e.detail?.undone) {
      results.push({ id: e.id, ok: false, error: "This change was already undone." });
      continue;
    }
    try {
      let note = "undone";
      if (u.op === "lease_restore" || u.op === "unit_restore") {
        const table = u.op === "lease_restore" ? "unit_leases" : "listing_units";
        const id = u.op === "lease_restore" ? u.leaseId : u.unitId;
        const cols = Object.keys(u.wrote ?? {});
        const { data: now, error: readError } = await supabase.from(table).select(["id", ...cols].join(", ")).eq("id", id).maybeSingle();
        if (readError) throw dbFail("read", readError);
        if (!now) throw new Error("It is no longer on the listing.");
        const moved = cols.filter((k) => stableJson(now[k] ?? null) !== stableJson(u.wrote[k] ?? null));
        if (moved.length) throw new Error("This has been edited since the change was applied, so there is nothing left to undo.");
        // Putting an offering back on the market is publishing: the same billing
        // and agreement gate as the dashboard (PR 484 review).
        if (u.op === "lease_restore" && (u.values?.unavailable === false || u.values?.is_active === true)) {
          const { data: lease } = await supabase.from("unit_leases").select("id, owner_id, unit_id, unavailable, is_active, listing_units!unit_id(name)").eq("id", id).maybeSingle();
          if (lease && (lease.unavailable || lease.is_active === false)) {
            const blocked = await relistBlocked({ lease, listingId });
            if (blocked) throw new Error(blocked.error);
          }
        }
        const { error: writeError } = await writeAsPerson(table, id, u.values, userId);
        if (writeError && /lease_held_for_billing/.test(writeError.message ?? "")) throw new Error(HELD_FOR_BILLING_MESSAGE);
        if (writeError) throw dbFail("write", writeError);
        note = `back to what it was (${cols.join(", ")})`;
        // A chat change was recorded as the landlord's own edit: its undo puts the
        // earlier record back, so the lease is not left "set by the landlord".
        if (e.detail?.source === "chat" && u.op === "lease_restore" && u.facts) {
          await restoreCoreProvenance({ listingId, leaseId: u.leaseId, field: u.facts.field, prior: u.facts.prior ?? null, wrote: u.facts.wrote ?? null, userId, undid: e.id });
        } else if (e.detail?.source === "chat" && u.op === "lease_restore") {
          const fields = Object.fromEntries(Object.entries(u.values ?? {}).filter(([k]) => k !== "is_active"));
          await markLandlordSet({ listingId, target: "lease", id: u.leaseId, fields, userId, cause: "revert", detail: { undid: e.id }, old: u.wrote });
        }
      } else if (u.op === "lease_remove") {
        // Refused when the lease has been edited since the sync added it, as for any other undo.
        if (u.wrote && (await editedSinceCreated([u.leaseId], { [u.leaseId]: u.wrote }))) throw new Error("This lease has been edited since the website added it, so it is left up. Take it down from the listing if you want it gone.");
        const { error: writeError } = await writeAsPerson("unit_leases", u.leaseId, { unavailable: true }, userId);
        if (writeError) throw dbFail("write", writeError);
        note = "the lease the website added was taken down";
      } else if (u.op === "unit_remove") {
        if (u.wrote && (await editedSinceCreated(u.leaseIds, u.wrote))) throw new Error("This unit's leases have been edited since the website added them, so they are left up. Take them down from the listing if you want them gone.");
        for (const leaseId of u.leaseIds ?? []) {
          const { error: writeError } = await writeAsPerson("unit_leases", leaseId, { unavailable: true }, userId);
          if (writeError) throw dbFail("write", writeError);
        }
        note = "the unit the website added had its leases taken down";
      } else throw new Error("This kind of change cannot be undone here.");
      await supabase.from("listing_source_events").update({ detail: { ...e.detail, undone: { by: userId ?? null, at: new Date().toISOString(), note } } }).eq("id", e.id);
      results.push({ id: e.id, ok: true, note });
    } catch (err) {
      results.push({ id: e.id, ok: false, error: err.message });
    }
  }
  return results;
}
