/*
 * The daily student check-in send (/api/cron/student-checkin). Who qualifies
 * and what they get is in ./content.js; this file reads the database, sends,
 * and records every step.
 *
 * Never twice: before an email goes out, the student is claimed with a row in
 * student_checkin_sends. Its unique indexes (one per account, one per address)
 * make a second claim fail, so two overlapping runs cannot both send. The row
 * then becomes 'sent' or 'failed'. A failed row does not block a later try,
 * because that person never got the email.
 *
 * Pause it without a deploy by setting STUDENT_CHECKIN_PAUSED=1 in Vercel.
 */
import supabase from "@/lib/supabase";
import { getBaseUrl, sendStudentCheckinEmail } from "@/lib/email";
import { emailFooter, emailFooterText } from "@/lib/emailFooter";
import { unsubscribeHeaders, unsubscribePageUrl, unsubscribedAmong } from "@/lib/massEmail/unsubscribe";
import {
  buildCheckinEmail,
  DAILY_CAP,
  MAX_QUIET_DAYS,
  MIN_QUIET_DAYS,
  RECENT_EMAIL_DAYS,
  selectRecipients,
} from "@/lib/studentCheckin/content";

const DAY = 86400000;
const FOOTER_REASON = "You are getting this because you have a Proximity account.";
const MAILBOX = "info@useproximity.org";

export const checkinPaused = () => process.env.STUDENT_CHECKIN_PAUSED === "1";

async function fetchAll(build, pageSize = 1000) {
  const rows = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await build().range(from, from + pageSize - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < pageSize) return rows;
  }
}

// Everyone who must not get it again: every claim that did not fail.
async function alreadySentSet() {
  const rows = await fetchAll(() => supabase.from("student_checkin_sends").select("user_id, email").neq("status", "failed"));
  const set = new Set();
  for (const r of rows) {
    if (r.email) set.add(String(r.email).toLowerCase());
    if (r.user_id) set.add(r.user_id);
  }
  return set;
}

// Addresses Proximity emailed in the last RECENT_EMAIL_DAYS days. The RPC
// matches case-insensitively, since sent_emails keeps the case it sent with.
async function emailedRecentlySet(emails, now) {
  const since = new Date(now.getTime() - RECENT_EMAIL_DAYS * DAY).toISOString();
  const set = new Set();
  for (let i = 0; i < emails.length; i += 500) {
    const { data, error } = await supabase.rpc("student_checkin_emailed_since", { emails: emails.slice(i, i + 500), since });
    if (error) throw error;
    for (const r of data ?? []) set.add(String(r.email).toLowerCase());
  }
  return set;
}

// Addresses that hard-bounced or marked a Proximity email as spam: the same
// list mass email skips. Stored lower-cased.
async function suppressedAmong(db, emails) {
  const { data, error } = await db.from("email_suppressions").select("email").in("email", emails);
  if (error) throw error;
  return (data ?? []).map((r) => String(r.email).toLowerCase());
}

// Runs a lookup over the addresses in chunks, so a long list never turns into
// one URL too long for the API gateway.
async function inChunks(emails, lookup, size = 200) {
  const out = new Set();
  for (let i = 0; i < emails.length; i += size) {
    for (const e of await lookup(supabase, emails.slice(i, i + size))) out.add(e);
  }
  return out;
}

// Pick today's recipients. Shared by the send and the dry run.
export async function planCheckins({ now = new Date(), cap = DAILY_CAP } = {}) {
  const { data: candidates, error } = await supabase.rpc("student_checkin_candidates", {
    min_days: MIN_QUIET_DAYS,
    max_days: MAX_QUIET_DAYS,
  });
  if (error) throw error;
  const emails = [...new Set((candidates ?? []).map((c) => String(c.email ?? "").trim().toLowerCase()).filter(Boolean))];
  const [alreadySent, unsubscribed, suppressed, emailedRecently] = await Promise.all([
    alreadySentSet(),
    inChunks(emails, unsubscribedAmong),
    inChunks(emails, suppressedAmong),
    emailedRecentlySet(emails, now),
  ]);
  const { picked, skipped } = selectRecipients(candidates ?? [], { alreadySent, unsubscribed, suppressed, emailedRecently, now, cap });
  const baseUrl = getBaseUrl();
  return {
    candidates: (candidates ?? []).length,
    skipped,
    emails: picked.map((c) => ({ candidate: c, ...buildCheckinEmail(c, { baseUrl, now }) })),
  };
}

/*
 * Send today's check-ins. Returns the stats that go in the run log. A dry run
 * claims nothing and sends nothing.
 */
export async function runCheckins({ dryRun = false, now = new Date(), runId = null } = {}) {
  const plan = await planCheckins({ now });
  const stats = { candidates: plan.candidates, skipped: plan.skipped, picked: plan.emails.length, sent: 0, failed: 0, lost_claim: 0, A: 0, B: 0 };
  if (dryRun) return { stats, plan };

  const baseUrl = getBaseUrl();
  for (const e of plan.emails) {
    const c = e.candidate;
    const { data: claim, error: claimError } = await supabase
      .from("student_checkin_sends")
      .insert({ user_id: c.user_id, email: c.email, version: e.version, subject: e.subject, listings: e.listings, status: "claimed", run_id: runId })
      .select("id")
      .single();
    if (claimError) {
      // 23505: someone else claimed this person first. Never send.
      if (claimError.code === "23505") { stats.lost_claim += 1; continue; }
      throw claimError;
    }

    const unsubscribeUrl = unsubscribePageUrl(c.email, baseUrl);
    try {
      const out = await sendStudentCheckinEmail({
        to: c.email,
        subject: e.subject,
        html: e.html + emailFooter({ reason: FOOTER_REASON, unsubscribeUrl }),
        text: `${e.text}\n\n${emailFooterText({ reason: FOOTER_REASON, unsubscribeUrl })}`,
        headers: unsubscribeHeaders(c.email, baseUrl, MAILBOX),
        userId: c.user_id,
      });
      await supabase
        .from("student_checkin_sends")
        .update({ status: "sent", sent_at: new Date().toISOString(), detail: out.suppressed ? "suppressed (not production)" : out.provider })
        .eq("id", claim.id);
      stats.sent += 1;
      stats[e.version] += 1;
    } catch (err) {
      console.error(`[student-checkin] send failed for ${c.user_id}:`, err?.message ?? err);
      await supabase
        .from("student_checkin_sends")
        .update({ status: "failed", detail: String(err?.message ?? err).slice(0, 500) })
        .eq("id", claim.id);
      stats.failed += 1;
    }
    // A short gap, so a batch does not arrive as one burst.
    await new Promise((r) => setTimeout(r, 1500));
  }
  return { stats, plan };
}

export async function logRun({ kind, startedAt, ok, dryRun = false, stats = {}, error = null }) {
  const { data, error: logError } = await supabase
    .from("student_checkin_runs")
    .insert({ kind, started_at: startedAt.toISOString(), finished_at: new Date().toISOString(), ok, dry_run: dryRun, stats, error })
    .select("id")
    .single();
  if (logError) console.error("[student-checkin] run log insert failed:", logError.message);
  return data?.id ?? null;
}
