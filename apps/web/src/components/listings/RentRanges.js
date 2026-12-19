const SUFFIXES = { unit: "/mo", person: "/person" };

/*
 * A price as one line per rent basis (rentRanges / listingRentRanges in
 * @proximity/shared): "$900/person", "$1,200-$1,800/mo". A listing offering
 * both shows both, never one range across the two. `suffixes` lets a card keep
 * its own wording ("/month", " /mo"). The caller says what to show when there
 * is nothing priced.
 */
export default function RentRanges({ ranges, suffixes = SUFFIXES, suffixClassName = "" }) {
  return ranges.map((r) => (
    <span key={String(r.perPerson)} className="block">
      {r.label}
      <span className={suffixClassName}>{r.perPerson ? suffixes.person : suffixes.unit}</span>
    </span>
  ));
}
