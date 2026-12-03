/*
 * Proxy threads (PRD v3, milestone 2).
 *
 * A Proxy thread is a chat_threads row of type 'proxy': one per listing per
 * person, where the person is a signed-in student (interested_user_id) or a
 * signed-out visitor (visitor_id, the prx_vid cookie). No landlord is ever a
 * participant. Proxy's own messages come from the Proxy system user.
 *
 * The inbox RPC lists 'direct' threads only, so these never appear in anyone's
 * Messages page; the listing page opens them.
 *
 * Signing in claims a visitor's threads: each one is moved onto the account,
 * and where the account already has a Proxy thread for that listing the
 * visitor's messages are merged into it, in order (Wyatt, 2026-10-26).
 *
 * Server-only: uses the service-role client.
 */
import supabase from "@/lib/supabase";
import { answeringAboutLandlord, landlordSwitchLine } from "@/lib/listings/leaseSummary";
import { landlordIdentity } from "@/lib/listings/getListing";
import { isLiveLease, isPublished } from "@/lib/listings/unitAvailability";

export const PROXY_USER_ID = "00000000-0000-0000-0000-000000000010";

const fail = (where, error) => new Error(`${where}: ${error.message}`);

let _typeId = null;
export async function proxyThreadTypeId() {
  if (_typeId) return _typeId;
  const { data, error } = await supabase.from("thread_types").select("id").eq("name", "proxy").maybeSingle();
  if (error) throw fail("thread type", error);
  if (!data) throw new Error("the proxy thread type is missing: run migration 202610270002");
  _typeId = data.id;
  return _typeId;
}

const THREAD_COLS = "id, listing_id, interested_user_id, visitor_id, lease_id, subject, notify_email, proxy_state, created_at, updated_at, deleted_at";

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/*
 * A Proxy thread by id, or null. Only Proxy threads: every caller is a Proxy
 * route or Proxy's email reply, and a student's direct chat with a landlord
 * must never be read, written or switched onto another lease through them
 * (PR #493 review; Wyatt, 2026-12-02).
 */
export async function getThread(threadId) {
  // Not an id at all: no such thread (the database would refuse the query).
  if (!UUID_RE.test(String(threadId ?? ""))) return null;
  const typeId = await proxyThreadTypeId();
  const { data, error } = await supabase
    .from("chat_threads").select(THREAD_COLS).eq("id", threadId).eq("thread_type_id", typeId).is("deleted_at", null).maybeSingle();
  if (error) throw fail("thread", error);
  return data ?? null;
}

export async function findProxyThread({ listingId, userId = null, visitorId = null }) {
  const typeId = await proxyThreadTypeId();
  let q = supabase.from("chat_threads").select(THREAD_COLS)
    .eq("thread_type_id", typeId).eq("listing_id", listingId).is("deleted_at", null);
  if (userId) q = q.eq("interested_user_id", userId);
  else if (visitorId) q = q.eq("visitor_id", visitorId).is("interested_user_id", null);
  else return null;
  const { data, error } = await q.order("created_at", { ascending: true }).limit(1).maybeSingle();
  if (error) throw fail("thread lookup", error);
  return data ?? null;
}

export async function getOrCreateProxyThread({ listingId, userId = null, visitorId = null, leaseId = null }) {
  const existing = await findProxyThread({ listingId, userId, visitorId });
  if (existing) {
    /*
     * Reopening keeps the lease the student last picked (Wyatt, 2026-12-02):
     * the page's default pick never overwrites it. Only a thread with no
     * lease yet takes the one it was opened with. A real switch goes
     * through switchProxyLease, which says so in the chat.
     */
    if (leaseId && !existing.lease_id) {
      await supabase.from("chat_threads").update({ lease_id: leaseId }).eq("id", existing.id);
      existing.lease_id = leaseId;
    }
    return { thread: existing, created: false };
  }
  const typeId = await proxyThreadTypeId();
  const { data: listing } = await supabase.from("listings").select("title, address").eq("id", listingId).maybeSingle();
  const subject = listing?.title?.trim() || listing?.address?.trim() || "Listing questions";
  const { data: thread, error } = await supabase
    .from("chat_threads")
    .insert({
      thread_type_id: typeId, listing_id: listingId, interested_user_id: userId, visitor_id: userId ? null : visitorId,
      lease_id: leaseId, subject,
    })
    .select(THREAD_COLS).single();
  if (error) {
    // Two panels opened the thread at once: the index kept the first, use it.
    if (error.code === "23505") {
      const winner = await findProxyThread({ listingId, userId, visitorId });
      if (winner) return { thread: winner, created: false };
    }
    throw fail("thread create", error);
  }
  const participants = [{ thread_id: thread.id, user_id: PROXY_USER_ID }];
  if (userId) participants.push({ thread_id: thread.id, user_id: userId });
  await supabase.from("chat_participants").upsert(participants, { onConflict: "thread_id,user_id", ignoreDuplicates: true });
  return { thread, created: true };
}

/* Who may read or write a Proxy thread: its student, or its visitor cookie. */
export function canAccessThread(thread, { userId = null, visitorId = null } = {}) {
  if (!thread) return false;
  if (thread.interested_user_id) return !!userId && thread.interested_user_id === userId;
  return !!visitorId && thread.visitor_id === visitorId;
}

export const MESSAGE_COLS = "id, thread_id, sender_id, body, message_type, metadata, created_at";

export async function listMessages(threadId, { limit = 200 } = {}) {
  const { data, error } = await supabase
    .from("chat_messages").select(MESSAGE_COLS).eq("thread_id", threadId).is("deleted_at", null)
    .order("created_at", { ascending: true }).limit(limit);
  if (error) throw fail("messages", error);
  return data ?? [];
}

export async function postMessage({ threadId, listingId, senderId = null, body, type = "text", metadata = {} }) {
  const { data, error } = await supabase
    .from("chat_messages")
    .insert({ thread_id: threadId, listing_id: listingId, sender_id: senderId, body, message_type: type, metadata })
    .select(MESSAGE_COLS).single();
  if (error) throw fail("message write", error);
  return data;
}

export async function postProxyMessage({ threadId, listingId, body, type = "proxy_answer", metadata = {} }) {
  return postMessage({ threadId, listingId, senderId: PROXY_USER_ID, body, type, metadata });
}

/*
 * The student picked a different lease mid-conversation (Wyatt, 2026-12-02).
 * Contact is per landlord, so what counts is whose lease it is. The thread
 * moves onto the new lease either way, so everything that reads the thread's
 * lease (Proxy, a landlord's emailed reply, tours) follows. When it is another
 * landlord's and the student has already sent a message, a line goes into the
 * conversation, "Now answering about Chloe's sublease · 2 bed · ...", so it is
 * always clear whose leases the answers below it are about. It stays where
 * the switch happened, so scrolling back shows it.
 *
 * PR #493 review (Wyatt, 2026-12-02):
 *   - only a lease a student could pick: live (isLiveLease) on a published
 *     unit of this listing. Anything else throws with status 400.
 *   - a thread with no lease before takes this one quietly: nobody was
 *     switched away from.
 *   - the move only happens if the thread is still on the lease it was on
 *     when this started, so two switches at once (a pick and a message sent
 *     straight after) post one line, not two.
 *
 * Returns the line's message row, or null (same landlord, nothing changed,
 * no lease before, the student had not sent anything yet, or another request
 * made the same switch first).
 */
const SWITCH_LEASE_COLS = "id, owner_id, contact_email, contact_name, sublease, is_active, unavailable, published_at, unit:listing_units!unit_id(listing_id, published_at, deleted_at), owner:users!owner_id(name)";

const notOnListing = () => {
  const err = new Error("lease is not on this listing");
  err.status = 400;
  return err;
};

export async function switchProxyLease({ thread, leaseId }) {
  if (!leaseId || thread.lease_id === leaseId) return null;
  const [{ data: lease, error }, { data: listing }] = await Promise.all([
    supabase.from("unit_leases").select(SWITCH_LEASE_COLS).eq("id", leaseId).is("deleted_at", null).maybeSingle(),
    supabase.from("listings").select("contact_email").eq("id", thread.listing_id).maybeSingle(),
  ]);
  if (error) throw fail("lease lookup", error);
  if (!lease || lease.unit?.listing_id !== thread.listing_id || lease.unit.deleted_at || !isPublished(lease.unit) || !isLiveLease(lease)) {
    throw notOnListing();
  }
  const before = thread.lease_id ?? null;
  const previous = before
    ? (await supabase.from("unit_leases").select(SWITCH_LEASE_COLS).eq("id", before).maybeSingle()).data
    : null;

  let move = supabase.from("chat_threads").update({ lease_id: leaseId }).eq("id", thread.id);
  move = before ? move.eq("lease_id", before) : move.is("lease_id", null);
  const { data: moved, error: updateError } = await move.select("id");
  if (updateError) throw fail("lease switch", updateError);
  if (!moved?.length) {
    // Another request moved it first and said so if there was anything to say.
    const { data: now } = await supabase.from("chat_threads").select("lease_id").eq("id", thread.id).maybeSingle();
    thread.lease_id = now?.lease_id ?? thread.lease_id;
    return null;
  }
  thread.lease_id = leaseId;

  if (!before) return null;
  const who = landlordIdentity(lease, listing);
  if (previous && landlordIdentity(previous, listing) === who) return null;
  // Only once the student has said something: before that there is nothing
  // above the line to set apart (Wyatt, 2026-12-02). A signed-out visitor's
  // messages have no sender.
  const { count } = await supabase
    .from("chat_messages")
    .select("id", { count: "exact", head: true })
    .eq("thread_id", thread.id)
    .is("deleted_at", null)
    .or(`sender_id.is.null,sender_id.neq.${PROXY_USER_ID}`);
  if (!count) return null;

  // Everything they offer here, for the line: "Now answering about Chloe's
  // sublease · 2 bed · 4, 6 months · ...".
  const { data: rows } = await supabase
    .from("unit_leases")
    .select("id, owner_id, contact_email, sublease, rent, rent_is_per_person, lease_term_months, available_from, is_active, unavailable, published_at, unit:listing_units!inner(listing_id, bedrooms, published_at, deleted_at)")
    .eq("unit.listing_id", thread.listing_id)
    .is("deleted_at", null);
  const theirs = (rows ?? []).filter(
    (r) => isLiveLease(r) && !r.unit?.deleted_at && isPublished(r.unit) && landlordIdentity(r, listing) === who
  );
  const name = lease.owner?.name ?? lease.contact_name ?? null;
  const line =
    answeringAboutLandlord(name, theirs.map((r) => ({ lease: r, beds: r.unit?.bedrooms ?? null }))) ??
    landlordSwitchLine(name, theirs.length ? theirs : [lease]);
  return postProxyMessage({
    threadId: thread.id,
    listingId: thread.listing_id,
    body: line.slice(0, 500),
    type: "proxy_note",
    metadata: { leaseSwitch: true, leaseId },
  });
}

export async function updateProxyState(threadId, patch) {
  const { data } = await supabase.from("chat_threads").select("proxy_state").eq("id", threadId).maybeSingle();
  const next = { ...(data?.proxy_state ?? {}), ...patch };
  await supabase.from("chat_threads").update({ proxy_state: next }).eq("id", threadId);
  return next;
}

export async function markRead(threadId, userId) {
  if (!userId) return;
  await supabase.from("chat_participants").update({ last_read_at: new Date().toISOString() })
    .eq("thread_id", threadId).eq("user_id", userId);
}

/*
 * The shape the browser gets. Proxy's messages carry their type and the facts
 * they drew on; a student's own messages are "mine".
 */
export function shapeMessage(m, { userId = null } = {}) {
  const fromProxy = m.sender_id === PROXY_USER_ID;
  return {
    id: m.id,
    body: m.body,
    type: m.message_type,
    fromProxy,
    isMine: !fromProxy && (userId ? m.sender_id === userId : m.sender_id === null),
    createdAt: m.created_at,
    factKeys: m.metadata?.factKeys ?? [],
    updatedAt: m.metadata?.updatedAt ?? null,
    questionIds: m.metadata?.questionIds ?? [],
    questionId: m.metadata?.questionId ?? null,
    clarifier: !!m.metadata?.clarifier,
    // A "Now answering about ..." line, drawn as a divider, not a bubble.
    leaseSwitch: !!m.metadata?.leaseSwitch,
    // A button under the message (a Proxy note pointing to the direct chat).
    link: m.metadata?.link?.href && String(m.metadata.link.href).startsWith("/") ? { href: m.metadata.link.href, label: String(m.metadata.link.label ?? "Open").slice(0, 60) } : null,
  };
}

/*
 * The student's Proxy conversations, shaped like inbox rows so the Messages
 * overlay can list them on their own tab (Wyatt, 2026-10-27). One row per
 * listing; the other party is always Proxy.
 */
const isLeaseSwitch = (m) => !!m?.metadata?.leaseSwitch;

export async function listProxyInbox(userId) {
  if (!userId) return [];
  const typeId = await proxyThreadTypeId();
  const { data: threads, error } = await supabase.from("chat_threads")
    .select("id, listing_id, lease_id, updated_at, listings!listing_id(id, title, address, min_rent, max_rent, listing_images(url, sort_order))")
    .eq("thread_type_id", typeId).eq("interested_user_id", userId).is("deleted_at", null)
    .order("updated_at", { ascending: false }).limit(50);
  if (error) throw fail("proxy inbox", error);
  const out = [];
  for (const t of threads ?? []) {
    const [{ data: recent }, { data: part }, { data: tour }] = await Promise.all([
      supabase.from("chat_messages").select("body, message_type, metadata, created_at, sender_id").eq("thread_id", t.id).is("deleted_at", null).order("created_at", { ascending: false }).limit(20),
      supabase.from("chat_participants").select("last_read_at").eq("thread_id", t.id).eq("user_id", userId).maybeSingle(),
      supabase.from("tour_requests").select("status, confirmed_slot").eq("listing_id", t.listing_id).eq("student_id", userId).in("status", ["requested", "proposed", "confirmed"]).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
    /*
     * A "Now answering about ..." line is the student's own doing: it is
     * never the preview and never unread (PR #493 review, Wyatt 2026-12-02).
     */
    const last = (recent ?? []).find((m) => !isLeaseSwitch(m));
    if (!last) continue;
    let unread = 0;
    if (!part?.last_read_at || new Date(last.created_at) > new Date(part.last_read_at)) {
      let q = supabase.from("chat_messages").select("metadata").eq("thread_id", t.id).is("deleted_at", null).neq("sender_id", userId);
      if (part?.last_read_at) q = q.gt("created_at", part.last_read_at);
      const { data: fresh } = await q.limit(500);
      unread = (fresh ?? []).filter((m) => !isLeaseSwitch(m)).length;
    }
    const images = (t.listings?.listing_images ?? []).slice().sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
    out.push({
      kind: "proxy", threadId: t.id, subject: null, updatedAt: t.updated_at,
      listingId: t.listing_id, leaseId: t.lease_id, listingTitle: t.listings?.title ?? null, listingAddress: t.listings?.address ?? null,
      listingImage: images[0]?.url ?? null, listingMinRent: t.listings?.min_rent ?? null, listingMaxRent: t.listings?.max_rent ?? null,
      listings: [], listingCount: 1, isInterestedUser: true,
      otherUserId: PROXY_USER_ID, otherUserName: "Proxy", otherUserImage: null, otherUserLastReadAt: null,
      lastMessageBody: last.body, lastMessageType: last.message_type, lastMessageAt: last.created_at, lastMessageMine: last.sender_id === userId,
      unreadCount: unread, hasUnread: unread > 0,
      tour: tour ? { status: tour.status, confirmedSlot: tour.confirmed_slot } : null,
    });
  }
  return out;
}

/*
 * Signing in: every Proxy thread on this visitor cookie moves onto the
 * account. Where the account already has one for the same listing, the
 * visitor's messages, question waiters and logs are moved into it and the
 * visitor thread is soft-deleted. Returns how many threads were claimed.
 */
export async function claimVisitorThreads({ visitorId, userId }) {
  if (!visitorId || !userId) return 0;
  const typeId = await proxyThreadTypeId();
  const { data: mine, error } = await supabase
    .from("chat_threads").select(THREAD_COLS).eq("thread_type_id", typeId)
    .eq("visitor_id", visitorId).is("interested_user_id", null).is("deleted_at", null);
  if (error) throw fail("claim lookup", error);
  return claimThreads({ userId, threads: mine ?? [] });
}

/*
 * Logging in with a verified email claims every visitor thread that gave
 * that email (Wyatt, 2026-10-27), from any device. Where the account
 * already has a thread for the listing, the visitor's messages join it.
 */
export async function claimThreadsByEmail({ userId }) {
  if (!userId) return 0;
  const { data: u } = await supabase.from("users").select("email, email_verified").eq("id", userId).maybeSingle();
  if (!u?.email || !u.email_verified) return 0;
  const typeId = await proxyThreadTypeId();
  const { data: mine, error } = await supabase
    .from("chat_threads").select(THREAD_COLS).eq("thread_type_id", typeId)
    .ilike("notify_email", u.email.replace(/[\\%_]/g, "\\$&")).is("interested_user_id", null).is("deleted_at", null);
  if (error) throw fail("claim by email", error);
  return claimThreads({ userId, threads: mine ?? [] });
}

async function claimThreads({ userId, threads }) {
  let claimed = 0;
  for (const t of threads) {
    const existing = await findProxyThread({ listingId: t.listing_id, userId });
    if (existing && existing.id !== t.id) {
      await supabase.from("chat_messages").update({ thread_id: existing.id }).eq("thread_id", t.id);
      await supabase.from("listing_question_waiters").update({ thread_id: existing.id, user_id: userId }).eq("thread_id", t.id);
      await supabase.from("listing_agent_questions").update({ thread_id: existing.id, user_id: userId }).eq("thread_id", t.id);
      await supabase.from("chat_threads").update({ deleted_at: new Date().toISOString() }).eq("id", t.id);
      if (!existing.lease_id && t.lease_id) await supabase.from("chat_threads").update({ lease_id: t.lease_id }).eq("id", existing.id);
      await releaseHeld({ threadId: existing.id, listingId: t.listing_id });
    } else {
      const state = { ...(t.proxy_state ?? {}) };
      delete state.heldForAccount;
      await supabase.from("chat_threads").update({ interested_user_id: userId, visitor_id: null, notify_email: null, proxy_state: state }).eq("id", t.id);
      await supabase.from("chat_participants").upsert({ thread_id: t.id, user_id: userId }, { onConflict: "thread_id,user_id", ignoreDuplicates: true });
      await supabase.from("chat_messages").update({ sender_id: userId }).eq("thread_id", t.id).is("sender_id", null);
      await supabase.from("listing_question_waiters").update({ user_id: userId }).eq("thread_id", t.id);
      await supabase.from("listing_agent_questions").update({ user_id: userId }).eq("thread_id", t.id);
      await releaseHeld({ threadId: t.id, listingId: t.listing_id });
    }
    claimed++;
  }
  return claimed;
}

/*
 * Answers (and landlord questions back) that waited for this login are
 * posted now, with the usual email.
 */
async function releaseHeld({ threadId, listingId }) {
  const { data: waits } = await supabase.from("listing_question_waiters").select("id, question_id").eq("thread_id", threadId).is("relayed_at", null);
  if (!waits?.length) return;
  const ids = waits.map((w) => w.question_id);
  const { data: qs } = await supabase.from("listing_questions").select("id, status, answer, pending_clarifier, question").in("id", ids);
  const { proxyAsksClarifier, proxyRelays } = await import("./questions");
  const { notifyStudentThread } = await import("./notify");
  const now = new Date().toISOString();
  let posted = false;
  for (const q of qs ?? []) {
    if (q.status === "answered" && q.answer) {
      await postProxyMessage({ threadId, listingId, type: "proxy_relay", body: await proxyRelays({ question: q.question, answer: q.answer, listingId }), metadata: { questionId: q.id } });
      await supabase.from("listing_question_waiters").update({ relayed_at: now }).eq("thread_id", threadId).eq("question_id", q.id);
      posted = true;
    } else if (q.status === "open" && q.pending_clarifier) {
      const { data: last } = await supabase.from("listing_question_messages").select("body").eq("question_id", q.id).eq("sender", "landlord").order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (last?.body) {
        const asked = await proxyAsksClarifier({ question: q.question, clarifier: last.body, listingId });
        await postProxyMessage({ threadId, listingId, type: "proxy_relay", body: asked, metadata: { questionId: q.id, clarifier: true, landlordAsked: last.body } });
        posted = true;
      }
    }
  }
  if (posted) await notifyStudentThread({ threadId, kind: "proxy_relay", quietMs: 0 }).catch(() => {});
  await supabase.from("chat_threads").update({ proxy_state: {} }).eq("id", threadId).is("proxy_state", null);
}
