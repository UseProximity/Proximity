/*
 * The standard marketing fee (Marketing Services Agreement, Section 7), for the
 * pricing example on /landlords. Pure, no "@/" imports (Node test runner).
 *
 *   10+ month lease: 25% of one month's base rent, $300 minimum
 *   5 to under 10:   20%, $240 minimum
 *   under 5:         15%, $180 minimum
 */

export const TIERS = [
  { minMonths: 10, rate: 0.25, minimum: 300 },
  { minMonths: 5, rate: 0.2, minimum: 240 },
  { minMonths: 0, rate: 0.15, minimum: 180 },
];

export function tierFor(leaseMonths) {
  const months = Number(leaseMonths) || 0;
  return TIERS.find((t) => months >= t.minMonths) ?? TIERS[TIERS.length - 1];
}

/** The fee in whole dollars for a monthly base rent and lease length. */
export function marketingFee(monthlyRent, leaseMonths) {
  const rent = Math.max(0, Number(monthlyRent) || 0);
  const tier = tierFor(leaseMonths);
  return Math.round(Math.max(rent * tier.rate, tier.minimum));
}
