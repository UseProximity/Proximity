/*
 * Daily health check for the student check-in email
 * (/api/cron/student-checkin-health). Emails info@useproximity.org when
 * something is wrong, and stays quiet when all is well. Problems it looks for:
 *
 *   - the send job has not finished a run in the last 26 hours (it runs daily),
 *     or its newest run failed
 *   - a send failed in the last 24 hours
 *   - a person was claimed but never marked sent or failed (a run died mid-send)
 *   - bounces or spam complaints: any complaint in the last 7 days, or a bounce
 *     rate over 5% once there are at least 10 sends to judge by
 *
 * While STUDENT_CHECKIN_PAUSED=1 the "has not run" check is skipped and the
 * email says the job is paused.
 */
import supabase from "@/lib/supabase";
import { escapeHtml } from "@/lib/escapeHtml";
import { sendTeamEmail, getBaseUrl } from "@/lib/email";
import { checkinPaused } from "@/lib/studentCheckin/run";

const HOUR = 3600000;
const DAY = 24 * HOUR;
export const HEALTH_TO = "info@useproximity.org";

export async function checkHealth({ now = new Date() } = {}) {
  const problems = [];
  const facts = {};
  const paused = checkinPaused();

  const { data: runs, error: runsError } = await supabase
    .from("student_checkin_runs")
    .select("started_at, ok, error, stats, dry_run")
    .eq("kind", "send")
    .eq("dry_run", false)
    .order("started_at", { ascending: false })
    .limit(1);
  if (runsError) throw runsError;
  const last = runs?.[0] ?? null;
  facts.lastRun = last?.started_at ?? null;
  if (!paused) {
    if (!last) problems.push("The send job has never run.");
    else if (now - new Date(last.started_at) > 26 * HOUR) problems.push(`The send job has not run since ${new Date(last.started_at).toUTCString()}.`);
    if (last && !last.ok) problems.push(`The newest run failed: ${last.error || "no error recorded"}.`);
  }

  const dayAgo = new Date(now - DAY).toISOString();
  const { count: failed, error: failedError } = await supabase
    .from("student_checkin_sends")
    .select("id", { count: "exact", head: true })
    .eq("status", "failed")
    .gte("created_at", dayAgo);
  if (failedError) throw failedError;
  facts.failed24h = failed ?? 0;
  if (failed) problems.push(`${failed} check-in email(s) failed to send in the last 24 hours.`);

  const { count: stuck, error: stuckError } = await supabase
    .from("student_checkin_sends")
    .select("id", { count: "exact", head: true })
    .eq("status", "claimed")
    .lt("created_at", new Date(now - HOUR).toISOString());
  if (stuckError) throw stuckError;
  facts.stuck = stuck ?? 0;
  if (stuck) problems.push(`${stuck} student(s) were picked but never marked sent or failed. A run probably stopped part way: check whether they got the email.`);

  const weekAgo = new Date(now - 7 * DAY).toISOString();
  const { data: recent, error: recentError } = await supabase
    .from("sent_emails")
    .select("status")
    .eq("kind", "student_checkin")
    .gte("created_at", weekAgo);
  if (recentError) throw recentError;
  const total = (recent ?? []).filter((r) => r.status !== "suppressed").length;
  const bounced = (recent ?? []).filter((r) => r.status === "bounced" || r.status === "rejected").length;
  const complained = (recent ?? []).filter((r) => r.status === "complained").length;
  Object.assign(facts, { sent7d: total, bounced7d: bounced, complained7d: complained });
  if (complained) problems.push(`${complained} student(s) marked a check-in email as spam in the last 7 days.`);
  if (total >= 10 && bounced / total > 0.05) problems.push(`${bounced} of ${total} check-in emails bounced in the last 7 days (over 5%).`);

  return { problems, facts, paused };
}

export async function sendHealthAlert({ problems, facts, paused }) {
  const admin = `${getBaseUrl()}/dashboard/admin`;
  const li = (s) => `<li style="margin:0 0 6px">${escapeHtml(s)}</li>`;
  const html = `
    <div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#111;max-width:560px">
      <p><strong>The student check-in email needs a look.</strong></p>
      ${paused ? "<p>It is paused (STUDENT_CHECKIN_PAUSED=1), so nothing is being sent.</p>" : ""}
      <ul style="padding-left:18px">${problems.map(li).join("")}</ul>
      <p style="color:#555">Last 7 days: ${facts.sent7d ?? 0} sent, ${facts.bounced7d ?? 0} bounced, ${facts.complained7d ?? 0} spam complaints.
      Last run: ${escapeHtml(facts.lastRun ? new Date(facts.lastRun).toUTCString() : "never")}.</p>
      <p style="color:#555">To stop sending while you look, set STUDENT_CHECKIN_PAUSED=1 in Vercel (Production) and redeploy.
      Sent emails and scheduled jobs are in the <a href="${escapeHtml(admin)}">admin dashboard</a>.</p>
    </div>`;
  return sendTeamEmail({ to: HEALTH_TO, subject: "Student check-in email: problem found", html });
}
