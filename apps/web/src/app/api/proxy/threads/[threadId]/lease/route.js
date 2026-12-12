/*
 * POST /api/proxy/threads/[threadId]/lease  { leaseId }
 *
 * The student picked a different lease on the listing while talking with
 * Proxy (Wyatt, 2026-12-02). Moves the thread onto it and, once the
 * conversation has started, adds "Now answering about ..." to it
 * (switchProxyLease). Returns { message } with that line, or null.
 *
 * @auth public
 */
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { proxyActor, proxyAvailable } from "@/lib/agents/access";
import { getThread, canAccessThread, shapeMessage, switchProxyLease } from "@/lib/agents/threads";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req, { params }) {
  try {
    const { threadId } = await params;
    const actor = await proxyActor(req);
    if (actor.bearerRejected) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const thread = await getThread(threadId);
    if (!canAccessThread(thread, actor)) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const avail = await proxyAvailable({ listingId: thread.listing_id, userId: actor.userId, role: actor.role });
    if (!avail.ok) return NextResponse.json({ error: avail.error }, { status: avail.status });

    let body;
    try { body = await req.json(); } catch { body = {}; }
    const leaseId = String(body?.leaseId ?? "");
    if (!UUID.test(leaseId)) return NextResponse.json({ error: "leaseId is required" }, { status: 400 });

    const line = await switchProxyLease({ thread, leaseId });
    return NextResponse.json({ leaseId, message: line ? shapeMessage(line, { userId: actor.userId }) : null });
  } catch (err) {
    if (err?.status === 400) return NextResponse.json({ error: "That lease is not on this listing" }, { status: 400 });
    console.error("POST /api/proxy/threads/[threadId]/lease failed:", err);
    return NextResponse.json({ error: "Could not change the lease" }, { status: 500 });
  }
}
