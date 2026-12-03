/*
 * Daily cron: the student check-in email (Ben, 2026-12-03).
 *
 * Emails each student who went quiet 14 to 60 days ago, once ever, asking where
 * their housing search stands and pointing at matchmaking. The rules and the
 * wording are in lib/studentCheckin/content.js, the sending in
 * lib/studentCheckin/run.js. Every run is logged to student_checkin_runs, which
 * the health check (/api/cron/student-checkin-health) reads.
 *
 * Modes:
 *   ?dry_run=1  list who would get which email today, claim and send nothing.
 *
 * Paused when STUDENT_CHECKIN_PAUSED=1. Off production, sendMailSafe redirects
 * or suppresses every email.
 *
 * @auth cron
 */
export const dynamic = "force-dynamic";
export const maxDuration = 300;

import { NextResponse } from "next/server";
import { checkinPaused, logRun, runCheckins } from "@/lib/studentCheckin/run";

export async function GET(req) {
  const auth = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const dryRun = new URL(req.url).searchParams.get("dry_run") === "1";
  const startedAt = new Date();

  if (checkinPaused() && !dryRun) {
    await logRun({ kind: "send", startedAt, ok: true, stats: { paused: true } });
    return NextResponse.json({ paused: true });
  }

  try {
    const { stats, plan } = await runCheckins({ dryRun, now: startedAt });
    await logRun({ kind: "send", startedAt, ok: true, dryRun, stats });
    console.log(`[student-checkin] picked=${stats.picked} sent=${stats.sent} failed=${stats.failed}`);
    return NextResponse.json({
      dryRun,
      ...stats,
      ...(dryRun
        ? { emails: plan.emails.map((e) => ({ to: e.candidate.email, version: e.version, subject: e.subject, listings: e.listings })) }
        : {}),
    });
  } catch (err) {
    console.error("[student-checkin] failed:", err);
    await logRun({ kind: "send", startedAt, ok: false, dryRun, error: String(err?.message ?? err) });
    return NextResponse.json({ error: "Student check-in failed" }, { status: 500 });
  }
}
