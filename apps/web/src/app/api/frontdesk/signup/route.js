/*
 * Front Desk sign-ups: the landlord waitlist and the tenant text sign-up on
 * /frontdesk. Saves one row to frontdesk_signups.
 *
 * For a tenant, sms_consent is true only when the optional box was ticked, and
 * the exact sentence they agreed to is stored with it as the consent record.
 * Nothing is texted or emailed from here.
 *
 * Rate limiting is in-memory per server instance, like /api/parent-signup: a
 * soft guard, not a guarantee.
 *
 * @auth public
 */
import { NextResponse } from "next/server";
import supabase from "@/lib/supabase";

export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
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

function trim(value, max = 200) {
  return String(value ?? "").trim().slice(0, max);
}

export async function POST(req) {
  try {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      "unknown";
    const body = await req.json().catch(() => ({}));

    // Honeypot: people never see this field. Bots that fill it get a normal reply.
    if (trim(body.company_site)) return NextResponse.json({ ok: true });

    if (rateLimited(ip)) {
      return NextResponse.json({ error: "Too many attempts. Please try again later." }, { status: 429 });
    }

    const kind = body.kind === "tenant" ? "tenant" : body.kind === "waitlist" ? "waitlist" : null;
    if (!kind) return NextResponse.json({ error: "Invalid request." }, { status: 400 });

    const row = { kind, user_agent: trim(req.headers.get("user-agent"), 300) };

    if (kind === "waitlist") {
      row.email = trim(body.email).toLowerCase();
      row.name = trim(body.name, 120);
      row.units = trim(body.units, 40);
      row.plan = trim(body.plan, 40);
      if (!EMAIL_RE.test(row.email)) {
        return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
      }
    } else {
      const digits = trim(body.phone, 30).replace(/\D/g, "");
      const ten = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
      if (ten.length !== 10) {
        return NextResponse.json({ error: "Please enter a 10 digit US mobile number." }, { status: 400 });
      }
      row.phone = `+1${ten}`;
      row.sms_consent = body.smsConsent === true;
      row.consent_text = row.sms_consent ? trim(body.consentText, 600) : null;
      row.consent_at = row.sms_consent ? new Date().toISOString() : null;
    }

    const { error } = await supabase.from("frontdesk_signups").insert(row);
    if (error) {
      console.error("[frontdesk/signup] insert failed:", error.code);
      return NextResponse.json({ error: "We could not save that. Please try again." }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[frontdesk/signup] error:", err?.name);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
