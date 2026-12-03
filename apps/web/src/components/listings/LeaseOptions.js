"use client";

/*
 * The listing's lease options (Wyatt, 2026-10-30). There are no unit tabs:
 * the student says "I want a [beds] for [length] starting [month]" above this
 * list (LeasePrefsControls), and every matching lease shows as landlord, then
 * floor plan, then leases (Wyatt, 2026-10-31). A landlord with three matching
 * plans is said once, with each plan (name, beds and baths, size, floor plan)
 * and its leases underneath.
 *
 * A unit is a physical place; a lease is one landlord's offering on it. Several
 * landlords can offer the same unit, so a renter is choosing between people as
 * much as between terms. The list is therefore one card per landlord: who they
 * are and one Contact, with every option they offer inside the card. A landlord with three leases here is one person to talk to, not three
 * buttons that all reach the same inbox.
 *
 * Who counts as "one landlord" is decided server-side (landlordKey, standing
 * in for the owning account, or the contact email of an imported lease with no
 * account, neither of which reaches the browser). There is no
 * selection state here: every card is independently actionable.
 *
 * The three picks are saved to the student's account, so every listing opens
 * already narrowed (useListingLeasePrefs). The dropdowns only offer what
 * exists, so the list is never empty because of them; leases that don't match
 * are simply not shown. The rules live in lib/listings/leaseFit.js.
 */

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, LayoutGrid } from "lucide-react";
import { availabilityLabel } from "@/utils/availability";
import { useLeasePreferences } from "@/context/LeasePreferencesContext";
import { LEASE_SORTS, compareLeases, listingChoices, listingMatches, listingOfferings, listingPrefs, sortLandlords, sortPlans, sortRent, stableSort } from "@/lib/listings/leaseFit";
import { narrowLeaseGroups } from "@/lib/listings/browseNarrow";
import ListedBy from "@/components/listings/ListedBy";

const money = (n) =>
  n == null ? null : `$${Number(n).toLocaleString("en-US")}`;

// Every term the landlord will accept, ascending and de-duplicated.
export function leaseTermList(leaseTermMonths) {
  return [
    ...new Set(
      (leaseTermMonths ?? [])
        .map(Number)
        .filter((m) => Number.isFinite(m) && m > 0)
    ),
  ].sort((a, b) => a - b);
}

/**
 * Lease length. unit_leases.lease_term_months holds every term a landlord will
 * accept, so [12, 10] is one offering flexible between 10 and 12 months — not
 * two offerings.
 *
 * Up to three terms are listed outright, because "3, 6, 12 months" is the true
 * answer and a range is not: "3–12 months" implies 7 and 9 are on offer when
 * they are not. Past three the list stops fitting the column, so it collapses to
 * a range with the full set behind a chevron.
 */
export function durationLabel(leaseTermMonths) {
  const months = leaseTermList(leaseTermMonths);
  if (!months.length) return null;
  if (months.length === 1) return `${months[0]} months`;
  if (months.length <= 3) return `${months.join(", ")} months`;
  return `${months[0]}–${months[months.length - 1]} months`;
}

// Kept as a named export for callers that want the raw date text; the panel
// itself renders through availabilityLabel so a past date reads as "Now".
export function moveInLabel(availableFrom) {
  return availabilityLabel(availableFrom).text;
}

export const leaseTypeLabel = (lease) =>
  lease?.sublease ? "Sublease" : "Standard";

/*
 * Duration, with the full set of terms a click away once there are more than
 * three of them. The summary stays a range so the column keeps its width; the
 * chevron is what tells a renter the range is a list rather than a span.
 */
function DurationCell({ leaseTermMonths }) {
  const [open, setOpen] = useState(false);
  const months = leaseTermList(leaseTermMonths);
  const label = durationLabel(leaseTermMonths);
  const expandable = months.length > 3;

  if (!expandable) return <Cell label="Duration">{label}</Cell>;

  return (
    <div className="min-w-0">
      <dt className="text-[10px] font-medium uppercase tracking-wide text-gray-400">
        Duration
      </dt>
      <dd className="text-xs text-gray-700">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex items-center gap-0.5 rounded text-left hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
        >
          <span className="truncate">{label}</span>
          <ChevronDown
            className={`h-3 w-3 shrink-0 text-gray-400 transition-transform ${
              open ? "rotate-180" : ""
            }`}
          />
        </button>
        {/*
          * Expands in place rather than floating. The whole offerings block sits
          * inside an overflow-hidden card, so an absolutely-positioned menu is
          * sheared off at the card's edge — worst on the last row, where all of
          * it would be.
          */}
        {open && (
          <span className="mt-1 flex flex-wrap gap-1">
            {months.map((m) => (
              <span
                key={m}
                className="rounded-full bg-gray-100 px-1.5 py-0.5 text-[11px] font-medium text-gray-700"
              >
                {m} mo
              </span>
            ))}
          </span>
        )}
      </dd>
    </div>
  );
}

/*
 * One card per landlord, holding each matching floor plan of theirs with its
 * leases. The key is the server's; name and photo are taken from whichever of
 * their leases has them. On Best match, landlords are ordered by their best
 * lease, so the closest fit to the student's picks comes first. On any other
 * sort, each landlord's plans are put in that order and the landlord with the
 * best plan under it comes first, then all of theirs, then the next
 * (sortLandlords).
 */
function groupByLandlord(plans, prefs, sort) {
  const groups = new Map();
  for (const { unit, leases } of plans) {
    for (const lease of leases) {
      const key = lease.landlordKey ?? lease.ownerId ?? lease.id;
      let g = groups.get(key);
      if (!g) {
        g = { key, landlordName: null, landlordImage: null, listedBy: null, plans: [], byUnit: new Map(), best: lease };
        groups.set(key, g);
      }
      let plan = g.byUnit.get(unit);
      if (!plan) {
        plan = { unit, leases: [] };
        g.byUnit.set(unit, plan);
        g.plans.push(plan);
      }
      plan.leases.push(lease);
      if (compareLeases(lease, g.best, prefs) < 0) g.best = lease;
      if (!g.landlordName && lease.landlordName) g.landlordName = lease.landlordName;
      if (!g.landlordImage && lease.landlordImage) g.landlordImage = lease.landlordImage;
      if (!g.listedBy && lease.listedBy) g.listedBy = lease.listedBy;
    }
  }
  const landlords = [...groups.values()];
  return sort === "match" ? stableSort(landlords, (a, b) => compareLeases(a.best, b.best, prefs)) : sortLandlords(landlords, sort);
}

/*
 * The list opens on the first LEASES_SHOWN leases in order, across every
 * landlord and floor plan, and folds the rest behind one "Show N more leases".
 * A plan or landlord with none of those first leases waits behind the fold
 * too. When only one or two would be folded it shows them all, since a fold
 * that hides two rows costs more than it saves (Wyatt, 2026-10-31).
 */
const LEASES_SHOWN = 4;
const LEASES_UNFOLDED = 6;

// The landlords cut down to their first `limit` leases in order.
function firstLeases(landlords, limit) {
  let left = limit;
  const out = [];
  for (const g of landlords) {
    if (left <= 0) break;
    const plans = [];
    for (const plan of g.plans) {
      if (left <= 0) break;
      const leases = plan.leases.slice(0, left);
      left -= leases.length;
      plans.push({ ...plan, leases });
    }
    out.push({ ...g, shownPlans: plans });
  }
  return out;
}

function Cell({ label, children, className = "" }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <dt className="text-[10px] font-medium uppercase tracking-wide text-gray-400">
        {label}
      </dt>
      <dd className="truncate text-xs text-gray-700">{children ?? "—"}</dd>
    </div>
  );
}

/*
 * The student's picks as they apply to this listing, the choices each
 * dropdown offers, and the matching leases by floor plan. The listing calls it
 * once and hands the result to the dropdowns and the list.
 *
 * `visitBeds` is the bed count of the unit a filtered browse search matched:
 * it opens the listing on that size for this visit without touching the saved
 * pick, until the student picks a size themselves.
 *
 * A landlord previewing their draft as a student can try the dropdowns, but
 * nothing is saved: it is not their search.
 */
export function useListingLeasePrefs(units, preview = false, visitBeds = null, narrow = null) {
  const shared = useLeasePreferences();
  const [previewPrefs, setPreviewPrefs] = useState(shared.prefs);
  const [visit, setVisit] = useState(visitBeds);
  useEffect(() => setVisit(visitBeds), [visitBeds]);
  /*
   * The search this listing was opened from (lib/listings/browseNarrow.js):
   * only its leases are listed until the student taps "Show all" or picks in
   * the dropdowns themselves. Keyed on the URL value, so a new search narrows
   * again.
   */
  const narrowKey = narrow ? JSON.stringify(narrow) : "";
  const [narrowOn, setNarrowOn] = useState(true);
  useEffect(() => setNarrowOn(true), [narrowKey]);

  const saved = preview ? previewPrefs : shared.prefs;
  const offerings = useMemo(() => listingOfferings(units), [units]);
  const prefs = useMemo(
    () => listingPrefs(offerings, visit == null ? saved : { ...saved, beds: visit }),
    [offerings, saved, visit]
  );
  const choices = useMemo(() => listingChoices(offerings, prefs), [offerings, prefs]);
  const picked = useMemo(() => listingMatches(offerings, prefs), [offerings, prefs]);
  const narrowing = useMemo(
    () =>
      narrowLeaseGroups(
        picked,
        narrow && narrowOn ? listingMatches(offerings, {}) : null,
        narrow && narrowOn ? narrow : null
      ),
    [picked, offerings, narrow, narrowOn] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const groups = narrowing.groups;

  // Sort is for this visit only, not saved. Size sorts are offered only when a
  // matching plan has a size, and no sort at all for a single lease.
  const [sort, setSort] = useState("match");
  const sorts = useMemo(() => {
    const leaseCount = groups.reduce((n, g) => n + g.leases.length, 0);
    if (leaseCount < 2) return [];
    const sized = groups.some((g) => g.unit?.area != null);
    return LEASE_SORTS.filter((o) => sized || !o.value.startsWith("area"));
  }, [groups]);

  /*
   * Picking saves only the row that changed. A saved pick this listing
   * can't offer shows as its closest alternative here, but the account keeps
   * the saved one for every other listing, so changing the length here never
   * erases a saved 3 bed (Wyatt, 2026-11-01).
   */
  const setPrefs = (patch) => {
    if ("beds" in patch) setVisit(null);
    setNarrowOn(false);
    if (preview) setPreviewPrefs((p) => ({ ...p, ...patch }));
    else shared.setPrefs(patch);
  };
  const clear = () => {
    setVisit(null);
    setNarrowOn(false);
    if (preview) setPreviewPrefs({ beds: [], moveIn: null, months: [] });
    else shared.clear();
  };
  return {
    prefs, choices, groups, setPrefs, clear, sort, sorts, setSort,
    // { narrowed, noFit, shown, total } for the line above the list.
    narrowing: narrow && narrowOn ? narrowing : null,
    showAll: () => setNarrowOn(false),
  };
}

export default function LeaseOptions({ groups = [], prefs = null, sort = "match", loading = false, empty = false, onContact, onFloorPlan }) {
  const landlords = useMemo(() => groupByLandlord(sortPlans(groups, sort), prefs, sort), [groups, prefs, sort]);
  const total = useMemo(() => groups.reduce((n, g) => n + g.leases.length, 0), [groups]);
  const [expanded, setExpanded] = useState(false);
  // Different picks or a different sort are a different list: fold it again.
  useEffect(() => setExpanded(false), [groups, sort]);

  const folded = total > LEASES_UNFOLDED;
  const visible = useMemo(
    () => (folded && !expanded ? firstLeases(landlords, LEASES_SHOWN) : landlords.map((g) => ({ ...g, shownPlans: g.plans }))),
    [landlords, folded, expanded]
  );
  const hidden = total - LEASES_SHOWN;

  /*
   * "Loading" and "none offered" are different answers and must not be confused:
   * the browse panel paints itself from the listing feed before the detail fetch
   * lands, and that feed carries no leases at all. Claiming a listing has no
   * lease during that gap is simply wrong.
   */
  if (loading) {
    return (
      <div className="flex items-center gap-2 px-4 py-4 text-xs text-gray-500">
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-gray-300 border-t-red-500" />
        Loading lease options…
      </div>
    );
  }

  if (empty || !landlords.length) {
    return <p className="px-4 py-4 text-xs text-gray-500">No lease is currently being offered here.</p>;
  }

  return (
    <>
      <ul className="divide-y divide-gray-100 border-t border-gray-100">
        {visible.map((group) => (
          <LandlordCard key={group.key} group={group} onContact={onContact} onFloorPlan={onFloorPlan} />
        ))}
      </ul>
      {folded && (
        <div className="flex items-center justify-center border-t border-gray-100 px-4 py-2.5">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            className="flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold text-red-600 transition hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
          >
            {expanded ? "Show less" : `Show ${hidden} more ${hidden === 1 ? "lease" : "leases"}`}
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${expanded ? "rotate-180" : ""}`} />
          </button>
        </div>
      )}
    </>
  );
}

// "Jade · 2 bed / 2 bath · 793 sq ft · Floor plan". Beds and baths are always
// said: with no tabs, this is the only place they appear.
function PlanHeader({ unit, onFloorPlan }) {
  // An unknown bedroom count says so; it is not a studio.
  const size = unit.bedrooms === 0
    ? "Studio"
    : `${unit.bedrooms ?? "?"} bed / ${unit.bathrooms ?? "?"} bath`;
  const parts = [
    unit.name ? <span key="n" className="font-semibold text-gray-900">{unit.name}</span> : null,
    <span key="s" className={unit.name ? "" : "font-semibold text-gray-900"}>{size}</span>,
    unit.area != null ? <span key="a">{Number(unit.area).toLocaleString()} sq ft</span> : null,
    unit.floorPlanImageUrl ? (
      <button
        key="f"
        type="button"
        onClick={() => onFloorPlan?.(unit)}
        className="inline-flex items-center gap-1 underline-offset-2 transition hover:text-gray-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
      >
        <LayoutGrid className="h-3 w-3" />
        Floor plan
      </button>
    ) : null,
  ].filter(Boolean);
  return (
    <p className="flex flex-wrap items-baseline text-xs text-gray-500">
      {parts.map((p, i) => (
        <span key={i} className="inline-flex items-baseline">
          {i > 0 && <span className="mx-1.5 text-gray-300">·</span>}
          {p}
        </span>
      ))}
    </p>
  );
}

/*
 * One landlord: who they are, one Contact, then each floor plan of theirs that
 * matches with its options underneath (Wyatt, 2026-10-31). The line under the
 * name counts everything they offer here ("2 floor plans · 3 lease options
 * from $900/mo"), including what waits behind the list's fold.
 *
 * Contact carries the landlord's best option across their plans (the closest
 * fit to the student's picks, then the cheapest) as the lease the enquiry is
 * about. The chat is routed to the landlord either way.
 */
function LandlordCard({ group, onContact, onFloorPlan }) {
  const { landlordName, landlordImage, listedBy, plans, shownPlans, best } = group;
  const leases = plans.flatMap((p) => p.leases);
  const single = leases.length === 1;

  // Cheapest by whole-apartment rent (sortRent), shown as the landlord priced it.
  const priced = leases.filter((l) => sortRent(l) != null);
  const cheapest = priced.length
    ? priced.reduce((a, b) => (sortRent(b) < sortRent(a) ? b : a))
    : null;
  const count = single ? "1 lease option" : `${leases.length} lease options`;
  const planCount = plans.length > 1 ? `${plans.length} floor plans · ` : "";
  const summary = `${planCount}${
    cheapest
      ? `${count}${single ? " · " : " from "}${money(cheapest.rent)}${
          cheapest.rentIsPerPerson ? "/person" : "/mo"
        }`
      : count
  }`;

  return (
    <li className="px-4 py-3">
      <div className="flex items-center gap-3">
        <img
          src={landlordImage?.trim() ? landlordImage : "/default-icons/default-user.png"}
          alt=""
          className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-gray-100"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-gray-900">
            {landlordName ?? "Landlord"}
          </p>
          <p className="truncate text-xs text-gray-500">{summary}</p>
          {/* A licensed agent's name, company and company phone, which Missouri
              requires on every listing they market (MREC; Wyatt, 2026-11-06). */}
          <ListedBy listedBy={listedBy} className="mt-0.5" />
        </div>
        <button
          type="button"
          onClick={() => onContact?.(best)}
          className="shrink-0 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 sm:w-[130px]"
        >
          Contact
        </button>
      </div>

      <div className="mt-3 space-y-3">
        {shownPlans.map((plan) => (
          <PlanBlock
            key={plan.unit.id ?? plan.unit.name}
            unit={plan.unit}
            leases={plan.leases}
            onFloorPlan={onFloorPlan}
          />
        ))}
      </div>
    </li>
  );
}

/*
 * One floor plan under a landlord: what it is, then their options on it as
 * plain rows split by a hairline, no box around them (Wyatt, 2026-10-27).
 */
function PlanBlock({ unit, leases, onFloorPlan }) {
  return (
    <div>
      <PlanHeader unit={unit} onFloorPlan={onFloorPlan} />
      {/* Leases sit a step in from their plan, so the plan reads as their heading (Wyatt, 2026-10-31). */}
      <ul className="mt-1 divide-y divide-gray-100 pl-2 sm:pl-6">
        {leases.map((lease) => (
          <LeaseRow key={lease.id} lease={lease} />
        ))}
      </ul>
    </div>
  );
}

/*
 * One offering. The four columns are what a renter compares across offerings;
 * everything that is true of only this one (the landlord's own note, whether
 * they furnish it) lives behind the chevron. Who is offering it is said once,
 * on the card above, and so is how to reach them.
 */
function LeaseRow({ lease }) {
  const [open, setOpen] = useState(false);
  const details = [
    lease.furnished == null
      ? null
      : { label: "Furnished", value: lease.furnished ? "Yes" : "No" },
  ].filter(Boolean);
  const hasDetails = !!lease.description || details.length > 0;

  return (
    <li className="py-2">
      {/* On a phone the four facts take the full width and View Details sits
          under them, so a price is never cut short to make room for it. */}
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
        <dl className="grid min-w-0 grid-cols-2 gap-x-4 gap-y-2 sm:flex-1 sm:grid-cols-4">
          <div className="min-w-0">
            <dt className="text-[10px] font-medium uppercase tracking-wide text-gray-400">
              Price
            </dt>
            <dd className="truncate text-sm font-semibold text-gray-900">
              {money(lease.rent) ? (
                <>
                  {money(lease.rent)}
                  {/*
                    * Say which number this is. A $2,800 four-bed means very
                    * different things per person and per apartment, and the
                    * renter is the one who has to tell them apart.
                    */}
                  <span className="font-normal text-gray-500">
                    {lease.rentIsPerPerson ? "/person" : "/mo"}
                  </span>
                </>
              ) : (
                <span className="text-gray-600">Contact for Price</span>
              )}
            </dd>
          </div>
          <Cell label="Available on">
            {(() => {
              const a = availabilityLabel(lease.availableFrom);
              return a.now ? (
                <span className="font-semibold text-green-600">{a.text}</span>
              ) : (
                a.text
              );
            })()}
          </Cell>
          <DurationCell leaseTermMonths={lease.leaseTermMonths} />
          <Cell label="Lease type">{leaseTypeLabel(lease)}</Cell>
        </dl>

        {hasDetails && (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="-ml-2 flex shrink-0 items-center gap-1 self-start whitespace-nowrap rounded-lg p-2 text-xs font-medium text-gray-500 transition hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 sm:ml-0 sm:self-auto"
          >
            {/*
              * Spelled out because a bare chevron reads as decoration: the
              * landlord's note (Early Access, lease start) sat behind it unseen.
              */}
            {open ? "Hide Details" : "View Details"}
            <ChevronDown
              className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`}
            />
          </button>
        )}
      </div>


      {open && hasDetails && (
        <div className="mt-2 rounded-lg bg-gray-50 px-3 py-2.5">
          {lease.description && (
            <p className="whitespace-pre-line text-xs leading-relaxed text-gray-700">
              {lease.description}
            </p>
          )}
          {details.length > 0 && (
            <dl
              className={`flex flex-wrap gap-x-6 gap-y-1 text-xs text-gray-600 ${
                lease.description ? "mt-2" : ""
              }`}
            >
              {details.map((d) => (
                <div key={d.label} className="flex gap-1.5">
                  <dt className="text-gray-400">{d.label}</dt>
                  <dd>{d.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )}
    </li>
  );
}
