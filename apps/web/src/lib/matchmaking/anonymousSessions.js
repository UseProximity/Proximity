/*
 * Find Your Place before login: what its routes need for a visitor who has no
 * account yet: the prx_vid device cookie (lib/visitorCookie, shared with the
 * waitlist feature), a soft per-IP limit, and the 30-day cleanup of searches
 * no account ever claimed.
 *
 * The same table still holds the retired matchmaking chat's rows (removed
 * 2026-11-17), so the cleanup blanks those too.
 *
 * Server-only: imports supabase.
 */
import supabase from "@/lib/supabase";

export { readVisitorId, newVisitorId, setVisitorCookie } from "@/lib/visitorCookie";

// Unclaimed sessions older than this are blanked by the purge-accounts cron.
export const ANON_RETENTION_DAYS = 30;

const T = "matchmaking_chat_sessions";

// ── Soft per-IP limit ───────────────────────────────────────────────────────
//
// Sliding window, in memory, on globalThis so dev hot reloads and separately
// bundled routes share one counter. Same caveat as lib/auth/loginThrottle.js: on
// Vercel each instance keeps its own counter and cold starts reset it, so this
// slows abuse down rather than guaranteeing a ceiling.
const ANON_IP_WINDOW_MS = 60 * 60 * 1000;
const MAX_TRACKED_IPS = 10_000;

function ipHits(bucket) {
  if (!globalThis.__prxAnonIpHits) globalThis.__prxAnonIpHits = new Map();
  const all = globalThis.__prxAnonIpHits;
  if (!all.has(bucket)) all.set(bucket, new Map());
  return all.get(bucket);
}

/*
 * Records one use for this IP in `bucket` and reports whether it was over
 * `limit` for the hour. Each bucket has its own count, so Find Your Place's
 * searches, failed searches and page events do not use up each other's budget.
 */
export function ipLimited(ip, { bucket, limit }) {
  if (!ip) return false;
  const now = Date.now();
  const map = ipHits(bucket);
  const recent = (map.get(ip) ?? []).filter((t) => now - t < ANON_IP_WINDOW_MS);
  if (recent.length >= limit) {
    map.set(ip, recent);
    return true;
  }
  recent.push(now);
  map.set(ip, recent);
  if (map.size > MAX_TRACKED_IPS) {
    for (const [key, hits] of map) {
      if (!hits.some((t) => now - t < ANON_IP_WINDOW_MS)) map.delete(key);
      if (map.size <= MAX_TRACKED_IPS) break;
    }
  }
  return false;
}

/*
 * Unclaimed sessions past the claim window are blanked, not deleted: the row
 * keeps its id, created_at and status so the dashboard's signed-out counts and
 * conversion rate stay true for any period, but loses everything the visitor
 * said and the cookie that tied it to a browser. With visitor_id gone it no
 * longer counts toward that device's search cap either, the same as a deletion.
 */
export async function expireAnonymousSessions() {
  const cutoff = new Date(Date.now() - ANON_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const blank = { visitor_id: null, expired_at: new Date().toISOString(), weights: {}, transcript: [], candidates: [], recommendations: [] };
  const expire = (query) => query.is("user_id", null).not("visitor_id", "is", null).lt("created_at", cutoff).select("id");
  // A Find Your Place search keeps an empty _fyp marker, so the dashboard
  // still counts it as a search (not a retired chat) after it is blanked.
  const [searches, chats] = await Promise.all([
    expire(supabase.from(T).update({ ...blank, preferences: { _fyp: {} } }).not("preferences->_fyp", "is", null)),
    expire(supabase.from(T).update({ ...blank, preferences: {} }).is("preferences->_fyp", null)),
  ]);
  if (searches.error) throw searches.error;
  if (chats.error) throw chats.error;
  return (searches.data?.length ?? 0) + (chats.data?.length ?? 0);
}
