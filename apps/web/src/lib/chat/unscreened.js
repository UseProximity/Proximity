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

/**
 * A chat_threads row (needs landlord_id). No row is never unscreened, even
 * with UNSCREENED_FOR_EVERYONE on: a thread that could not be read keeps the
 * checks that wait for a retry.
 */
export function isUnscreenedThread(thread) {
  if (!thread) return false;
  return isUnscreenedLandlord(thread.landlord_id ?? null);
}

/**
 * The first message of a new conversation, before the thread exists. Works out
 * the landlord the way fn_chat_resolve_landlord will: the named lease's owner
 * when the lease is live and on this listing, otherwise the listing's primary
 * landlord (fn_chat_primary_landlord_id). A lease from another listing is
 * ignored there, so it is ignored here too. Any doubt or failed read answers
 * false, and the message is screened as usual.
 */
export async function isUnscreenedNewChat({ listingId, leaseId = null }) {
  if (UNSCREENED_FOR_EVERYONE) return true;
  if (!listingId) return false;
  try {
    if (leaseId) {
      const { data, error } = await supabase
        .from("unit_leases")
        .select("owner_id, listing_units!inner(listing_id)")
        .eq("id", leaseId)
        .eq("listing_units.listing_id", listingId)
        .is("deleted_at", null)
        .maybeSingle();
      if (error) return false;
      // The thread goes to this owner, or (if the database turns the owner
      // down) to the primary landlord. Only an unscreened owner can be sure.
      if (data?.owner_id) return isUnscreenedLandlord(data.owner_id);
    }
    const { data: primaryId, error } = await supabase.rpc("fn_chat_primary_landlord_id", { p_listing_id: listingId });
    if (error) return false;
    return isUnscreenedLandlord(primaryId ?? null);
  } catch {
    return false;
  }
}
