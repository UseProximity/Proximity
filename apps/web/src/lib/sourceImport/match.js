/*
 * Pairing a read's units with the listing's units (lib/sourceImport/apply.js
 * plans changes from these pairs). Pure, relative imports only, so node --test
 * can load it.
 */

export const norm = (s) => String(s ?? "").replace(/[^a-z0-9]/gi, "").toLowerCase();
// The same words in any order: a leasing portal's "Highland - A3" is the
// listing's "A3-Highland" (Mansions on the Plaza, 2026-11-11).
const words = (s) => String(s ?? "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).sort().join(" ");
export const sameName = (a, b) => !!norm(a) && (norm(a) === norm(b) || words(a) === words(b));

const tokens = (s) => String(s ?? "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
/*
 * One name is the other plus words of the place: the listing's "302" is the
 * website's "7350 Lindell Blvd. -302" (Wyatt, 2026-11-25: the two sat side by
 * side as separate units). place is the listing's address and title.
 */
export function nameWithin(a, b, place = "") {
  const ta = tokens(a);
  const tb = tokens(b);
  if (!ta.length || !tb.length || ta.length === tb.length) return false;
  const [short, long] = ta.length < tb.length ? [ta, tb] : [tb, ta];
  if (!short.every((t) => long.includes(t))) return false;
  const placeTokens = new Set(tokens(place));
  return long.filter((t) => !short.includes(t)).every((t) => placeTokens.has(t));
}
/*
 * A unit named for its layout alone: "Studio", "1 Bedroom", "2 Bed / 2 Bath",
 * and the longer ways sites say it: "Studio / 1 Bath", "Two Bedroom", "2 Bed
 * 2 Bath Townhome", "1 Bedroom Apartment" (PR 508 review).
 */
const COUNT = "(?:\\d+(?:\\.\\d)?|one|two|three|four|five|six)";
const BEDS = `(?:studio|${COUNT}\\s*(?:-\\s*)?(?:bed(?:room)?s?|br|bd))`;
const BATHS = `(?:${COUNT}\\s*(?:-\\s*)?(?:bath(?:room)?s?|ba))`;
const HOME = "(?:apartment|apt|unit|home|townhome|townhouse|flat|loft|suite|plan|floor\\s*plan)";
const GENERIC = new RegExp(`^${BEDS}(?:\\s*[\\/,|&+-]?\\s*(?:and\\s+)?${BATHS})?(?:\\s+${HOME})?$`, "i");
export const genericName = (n) => GENERIC.test(String(n ?? "").trim().replace(/\s+/g, " "));

/*
 * A plan named by a generic word and one letter or number: "Floor Plan C",
 * "Plan 2", "Type B", "Layout A". Returns the letter or number (upper case),
 * else null. Such a name tells plans apart on one page but says nothing
 * about which of the listing's homes it is: the website's "Floor Plan C"
 * was a new draft beside 3620 Texas's own "Apt B" (Wyatt, 2026-12-08).
 */
export function planLetter(name) {
  const m = String(name ?? "").trim().match(/^(?:floor\s*plan|floorplan|plan|layout|type|model|style)\s*[-#:.]?\s*([a-z0-9])$/i);
  return m ? m[1].toUpperCase() : null;
}

/* A listing unit's own one-letter tag: "Apt B", "B", "Floor Plan B" -> "B". */
export function unitTag(name) {
  const t = tokens(name);
  const last = t[t.length - 1];
  return last && last.length === 1 ? last.toUpperCase() : null;
}

/*
 * Whether a website's name for a plan tells one home or plan apart from
 * another (Wyatt, 2026-11-28). No name, a layout alone ("1 bed / 1 bath",
 * "Studio") or the building's address with a layout ("7350 Lindell Blvd
 * Studio") does not; "302", "Tokyo" and "BlakeA1" do.
 *   place   the listing's address and title, whose words may lead the name
 */
export function namesAUnit(name, place = "") {
  const n = String(name ?? "").trim();
  if (!n) return false;
  if (genericName(n) || planLetter(n)) return false;
  /*
   * The address or title only as a leading run ("7350 Lindell Blvd Studio"):
   * a short number or code that is also a word of the place, "302" at "302
   * N Euclid", is still a unit's name (PR 508 review). A name of the
   * building's words alone ("Tokyo" at "Tokyo Lofts") stays the building.
   */
  const words = (t) => String(t ?? "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
  const placeWords = new Set(words(place));
  const all = words(n);
  let lead = 0;
  while (lead < all.length && placeWords.has(all[lead])) lead += 1;
  if (lead === all.length) return all.length === 1 && /^[a-z]?\d{1,4}[a-z]?$/.test(all[0]);
  const rest = all.slice(lead).join(" ");
  return !genericName(rest) && !planLetter(rest);
}

/*
 * Pair the snapshot's units with the listing's. Name first; then, among units
 * of the same layout, the closest size within 5%; then the only unit of that
 * layout on each side. Returns [{ snap, db }] with db null for new units, plus
 * the listing's units nothing claimed.
 */
export function matchUnits(snapUnits, dbUnits, { place = "" } = {}) {
  const pool = dbUnits.map((u) => ({ u, used: false }));
  /*
   * Names first, across every plan, then layout for what is left. One plan
   * at a time, 212 Clayton's "09" (781 sq ft) came before "12" and took the
   * listing's existing "12" (786 sq ft) by size; the real 12 then looked new.
   */
  const byName = new Map();
  // A unit read off its own page (listing_unit_pages) already knows which
  // unit it is.
  for (const s of snapUnits) {
    if (!s.pinnedUnitId) continue;
    const hit = pool.find((p) => !p.used && p.u.id === s.pinnedUnitId);
    if (hit) {
      hit.used = true;
      byName.set(s, hit.u);
    }
  }
  for (const s of snapUnits) {
    if (byName.has(s) || s.pinnedUnitId) continue;
    const hit = norm(s.name) ? pool.find((p) => !p.used && sameName(p.u.name, s.name)) : null;
    if (hit) {
      hit.used = true;
      byName.set(s, hit.u);
    }
  }
  // Then a plan's other name, kept when two sources' names for it were merged (read.js dedupeLayouts).
  for (const s of snapUnits) {
    if (byName.has(s) || s.pinnedUnitId || !(s.aka ?? []).length) continue;
    const hit = pool.find((p) => !p.used && s.aka.some((a) => sameName(p.u.name, a)));
    if (hit) {
      hit.used = true;
      byName.set(s, hit.u);
    }
  }
  /*
   * Then a plan named by a generic word and a letter ("Floor Plan C"): the
   * listing's one unit with that letter ("Apt C") and the same beds and
   * baths. A different letter matches nothing here (Wyatt, 2026-12-08).
   */
  for (const s of snapUnits) {
    const letter = byName.has(s) || s.pinnedUnitId ? null : planLetter(s.name);
    if (!letter || s.bedrooms == null || s.bathrooms == null) continue;
    const fits = pool.filter((p) => !p.used && unitTag(p.u.name) === letter && Number(p.u.bedrooms) === Number(s.bedrooms) && Number(p.u.bathrooms) === Number(s.bathrooms));
    if (fits.length === 1) {
      fits[0].used = true;
      byName.set(s, fits[0].u);
    }
  }
  // Then a name that is the other plus the address, when one unit only fits.
  const sameLayout = (p, s) => (s.bedrooms == null || Number(p.u.bedrooms) === Number(s.bedrooms)) && (s.bathrooms == null || Number(p.u.bathrooms) === Number(s.bathrooms));
  for (const s of snapUnits) {
    if (byName.has(s) || s.pinnedUnitId || !norm(s.name) || !place) continue;
    const fits = pool.filter((p) => !p.used && nameWithin(p.u.name, s.name, place) && sameLayout(p, s));
    if (fits.length === 1) {
      fits[0].used = true;
      byName.set(s, fits[0].u);
    }
  }
  const pairs = [];
  for (const s of snapUnits) {
    if (byName.has(s)) {
      pairs.push({ snap: s, db: byName.get(s) });
      continue;
    }
    // Pinned to a unit that is no longer on the listing: nothing to do.
    if (s.pinnedUnitId) continue;
    /*
     * A lettered plan its letter matched to no unit pairs by layout and size
     * only with a unit that has no letter of its own ("2 Bedroom", "The
     * Aspen"): "Plan A" beside the listing's "Apt C" is not that unit, but
     * "Plan A" at 900 sq ft is the listing's "2 Bedroom" at 900 (PR 508
     * review).
     */
    const letter = planLetter(s.name);
    const sName = norm(s.name);
    let hit = null;
    if (s.bedrooms != null && s.bathrooms != null) {
      const same = pool.filter((p) => !p.used && Number(p.u.bedrooms) === Number(s.bedrooms) && Number(p.u.bathrooms) === Number(s.bathrooms) && (!letter || !unitTag(p.u.name)));
      const gap = (p) => (Number(p.u.area) > 0 && s.area > 0 ? Math.abs(Number(p.u.area) - s.area) / Math.max(Number(p.u.area), s.area) : Infinity);
      hit = same.filter((p) => gap(p) <= 0.05).sort((a, b) => gap(a) - gap(b))[0] ?? null;
      if (!hit) {
        const onlyOne =
          same.length === 1 &&
          snapUnits.filter((x) => Number(x.bedrooms) === Number(s.bedrooms) && Number(x.bathrooms) === Number(s.bathrooms)).length === 1;
        // Only when neither side has a name to disagree on.
        if (onlyOne && !sName && !norm(same[0].u.name)) hit = same[0];
      }
    }
    if (hit) hit.used = true;
    pairs.push({ snap: s, db: hit?.u ?? null });
  }
  return { pairs, unmatched: pool.filter((p) => !p.used).map((p) => p.u) };
}

/*
 * The website keys to save as a unit's id mapping (Wyatt, 2026-11-24: no unit
 * may be duplicated for want of one): every website unit matched to a listing
 * unit by name, or by its own page, that has no mapping to that unit yet. A
 * layout-only match is a guess and is never saved. Pure.
 */
export function nameMatchAliases(snapUnits, dbUnits, aliases = new Map()) {
  const keys = new Map();
  for (const s of snapUnits ?? []) if (s.key) keys.set(s.key, (keys.get(s.key) ?? 0) + 1);
  const { pairs } = matchUnits(snapUnits ?? [], dbUnits ?? []);
  const out = [];
  for (const { snap, db } of pairs) {
    if (!db || !snap.key || keys.get(snap.key) !== 1 || !snap.key.startsWith("n:")) continue;
    if (aliases.get(snap.key) === db.id) continue;
    if (snap.pinnedUnitId !== db.id && !sameName(snap.name, db.name)) continue;
    out.push({ kind: "unit_alias", source_key: snap.key, unit_id: db.id, value: { siteName: snap.name ?? null, unitName: db.name ?? null }, learned_from: "name_match" });
  }
  return out;
}


/*
 * Of two names for one plan, the one a person would say: a word ("London",
 * "Pershing") over a code ("A012", "B.22"). Ties keep the first.
 */
export function naturalName(a, b) {
  const score = (n) => {
    const s = String(n ?? "").trim();
    if (!s) return -5;
    const words = s.split(/[^A-Za-z]+/).filter((w) => w.length >= 4 && !/^(unit|plan|floor|floorplan|apartment|bedroom|bath|studio)$/i.test(w));
    return (words.length ? 2 : 0) - (/\d/.test(s) ? 1 : 0) - (/^[A-Za-z]{0,2}[.\-]?\d+[A-Za-z]?$/.test(s) ? 2 : 0);
  };
  return score(b) > score(a) ? b : a;
}

/* JSON with object keys in order: stored JSON comes back reordered, so equal values compare equal. */
export function stableJson(value) {
  const sort = (v) => {
    if (Array.isArray(v)) return v.map(sort);
    if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => [k, sort(v[k])]));
    return v;
  };
  return JSON.stringify(sort(value ?? null));
}
