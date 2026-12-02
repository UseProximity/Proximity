"use client";

/*
 * The address box with a suggestion dropdown, shared by the home hero, the header
 * search, the admin listings view and the review flow.
 *
 * Suggestions are geocoded against a campus rather than the country at large.
 * Street names repeat endlessly across the US — "6659 Washington" exists in five
 * states — so without a point to search around, a student typing their own
 * address is offered Michigan and Ohio. `near` is that point; it defaults to the
 * school we serve everywhere else, and the review flow overrides it with the
 * campus the reviewer actually attends.
 *
 * Mapbox treats proximity as one signal among several, so it still returns distant
 * matches and sometimes ranks one above a local one. We ask for more results than
 * we show and float the ones near campus to the top, keeping Mapbox's relevance
 * order within each group — a far-away address stays reachable, it just stops
 * outranking the one down the street.
 */

import { useState, useEffect, useRef, forwardRef } from "react";
import { schoolCenter } from "@/lib/schools";

// Fetched, then trimmed to SHOWN_LIMIT after reordering. The extra candidates are
// what make the reordering worth doing: a local match ranked 7th by Mapbox can
// still reach the visible list.
const FETCH_LIMIT = 10;
const SHOWN_LIMIT = 5;

// Roughly the metro a student could plausibly have lived in and still be near
// campus. Generous on purpose: this only decides ordering, never visibility.
const NEARBY_RADIUS_MILES = 50;

const MILES_PER_DEGREE_LAT = 69;

function milesFrom(center, [lng, lat]) {
  if (lat == null || lng == null) return Infinity;
  const dy = (lat - center.latitude) * MILES_PER_DEGREE_LAT;
  const dx =
    (lng - center.longitude) *
    MILES_PER_DEGREE_LAT *
    Math.cos((center.latitude * Math.PI) / 180);
  return Math.hypot(dx, dy);
}

/** Features near `center` first, each group left in the order Mapbox returned it. */
function campusFirst(features, center) {
  const near = [];
  const far = [];
  for (const f of features) {
    (milesFrom(center, f.center || []) <= NEARBY_RADIUS_MILES ? near : far).push(f);
  }
  return [...near, ...far];
}

/**
 * Mapbox suggestions for `query`, campus-first, untrimmed (up to FETCH_LIMIT).
 * Also used by forms that check a typed address against the list without
 * showing it (the signer's mailing address).
 */
export async function searchAddresses(query, center) {
  const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
  const res = await fetch(
    `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(query)}.json?access_token=${token}&autocomplete=true&country=us&proximity=${center.longitude},${center.latitude}&types=address,poi&limit=${FETCH_LIMIT}`
  );
  const data = await res.json();
  return campusFirst(data.features || [], center);
}

const AddressSearchInput = forwardRef(function AddressSearchInput(
  {
    value,
    onChange,
    onSelectSuggestion,
    onKeyDown,
    onBlur,
    // True when the value is already settled (a caller confirmed it): no search for it.
    confirmed = false,
    placeholder,
    className,
    type = "text",
    // Campus to search around: a school short name ("SLU"), or coordinates.
    // Anything unrecognised, including nothing at all, falls back to the default school.
    near,
  },
  ref
) {
  const [suggestions, setSuggestions] = useState([]);
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef(null);
  const timerRef = useRef(null);
  // The value a picked suggestion put in the box: no new search for it, so the
  // list does not open again over the choice just made.
  const pickedRef = useRef(null);
  // Focus moved from the box to another field (see onBlur).
  const leftRef = useRef(false);

  const center =
    near && near.latitude != null && near.longitude != null
      ? { latitude: near.latitude, longitude: near.longitude }
      : schoolCenter(near);
  // Primitives, so re-biasing re-runs the search but a fresh object literal doesn't.
  const { latitude: centerLat, longitude: centerLng } = center;

  useEffect(() => {
    clearTimeout(timerRef.current);
    if (pickedRef.current !== null && value === pickedRef.current) return;
    pickedRef.current = null;
    if (!value || value.length < 2 || confirmed) {
      setSuggestions([]);
      setOpen(false);
      return;
    }
    timerRef.current = setTimeout(async () => {
      try {
        const feats = (
          await searchAddresses(value, { latitude: centerLat, longitude: centerLng })
        ).slice(0, SHOWN_LIMIT);
        setSuggestions(feats);
        // A search that lands after the landlord moved to another field does not
        // reopen the list.
        setOpen(feats.length > 0 && !leftRef.current);
      } catch {
        setSuggestions([]);
      }
    }, 300);
    return () => clearTimeout(timerRef.current);
  }, [value, centerLat, centerLng, confirmed]);

  // Close on outside click
  useEffect(() => {
    const handler = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const handleKeyDown = (e) => {
    if (e.key === "Escape") setOpen(false);
    onKeyDown?.(e);
  };

  const handleSelect = (feature) => {
    setOpen(false);
    setSuggestions([]);
    const next = onSelectSuggestion(feature);
    // The caller may put a value in the box (a street, say); remember it so it is not searched.
    pickedRef.current = typeof next === "string" ? next : null;
  };

  return (
    <div ref={wrapperRef} className="relative flex-1 min-w-0">
      <input
        ref={ref}
        type={type}
        value={value}
        onChange={onChange}
        onKeyDown={handleKeyDown}
        // Moving to another field (Tab, or tapping the next box) closes the list.
        // A blur with nowhere to go keeps it: iOS blurs the box when the keyboard is
        // hidden, and the list is what the student wants to tap. A click elsewhere
        // on the page still closes it (the mousedown listener above). Picking a
        // suggestion does not blur the box: its mousedown is prevented.
        onFocus={() => {
          leftRef.current = false;
        }}
        onBlur={(e) => {
          if (e.relatedTarget && !wrapperRef.current?.contains(e.relatedTarget)) {
            leftRef.current = true;
            setOpen(false);
          }
          onBlur?.(e);
        }}
        placeholder={placeholder}
        className={className}
        autoComplete="off"
      />
      {open && (
        <div className="absolute left-0 right-0 top-full mt-1.5 bg-white rounded-xl border border-gray-100 shadow-xl overflow-hidden z-50">
          {suggestions.map((f) => (
            <button
              key={f.id}
              type="button"
              // Out of the Tab order, so Tab leaves the box for the next field.
              tabIndex={-1}
              onMouseDown={(e) => { e.preventDefault(); handleSelect(f); }}
              className="w-full px-4 py-3 text-left hover:bg-gray-50 transition-colors border-b border-gray-50 last:border-0"
            >
              <div className="text-[15px] text-gray-700 leading-snug">{f.place_name}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
});

export default AddressSearchInput;
