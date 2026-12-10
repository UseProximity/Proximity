/*
 * The pages a listing may be synced from (Wyatt, 2026-11-07).
 *
 * Only what a landlord uploaded or gave us counts as a source: the listing's
 * website (listings.source_url and its monitor), the company page it was
 * listed on (index_url) and any unit's own page. A sync may read those pages
 * and other pages on the same sites, including their subdomains
 * (macapartments.com/euclid, euclid.macapartments.com). It reads nothing
 * else: not a building's own site linked from a portal, not a page our
 * source search found, not a link someone typed into a description.
 *
 * A listing portal (Zillow, Apartments.com) is one site for every building
 * on it, so a given portal page only allows pages under its own path.
 */
import supabase from "@/lib/supabase";
import { givenSiteFilter } from "./givenSiteRules.js";

export { onGivenSite, givenSiteFilter, offSiteFileAllowed } from "./givenSiteRules.js";

async function givenFor(listingId) {
  const [{ data: listing }, { data: monitor }, { data: unitPages }] = await Promise.all([
    supabase.from("listings").select("source_url").eq("id", listingId).maybeSingle(),
    supabase.from("listing_source_monitors").select("source_url, index_url").eq("listing_id", listingId).maybeSingle(),
    supabase.from("listing_unit_pages").select("url").eq("listing_id", listingId).is("deleted_at", null),
  ]);
  return { urls: [listing?.source_url, monitor?.source_url, monitor?.index_url, ...(unitPages ?? []).map((p) => p.url)].filter(Boolean), index: monitor?.index_url ?? null };
}

/* Every URL a landlord gave us for this listing. */
export async function givenUrlsFor(listingId) {
  return (await givenFor(listingId)).urls;
}

export async function givenSiteFilterFor(listingId) {
  const { urls, index } = await givenFor(listingId);
  // The company's list page (index_url) is shared by its buildings.
  return givenSiteFilter(urls, { shared: index ? [index] : [] });
}
