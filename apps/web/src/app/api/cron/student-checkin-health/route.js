/*
 * Daily cron: health check for the student check-in email. Emails
 * info@useproximity.org only when something is wrong (lib/studentCheckin/health.js).
 * Runs two hours after the send so that day's run is in view.
 *
 * Modes:
 *   ?dry_run=1  return what it found, send nothing.
 *
 * @auth cron
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

import { NextResponse } from "next/server";
import { checkHealth, sendHealthAlert } from "@/lib/studentCheckin/health";
import { logRun } from "@/lib/studentCheckin/run";

export async function GET(req) {
  const auth = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const dryRun = new URL(req.url).searchParams.get("dry_run") === "1";
  const startedAt = new Date();
  try {
    const result = await checkHealth({ now: startedAt });
    let alerted = false;
    if (result.problems.length && !dryRun) {
      await sendHealthAlert(result);
      alerted = true;
    }
    await logRun({ kind: "health", startedAt, ok: true, dryRun, stats: { ...result.facts, problems: result.problems, alerted } });
    return NextResponse.json({ dryRun, alerted, ...result });
  } catch (err) {
    console.error("[student-checkin-health] failed:", err);
    await logRun({ kind: "health", startedAt, ok: false, dryRun, error: String(err?.message ?? err) });
    // The check itself broke: say so, since nothing else will.
    if (!dryRun) {
      try {
        await sendHealthAlert({ problems: ["The health check itself failed to run. See the Vercel logs for student-checkin-health."], facts: {}, paused: false });
      } catch (mailErr) {
        console.error("[student-checkin-health] alert email failed too:", mailErr);
      }
    }
    return NextResponse.json({ error: "Health check failed" }, { status: 500 });
  }
}
