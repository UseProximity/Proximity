/*
 * GET  /api/admin/agents/jev?days=45
 *      How often Jev is right, per kind of change, from what happened after
 *      each change, with a suggested threshold per kind.
 * POST { action: "apply", kind, threshold } | { action: "undo", kind }
 *      Set a kind's Jev threshold, or put the previous one back. Super admins only.
 *
 * @auth admin
 * @auth POST super
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireDbRole } from "@/lib/userRole";
import { jevScorecard } from "@/lib/sourceImport/jevScorecard";
import { applyJevThreshold, undoJevThreshold } from "@/lib/sourceImport/jevThresholds";

// The role is read from the database, not the session, so a demoted admin is out at once.
async function requireTeam() {
  const session = await auth();
  if (!session?.user?.id) return { res: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (!(await requireDbRole(["super", "admin"]))) return { res: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  return { userId: session.user.id };
}

export async function GET(req) {
  const g = await requireTeam();
  if (g.res) return g.res;
  try {
    const days = Math.min(90, Math.max(7, Number(new URL(req.url).searchParams.get("days")) || 45));
    return NextResponse.json(await jevScorecard({ days }));
  } catch (err) {
    console.error("GET admin/agents/jev failed:", err);
    return NextResponse.json({ error: "Could not load Jev's scorecard" }, { status: 500 });
  }
}

export async function POST(req) {
  const g = await requireTeam();
  if (g.res) return g.res;
  if (!(await requireDbRole(["super"]))) return NextResponse.json({ error: "Only super admins can change Jev's thresholds." }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const r = body?.action === "apply"
    ? await applyJevThreshold({ kind: body.kind, threshold: body.threshold, userId: g.userId, note: typeof body.note === "string" ? body.note.slice(0, 300) : null })
    : body?.action === "undo"
      ? await undoJevThreshold({ kind: body.kind, userId: g.userId })
      : { error: "Unknown action" };
  if (r.error) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json({ ok: true });
}
