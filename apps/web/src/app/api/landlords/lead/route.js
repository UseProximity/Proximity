/*
 * Landlord lead form on /landlords (and the "own this building?" prompts that
 * link to it). Saves one row to landlord_leads, with the visitor's marketing
 * source copied from their session cookie, and emails the lead to info@.
 *
 * A lead is never lost to one failure: if the save fails the email still goes,
 * and if the email fails the row is still saved. Only when both fail does the
 * visitor see an error.
 *
 * Rate limiting is in-memory per server instance, like /api/feedback: a soft
 * guard, not a guarantee.
 *
 * @auth public
 */
import { NextResponse } from "next/server";
import nodemailer from "nodemailer";
import supabase from "@/lib/supabase";
import { sendMailSafe } from "@/lib/outreach";
import { escapeHtml } from "@/lib/escapeHtml";
import { parseLandlordLead } from "@/lib/landlordLeads";
import { readSessionCookie, loadSessionById } from "@/lib/marketing/sessions";

export const dynamic = "force-dynamic";

const LEADS_INBOX = "info@useproximity.org";
const RATE_LIMIT = 5;
const RATE_WINDOW_MS = 60 * 60 * 1000;
const _hits = new Map();

function rateLimited(key) {
  const now = Date.now();
  const recent = (_hits.get(key) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_LIMIT) {
    _hits.set(key, recent);
    return true;
  }
  recent.push(now);
  _hits.set(key, recent);
  return false;
}

const _mailer = nodemailer.createTransport({
  host: process.env.EMAIL_HOST,
  port: Number(process.env.EMAIL_PORT) || 587,
  secure: false,
  requireTLS: true,
  auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
});

function emailConfigured() {
  return !!(process.env.EMAIL_HOST && process.env.EMAIL_USER && process.env.EMAIL_PASS);
}

// The source of the visit, so landlord leads can be counted by channel. Never throws.
async function marketingSource(req) {
  try {
    const id = await readSessionCookie(req);
    const session = id ? await loadSessionById(id) : null;
    if (!session) return {};
    return {
      marketing_session_id: session.id,
      source: session.source,
      medium: session.medium,
      campaign: session.campaign,
    };
  } catch {
    return {};
  }
}

const UNIT_LABEL = { 1: "1 unit", "2-4": "2 to 4 units", "5-24": "5 to 24 units", "25+": "25 or more units" };

function leadEmailHtml(row) {
  const lines = [
    ["Name", row.name],
    ["Email", row.email],
    ["Phone", row.phone],
    ["Property", row.property_address],
    ["Listing link", row.listing_url],
    ["Units", UNIT_LABEL[row.units]],
    ["Role", row.role],
    ["Message", row.message],
    ["Sent from", row.page_path],
    ["Came from", [row.source, row.medium, row.campaign].filter(Boolean).join(" / ")],
  ].filter(([, v]) => v);
  const rows = lines
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 12px 6px 0;color:#6b7280;vertical-align:top;">${escapeHtml(k)}</td><td style="padding:6px 0;">${escapeHtml(v)}</td></tr>`,
    )
    .join("");
  return `<div style="font-family:sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#111827;">
    <h2 style="margin:0 0 12px;">New landlord lead</h2>
    <table style="border-collapse:collapse;font-size:15px;">${rows}</table>
    <p style="margin-top:20px;color:#6b7280;font-size:13px;">Saved in landlord_leads. Reply to this email to reach them${row.email ? "" : " (no email given, call or text the number above)"}.</p>
  </div>`;
}

export async function POST(req) {
  try {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      "unknown";
    const body = await req.json().catch(() => ({}));

    // Honeypot: people never see this field. Bots that fill it get a normal reply.
    if (String(body.company_site ?? "").trim()) return NextResponse.json({ ok: true });

    if (rateLimited(ip)) {
      return NextResponse.json({ error: "Too many attempts. Please call or text us instead." }, { status: 429 });
    }

    const { lead, error } = parseLandlordLead(body);
    if (error) return NextResponse.json({ error }, { status: 400 });

    const row = {
      ...lead,
      ...(await marketingSource(req)),
      user_agent: String(req.headers.get("user-agent") ?? "").slice(0, 300),
    };

    const { error: insertError } = await supabase.from("landlord_leads").insert(row);
    const saved = !insertError;
    if (insertError) console.error("[landlords/lead] insert failed:", insertError.code);

    let emailed = false;
    if (emailConfigured()) {
      try {
        await sendMailSafe(
          _mailer,
          {
            logAs: { kind: "landlord_lead" },
            from: `"Proximity Landlords" <${process.env.EMAIL_USER}>`,
            to: LEADS_INBOX,
            replyTo: row.email || undefined,
            subject: `Landlord lead: ${row.property_address}${saved ? "" : " (NOT saved in the database)"}`,
            html: leadEmailHtml(row),
          },
          req,
        );
        emailed = true;
      } catch (err) {
        console.error("[landlords/lead] email failed:", err?.name);
      }
    }

    if (!saved && !emailed) {
      return NextResponse.json(
        { error: "We could not send that. Please call or text (914) 584-1003." },
        { status: 500 },
      );
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[landlords/lead] error:", err?.name);
    return NextResponse.json({ error: "Something went wrong. Please call or text (914) 584-1003." }, { status: 500 });
  }
}
