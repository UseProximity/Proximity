/*
 * The detail lines under a student's message in a landlord email
 * (lib/inquiryEmail.js): which unit they are asking about and who they are,
 * as "WashU student, class of 2028". Never their email or phone.
 *
 * Every lookup is best effort: a failure leaves the line out rather than
 * holding up the email.
 */
import supabase from "@/lib/supabase";
import { studentLine, unitLabel } from "@/lib/inquiryEmail";
import { landlordSummary, leaseTermsPhrase } from "@/lib/listings/leaseSummary";
import { landlordIdentity } from "@/lib/listings/getListing";
import { isLiveLease, isPublished } from "@/lib/listings/unitAvailability";

const LEASE_FIELDS = "rent, rent_is_per_person, description, sublease, lease_term_months, available_from, unit:listing_units!unit_id(name, unit_number, bedrooms, area)";

const OFFERING_FIELDS = "id, owner_id, contact_email, rent, rent_is_per_person, sublease, lease_term_months, available_from, is_active, unavailable, published_at, unit:listing_units!inner(listing_id, bedrooms, published_at, deleted_at)";

/**
 * For each lease id, everything its landlord offers on the same listing, as
 * { lease, beds } (Wyatt, 2026-12-02: Contact is per landlord, so a
 * conversation is about all of them). Live, published leases only, plus the
 * lease itself. Best effort: a failed lookup gives an empty map.
 */
export async function landlordOfferingsFor(leaseIds) {
  const ids = [...new Set((leaseIds ?? []).filter(Boolean))];
  const out = new Map();
  if (!ids.length) return out;
  try {
    const { data: picked, error } = await supabase.from("unit_leases").select(OFFERING_FIELDS).in("id", ids);
    if (error) throw error;
    const listingIds = [...new Set((picked ?? []).map((l) => l.unit?.listing_id).filter(Boolean))];
    if (!listingIds.length) return out;
    const [{ data: listings }, { data: live }] = await Promise.all([
      supabase.from("listings").select("id, contact_email").in("id", listingIds),
      supabase
        .from("unit_leases")
        .select(OFFERING_FIELDS)
        .in("unit.listing_id", listingIds)
        .is("deleted_at", null),
    ]);
    const listingById = new Map((listings ?? []).map((l) => [l.id, l]));
    for (const lease of picked ?? []) {
      const listingId = lease.unit?.listing_id;
      const listing = listingById.get(listingId);
      const who = landlordIdentity(lease, listing);
      // What the listing page lists: live leases on published units.
      const theirs = (live ?? []).filter(
        (l) => l.unit?.listing_id === listingId && isLiveLease(l) && !l.unit?.deleted_at && isPublished(l.unit) && landlordIdentity(l, listing) === who
      );
      const list = theirs.some((l) => l.id === lease.id) ? theirs : [lease, ...theirs];
      out.set(lease.id, list.map((l) => ({ lease: l, beds: l.unit?.bedrooms ?? null })));
    }
  } catch (err) {
    console.error("inquiryDetails: landlord offerings lookup failed:", err?.message ?? err);
  }
  return out;
}

/**
 * The "Interested in" line for a unit_leases id, or null. A landlord with one
 * lease here gets it in full ("2 bed, Apt 304, $1,850/month, 12 month lease");
 * one with several gets what they offer, as the student saw it beside Contact
 * ("2 leases · 2, 3 bed · 12 months"), Wyatt 2026-12-02.
 *
 * `wholeLandlord: false` always names the one lease: a tour is of that unit,
 * not everything its landlord has (PR #493 review).
 */
export async function unitLine(leaseId, { wholeLandlord = true } = {}) {
  if (!leaseId) return null;
  const [{ data, error }, offerings] = await Promise.all([
    supabase.from("unit_leases").select(LEASE_FIELDS).eq("id", leaseId).maybeSingle(),
    wholeLandlord ? landlordOfferingsFor([leaseId]) : new Map(),
  ]);
  if (error) console.error("inquiryDetails: lease lookup failed:", error);
  const theirs = offerings.get(leaseId) ?? [];
  const label = theirs.length > 1
    ? landlordSummary(theirs)
    : [unitLabel(data), leaseTermsPhrase(data)].filter(Boolean).join(", ");
  return label ? `Interested in: ${label}` : null;
}

/** "WashU student, class of 2028" for a user id, or "Student". */
export async function studentDetailLine(userId) {
  if (!userId) return "Student";
  const { data, error } = await supabase
    .from("users")
    .select("graduation_year, school:schools!school_id(short_name, name)")
    .eq("id", userId)
    .maybeSingle();
  if (error) console.error("inquiryDetails: student lookup failed:", error);
  return studentLine({ school: data?.school?.short_name || data?.school?.name, graduationYear: data?.graduation_year });
}

/**
 * Details for a chat alert to the landlord side: the conversation's unit and
 * the student, plus the recipient's first name for stripping "Hi <name>,".
 */
export async function chatInquiryDetails({ threadId, recipientId }) {
  try {
    const [{ data: thread }, { data: owner }] = await Promise.all([
      supabase.from("chat_threads").select("lease_id, interested_user_id").eq("id", threadId).maybeSingle(),
      supabase.from("users").select("name").eq("id", recipientId).maybeSingle(),
    ]);
    const [unit, student] = await Promise.all([unitLine(thread?.lease_id), studentDetailLine(thread?.interested_user_id)]);
    return {
      details: [unit, student].filter(Boolean),
      ownerFirst: String(owner?.name ?? "").trim().split(/\s+/)[0] || null,
    };
  } catch (err) {
    console.error("inquiryDetails: chat details failed:", err);
    return { details: [], ownerFirst: null };
  }
}
