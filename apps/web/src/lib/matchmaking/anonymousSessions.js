/*
 * Matchmaking before login. Everything the chat route needs to run the Proxy
 * chat for a visitor who has no account yet (Wyatt, 2026-10-20):
 *
 *   - identity: the prx_vid device cookie (lib/visitorCookie, shared with the
 *     waitlist feature);
 *   - the cap: three chats per device, counted on every session ever created
 *     for that cookie (claimed ones included: signing up does not refill it);
 *   - a soft per-IP limit so a script that clears its cookie cannot run up the
 *     ranking bill, sized for a campus network where many students share an IP;
 *   - the lock: a visitor gets to the end of the flow, but no response ever
 *     carries a listing id (picks, or the narrowing state that names the pool)
 *     until the session is claimed by an account.
 *
 * The chat route and its claim step were removed after Find Your Place replaced
 * the chat (2026-11-17). Find Your Place still uses the device cookie, the per-IP
 * limit and the 30-day cleanup below.
 *
 * Server-only: imports supabase.
 */
import supabase from "@/lib/supabase";

export { VISITOR_COOKIE, readVisitorId, newVisitorId, setVisitorCookie } from "@/lib/visitorCookie";

// Three free chats per device. "Start over" counts; resuming does not.
export const ANON_SESSION_CAP = 3;

// Unclaimed sessions older than this are blanked by the purge-accounts cron.
export const ANON_RETENTION_DAYS = 30;

const T = "matchmaking_chat_sessions";

/*
 * Find Your Place searches share this table (marked by preferences._fyp) but
 * are not chats: the mobile app must never resume, claim or write to one, or a
 * web search would turn into a "live chat" there and a later web search would
 * overwrite that conversation. Every chat read goes through this filter.
 */
export const chatsOnly = (query) => query.is("preferences->_fyp", null);
export const isFindYourPlaceRow = (row) => !!row?.preferences?._fyp;

// ── Soft per-IP limit ───────────────────────────────────────────────────────
//
// Sliding window, in memory, on globalThis so dev hot reloads and separately
// bundled routes share one counter. Same caveat as lib/auth/loginThrottle.js: on
// Vercel each instance keeps its own counter and cold starts reset it, so this
// slows abuse down rather than guaranteeing a ceiling. 60 an hour is generous
// for WashU's network, where a whole dorm can sit behind one address.
export const ANON_IP_LIMIT = 60;
const ANON_IP_WINDOW_MS = 60 * 60 * 1000;
const MAX_TRACKED_IPS = 10_000;

function ipHits(bucket = "chat") {
  if (!globalThis.__prxAnonIpHits) globalThis.__prxAnonIpHits = new Map();
  const all = globalThis.__prxAnonIpHits;
  if (!all.has(bucket)) all.set(bucket, new Map());
  return all.get(bucket);
}

/*
 * Records one use for this IP in `bucket` and reports whether it was over
 * `limit` for the hour. Each bucket has its own count, so Find Your Place's
 * searches do not use up the mobile chat's budget (PR 447 review).
 */
export function ipLimited(ip, { bucket = "chat", limit = ANON_IP_LIMIT } = {}) {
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

// Records a chat start for this IP and reports whether it was over the limit.
export const anonIpLimited = (ip) => ipLimited(ip);

// ── Reads ───────────────────────────────────────────────────────────────────

export async function countVisitorSessions(visitorId) {
  const { count } = await chatsOnly(supabase.from(T).select("id", { count: "exact", head: true })).eq("visitor_id", visitorId);
  return count ?? 0;
}

export async function triesLeftFor(visitorId) {
  if (!visitorId) return ANON_SESSION_CAP;
  return Math.max(0, ANON_SESSION_CAP - (await countVisitorSessions(visitorId)));
}

// A visitor may only ever see sessions that are still theirs: created from this
// cookie and not yet claimed by an account. Once claimed, the row belongs to the
// account, even on the device that started it.
export async function visitorSessionById(visitorId, sessionId) {
  const { data } = await chatsOnly(supabase.from(T).select("*"))
    .eq("id", sessionId)
    .eq("visitor_id", visitorId)
    .is("user_id", null)
    .not("status", "eq", "abandoned")
    .maybeSingle();
  return data ?? null;
}

export async function latestVisitorSession(visitorId) {
  const { data } = await chatsOnly(supabase.from(T).select("*"))
    .eq("visitor_id", visitorId)
    .is("user_id", null)
    .not("status", "eq", "abandoned")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ?? null;
}

export function ownsAsVisitor(session, visitorId) {
  return !!visitorId && session?.user_id == null && session?.visitor_id === visitorId;
}

// ── Writes ──────────────────────────────────────────────────────────────────

// "Start over" leaves exactly one live chat per device: the one being created.
export async function abandonUnfinishedVisitorSessions(visitorId) {
  await chatsOnly(supabase.from(T).update({ status: "abandoned" }))
    .eq("visitor_id", visitorId)
    .is("user_id", null)
    .eq("status", "in_progress");
}

/*
 * Unclaimed sessions past the claim window are blanked, not deleted: the row
 * keeps its id, created_at and status so the dashboard's signed-out counts and
 * conversion rate stay true for any period, but loses everything the visitor
 * said and the cookie that tied it to a browser. With visitor_id gone it no
 * longer counts toward that device's chat cap either, the same as a deletion.
 */
export async function expireAnonymousSessions() {
  const cutoff = new Date(Date.now() - ANON_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const blank = { visitor_id: null, expired_at: new Date().toISOString(), weights: {}, transcript: [], candidates: [], recommendations: [] };
  const expire = (query) => query.is("user_id", null).not("visitor_id", "is", null).lt("created_at", cutoff).select("id");
  // A Find Your Place search keeps an empty _fyp marker, so the dashboard
  // still counts it as a search (not a mobile chat) after it is blanked.
  const [searches, chats] = await Promise.all([
    expire(supabase.from(T).update({ ...blank, preferences: { _fyp: {} } }).not("preferences->_fyp", "is", null)),
    expire(chatsOnly(supabase.from(T).update({ ...blank, preferences: {} }))),
  ]);
  if (searches.error) throw searches.error;
  if (chats.error) throw chats.error;
  return (searches.data?.length ?? 0) + (chats.data?.length ?? 0);
}

// The "here are your matches" message embeds its own copy of the picks, and a
// reload renders the cards from it: rewrite the latest one to the fresh set.
export function withLatestRecommendations(transcript, recommendations) {
  if (!Array.isArray(transcript)) return transcript;
  for (let i = transcript.length - 1; i >= 0; i--) {
    if (Array.isArray(transcript[i]?.recommendations) && transcript[i].recommendations.length) {
      return transcript.map((m, idx) => (idx === i ? { ...m, recommendations } : m));
    }
  }
  return transcript;
}

// ── The lock ────────────────────────────────────────────────────────────────
//
// Nothing a visitor's browser receives may name a listing: the listing endpoint
// is public, so an id IS the match. That holds for the whole chat, not just the
// end. Mid-chat, the narrowing state (each tradeoff's kept and dropped listings,
// the pruned and set-aside sets) names the shrinking pool, which after the last
// tradeoff is a superset of the picks. Once the picks exist, only each card's
// intention label survives ("Best value", "Closest to campus"), enough to draw
// the three placeholder cards behind the sign-up wall.
//
// The server never needs these back from the client: handleTurn carries them
// over from the stored session, and a visitor's rewind restores them with
// withHiddenPreferences.

const HIDDEN_PREF_KEYS = [
  "_setAside",
  "_excluded",
  "_narrowed",
  "_autoPruned",
  "_shadowOptIn",
  "_pendingTradeoff",
  "_tradeoffHistory",
  "_relaxPrevSetAside",
  "_usage",
];

export function isLockedStatus(status) {
  return status === "recommendations_ready";
}

function lockRecommendations(recs) {
  return (Array.isArray(recs) ? recs : []).map((r) => ({ intention: r?.intention ?? "Match" }));
}

function lockPreferences(preferences) {
  if (!preferences) return preferences;
  const out = { ...preferences };
  for (const k of HIDDEN_PREF_KEYS) delete out[k];
  // The client only reads how MANY tradeoffs were answered (it stamps each
  // answer bubble with its index for "Edit"), so placeholders keep the count.
  if (Array.isArray(preferences._tradeoffHistory)) out._tradeoffHistory = preferences._tradeoffHistory.map(() => null);
  return out;
}

function lockTranscript(transcript) {
  return (Array.isArray(transcript) ? transcript : []).map((m) =>
    Array.isArray(m?.recommendations) && m.recommendations.length
      ? { ...m, recommendations: lockRecommendations(m.recommendations), locked: true }
      : m
  );
}

// A visitor's preferences as the client sent them, with the hidden keys put
// back from the stored copy (the client only ever held the stripped version).
export function withHiddenPreferences(clientPrefs, storedPrefs) {
  const out = { ...(clientPrefs ?? {}) };
  for (const k of HIDDEN_PREF_KEYS) {
    if (storedPrefs?.[k] !== undefined) out[k] = storedPrefs[k];
    else delete out[k];
  }
  return out;
}

// A whole stored session, as returned by GET.
export function lockSessionForVisitor(session) {
  if (!session) return null;
  // The candidate pool column is never needed client-side, and the cookie value
  // stays out of reach of page scripts (it is HttpOnly for a reason).
  const { candidates, visitor_id, ...rest } = session;
  return {
    ...rest,
    preferences: lockPreferences(rest.preferences),
    recommendations: lockRecommendations(rest.recommendations),
    transcript: lockTranscript(rest.transcript),
    locked: isLockedStatus(session.status),
  };
}

// One turn's response payload, as returned by POST / PATCH.
export function lockTurnForVisitor(payload) {
  if (!payload) return payload;
  return {
    ...payload,
    preferences: lockPreferences(payload.preferences),
    ...("recommendations" in payload ? { recommendations: lockRecommendations(payload.recommendations) } : {}),
    draft: null,
    locked: isLockedStatus(payload.status),
  };
}
