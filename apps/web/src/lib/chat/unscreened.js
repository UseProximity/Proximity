/*
 * Conversations that are not screened for contact details or links (Wyatt,
 * 2026-12-10). Phone numbers, email addresses, outside links, social handles,
 * "let's talk elsewhere" and a landlord's application link all go through,
 * with nothing flagged for an admin. In the app the sender still confirms
 * contact details first ("Send anyway?"); by email nothing is cut. Abuse,
 * threats, deposit-scam payment requests and login requests are still refused
 * in the app and cut by email, as in a tour conversation (lib/chat/sendGuards.js).
 *
 * Decided by the landlord on the conversation, not the listing: a student's own
 * sublet on a partner's building (University Square) has the student as the
 * landlord, and stays screened.
 *
 * To lift the screening for every conversation, set UNSCREENED_FOR_EVERYONE to
 * true. Nothing else needs to change.
 */
import supabase from "@/lib/supabase";

const UNSCREENED_FOR_EVERYONE = false;

const UNSCREENED_LANDLORD_IDS = new Set([
  // Clocktower Company: the account that holds all of their listings.
  "ef431326-48f9-4261-834a-cce5d21f9fe8",
]);

export function isUnscreenedLandlord(landlordId) {
  if (UNSCREENED_FOR_EVERYONE) return true;
  return !!landlordId && UNSCREENED_LANDLORD_IDS.has(landlordId);
}

/** A chat_threads row (needs landlord_id). */
export function isUnscreenedThread(thread) {
  return isUnscreenedLandlord(thread?.landlord_id ?? null);
}

/**
 * The first message of a new conversation, before the thread exists. The
 * landlord it will go to is the lease's owner when a lease is named, otherwise
 * the listing's landlords. Every one of them has to be unscreened, and a failed
 * read answers false: the message is then screened as usual.
 */
export async function isUnscreenedNewChat({ listingId, leaseId = null }) {
  if (UNSCREENED_FOR_EVERYONE) return true;
  if (!listingId) return false;
  try {
    if (leaseId) {
      const { data, error } = await supabase.from("unit_leases").select("owner_id").eq("id", leaseId).maybeSingle();
      if (error) return false;
      if (data?.owner_id) return isUnscreenedLandlord(data.owner_id);
    }
    const { data, error } = await supabase.from("listing_landlords").select("user_id").eq("listing_id", listingId);
    if (error || !data?.length) return false;
    return data.every((row) => isUnscreenedLandlord(row.user_id));
  } catch {
    return false;
  }
}
