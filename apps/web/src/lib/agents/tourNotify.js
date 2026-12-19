/*
 * Emails for tour scheduling. Each one goes through lib/email.js, so off
 * production it is redirected or suppressed like every other email.
 *
 * The landlord sees the student's first name and availability (as plain
 * ranges) from the request on. Contact details are never sent (Wyatt, 2026-10-27):
 * once a tour is confirmed or the landlord reaches out, the two talk in the
 * direct chat, and replying to these emails posts into that chat.
 *
 * Review sandbox (App Store review accounts): when the student or the landlord
 * is a sandbox account, every tour email is suppressed (sendMailSafe records it
 * and sends nothing), so a reviewer touring a real listing never reaches the
 * real landlord. A failed lookup throws out of loadTour, so nothing is sent.
 */
import supabase from "@/lib/supabase";
import { getBaseUrl, sendLandlordTourEmail, sendTourEmail } from "@/lib/email";
import { buildTourCancelledByLandlordEmail, buildTourCancelledEmail, buildTourConfirmedEmail, buildTourRequestEmail } from "./tourEmails";
import { studentDetailLine, unitLine } from "@/lib/chat/inquiryDetails";
import { postProxyMessage } from "./threads";
import { availabilityText, fmtTourTime } from "./tourTime";
import { ensureReplyAddress } from "@/lib/chat/replyAddress";
import { completedAccount, ACCOUNT_FIELDS } from "./visitorEmail";
import { tourReplyAddress } from "./replyTokens";
import { routedInquiryEmail } from "@/lib/chat/contactVerification";
import { sandboxIdsAmong } from "@/lib/reviewSandbox";

const TZ = "America/Chicago";
const fmt = (iso) => new Date(iso).toLocaleString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });

// The student's link: their Proxy conversation on the listing, which carries the tour.
function studentUrl(r) {
  return r.t.proxy_thread_id ? `${getBaseUrl()}/?messages=1&thread=${r.t.proxy_thread_id}` : `${getBaseUrl()}/listings/${r.t.listing_id}?listingTab=contact`;
}

const chatUrl = (threadId) => `${getBaseUrl()}/?messages=1&thread=${threadId}`;
const rangeLines = (slots) => availabilityText((slots ?? []).filter((s) => Date.parse(s) > Date.now())).split("\n").filter(Boolean);

async function loadTour(tourId) {
  const { data: t } = await supabase.from("tour_requests")
    .select("*, listings!listing_id(title, address), unit_leases!lease_id(rent, rent_is_per_person, listing_units!unit_id(name, bedrooms, bathrooms))")
    .eq("id", tourId).maybeSingle();
  if (!t) return null;
  const [student, landlord] = await Promise.all([
    supabase.from("users").select(`id, name, email, phone, email_notifications, deleted_at, ${ACCOUNT_FIELDS}`).eq("id", t.student_id).maybeSingle(),
    t.landlord_id ? supabase.from("users").select(`id, name, email, phone, email_notifications, deleted_at, ${ACCOUNT_FIELDS}`).eq("id", t.landlord_id).maybeSingle() : { data: null },
  ]);
  const unit = t.unit_leases?.listing_units;
  const sandbox = (await sandboxIdsAmong([t.student_id, t.landlord_id])).size > 0;
  return {
    t, student: student.data, landlord: landlord.data, sandbox, unit,
    // Landlord emails sign with the first name from the request on (Wyatt,
    // 2026-11-20); the app still says "A student" until nameShown.
    firstName: String(student.data?.name ?? "").trim().split(/\s+/)[0] || null,
    listingLabel: t.listings?.title || t.listings?.address || "the listing",
    address: t.listings?.address ?? "",
    leaseLabel: unit ? `${unit.name || `${unit.bedrooms ?? "?"} bed, ${unit.bathrooms ?? "?"} bath`}${t.unit_leases?.rent ? ` at $${Number(t.unit_leases.rent).toLocaleString("en-US")}${t.unit_leases.rent_is_per_person ? "/person" : "/mo"}` : ""}` : null,
  };
}

/*
 * Whether the app shows the landlord who the student is (Wyatt, 2026-10-29):
 * only once the tour is confirmed or the two are put in touch in a direct
 * chat. Until then the app says "A student". Landlord emails do not wait for
 * this: they sign with the student's first name from the request on (Wyatt,
 * 2026-11-20, see firstName in loadTour).
 */
export const nameShown = (t) => !!t.thread_id || ["confirmed", "messaging"].includes(t.status);

const canEmail = (u) => u && u.email && !u.deleted_at && u.email_notifications !== false;

function ics({ uid, start, summary, location, description }) {
  const s = new Date(start);
  const e = new Date(s.getTime() + 3600 * 1000);
  const stamp = (d) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const esc = (v) => String(v ?? "").replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Proximity//Tours//EN", "METHOD:PUBLISH", "BEGIN:VEVENT",
    `UID:${uid}@useproximity.org`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(s)}`, `DTEND:${stamp(e)}`,
    `SUMMARY:${esc(summary)}`, `LOCATION:${esc(location)}`, `DESCRIPTION:${esc(description)}`, "END:VEVENT", "END:VCALENDAR"].join("\r\n");
}

// The unit and student lines under a landlord tour email (lib/inquiryEmail.js).
async function landlordDetails(r) {
  const [unit, student] = await Promise.all([unitLine(r.t.lease_id, { wholeLandlord: false }), studentDetailLine(r.t.student_id)]);
  return [unit, student].filter(Boolean);
}

const dashboardTours = () => `${getBaseUrl()}/dashboard/landlord?tab=tours`;

export async function notifyTourRequested({ tourId }) {
  const r = await loadTour(tourId);
  if (!r || !canEmail(r.landlord)) return "no_recipient";
  // A reply is a message to the student, opening their direct chat (Wyatt, 2026-11-01).
  const replyTo = tourReplyAddress({ tourId: r.t.id, landlordId: r.landlord.id });
  const email = buildTourRequestEmail({
    firstName: r.firstName, listingLabel: r.listingLabel, unit: r.unit, slots: rangeLines(r.t.student_slots),
    details: await landlordDetails(r), dashboardUrl: dashboardTours(), completedAccount: completedAccount(r.landlord), canReply: !!replyTo,
  });
  await sendLandlordTourEmail({
    sandbox: r.sandbox,
    kind: "tour_request",
    to: await routedInquiryEmail({ landlordId: r.landlord.id, listingId: r.t.listing_id, leaseId: r.t.lease_id, accountEmail: r.landlord.email }),
    ...email,
    userId: r.landlord.id,
    replyTo,
  });
  return "sent";
}

/* The landlord couldn't make the times and wrote to the student directly. */
export async function notifyTourProposed({ tourId }) {
  const r = await loadTour(tourId);
  if (!r || !canEmail(r.student) || !r.t.thread_id) return "no_recipient";
  const { data: first } = await supabase.from("chat_messages").select("body").eq("thread_id", r.t.thread_id).eq("sender_id", r.t.landlord_id)
    .is("deleted_at", null).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const replyTo = await ensureReplyAddress({ threadId: r.t.thread_id, userId: r.student.id }).catch(() => null);
  await sendTourEmail({
    sandbox: r.sandbox,
    kind: "tour_proposal", to: r.student.email, name: r.student.name, audience: "student",
    subject: `The landlord at ${r.listingLabel} wrote to you about your tour`,
    intro: `The landlord couldn't make the times you offered for ${r.listingLabel}, so they wrote to you directly:`,
    lines: first?.body ? [first.body] : [],
    note: replyTo ? "Reply to this email to answer them, or open the chat." : "Open the chat to answer them.",
    ctaLabel: "Open the chat", ctaUrl: chatUrl(r.t.thread_id), userId: r.student.id, replyTo, threadId: r.t.thread_id,
  });
  return "sent";
}

export async function notifyTourConfirmed({ tourId }) {
  const r = await loadTour(tourId);
  if (!r) return "no_recipient";
  const when = fmtTourTime(r.t.confirmed_slot);
  /*
   * The calendar invite names the place and the people (Wyatt, 2026-11-02):
   * the listing and its full address, the unit, and who the tour is with,
   * so it reads on its own in a calendar.
   */
  const invite = (isStudent) => {
    const other = isStudent ? r.landlord?.name || "the landlord" : r.student?.name || "a student";
    const place = r.address && r.address !== r.listingLabel ? `${r.listingLabel}, ${r.address}` : r.listingLabel;
    return {
      filename: "proximity-tour.ics", contentType: "text/calendar",
      content: ics({
        uid: r.t.id, start: r.t.confirmed_slot,
        summary: `Tour: ${r.listingLabel} with ${other}`,
        location: place,
        description: [
          `Tour of ${r.listingLabel}${r.leaseLabel ? ` (${r.leaseLabel})` : ""}`,
          r.address ? `Address: ${r.address}` : null,
          `With: ${other}`,
          r.t.thread_id ? `Chat: ${chatUrl(r.t.thread_id)}` : null,
          "Booked on Proximity.",
        ].filter(Boolean).join("\n"),
      }),
    };
  };
  const sent = [];
  for (const [u, isStudent] of [[r.student, true], [r.landlord, false]]) {
    if (!canEmail(u)) continue;
    const file = invite(isStudent);
    const replyTo = r.t.thread_id ? await ensureReplyAddress({ threadId: r.t.thread_id, userId: u.id }).catch(() => null) : null;
    if (!isStudent) {
      const email = buildTourConfirmedEmail({
        studentName: r.student?.name, listingLabel: r.listingLabel, unit: r.unit, when, address: r.address,
        chatUrl: r.t.thread_id ? chatUrl(r.t.thread_id) : dashboardTours(), canReply: !!replyTo,
      });
      await sendLandlordTourEmail({
        sandbox: r.sandbox, kind: "tour_confirmed", to: u.email, subject: email.subject, html: email.html, text: email.text,
        attachment: file, userId: u.id, replyTo, threadId: r.t.thread_id,
      });
      sent.push("landlord");
      continue;
    }
    await sendTourEmail({
      sandbox: r.sandbox,
      kind: "tour_confirmed", to: u.email, name: u.name, audience: isStudent ? "student" : "landlord",
      subject: isStudent ? `Tour confirmed: ${r.listingLabel}, ${when}` : `Tour confirmed: ${r.student?.name || "a student"}, ${when}`,
      intro: isStudent
        ? `You're booked to tour ${r.listingLabel}${r.leaseLabel ? ` (${r.leaseLabel})` : ""} on ${when}.`
        : `${r.student?.name || "A student"} is touring ${r.listingLabel}${r.leaseLabel ? ` (${r.leaseLabel})` : ""} on ${when}.`,
      lines: [`Address: ${r.address}`],
      note: `You can message ${isStudent ? "the landlord" : "them"} in the chat${replyTo ? ", or just reply to this email" : ""}.`,
      ctaLabel: "Open the chat", ctaUrl: r.t.thread_id ? chatUrl(r.t.thread_id) : (isStudent ? studentUrl(r) : `${getBaseUrl()}/dashboard/landlord?tab=tours`),
      attachment: file, userId: u.id, replyTo, threadId: r.t.thread_id,
    });
    sent.push(isStudent ? "student" : "landlord");
  }
  return sent.join(",") || "no_recipient";
}

export async function notifyTourCancelled({ tourId, by }) {
  const r = await loadTour(tourId);
  if (!r) return "no_recipient";
  // The booked time, when the tour had been confirmed (confirmed_slot is only set then).
  const when = r.t.confirmed_slot ? fmtTourTime(r.t.confirmed_slot) : null;
  const sent = [];
  // Either way the landlord hears: the student's cancellation, or a
  // confirmation of their own (Wyatt, 2026-11-20).
  if (canEmail(r.landlord)) {
    /*
     * The student's cancellation is in their voice, so a reply to it must reach
     * them: it carries the landlord's reply address on the tour's chat, like
     * the other tour emails. With no chat (or no address) a reply could only
     * land in our own inbox, so it comes From "Proximity" rather than the
     * student's name (PR #478 review).
     */
    const replyTo = by === "student" && r.t.thread_id
      ? await ensureReplyAddress({ threadId: r.t.thread_id, userId: r.landlord.id }).catch(() => null)
      : null;
    const input = { firstName: r.firstName, listingLabel: r.listingLabel, unit: r.unit, when, dashboardUrl: dashboardTours(), canReply: !!replyTo };
    const email = by === "student" ? buildTourCancelledEmail(input) : buildTourCancelledByLandlordEmail(input);
    await sendLandlordTourEmail({
      sandbox: r.sandbox,
      kind: "tour_cancelled",
      // The student's cancellation goes where the request went; the landlord's
      // own confirmation to their account.
      to: by === "student"
        ? await routedInquiryEmail({ landlordId: r.landlord.id, listingId: r.t.listing_id, leaseId: r.t.lease_id, accountEmail: r.landlord.email })
        : r.landlord.email,
      ...email,
      ...(replyTo ? {} : { fromName: "Proximity" }),
      userId: r.landlord.id,
      replyTo,
      threadId: r.t.thread_id,
    });
    sent.push("landlord");
  }
  if (by !== "student" && canEmail(r.student)) {
    await sendTourEmail({
      sandbox: r.sandbox,
      kind: "tour_cancelled", to: r.student.email, name: r.student.name, audience: "student",
      subject: `Tour request cancelled: ${r.listingLabel}`,
      intro: `The landlord cancelled the tour request for ${r.listingLabel}.`,
      lines: [], note: "You can send new times from the calendar button in the chat.",
      ctaLabel: "Back to the listing",
      ctaUrl: `${getBaseUrl()}/listings/${r.t.listing_id}?listingTab=contact`,
      userId: r.student.id,
    });
    sent.push("student");
  }
  return sent.join(",") || "no_recipient";
}

export async function notifyTourReminder({ tourId, day = null, dayBefore = false }) {
  const r = await loadTour(tourId);
  if (!r) return "no_recipient";
  if (dayBefore) {
    const when = fmtTourTime(r.t.confirmed_slot);
    for (const u of [r.student, r.landlord]) {
      if (!canEmail(u)) continue;
      const replyTo = r.t.thread_id ? await ensureReplyAddress({ threadId: r.t.thread_id, userId: u.id }).catch(() => null) : null;
      if (u === r.landlord) {
        const email = buildTourConfirmedEmail({
          studentName: r.student?.name, listingLabel: r.listingLabel, unit: r.unit, when, address: r.address,
          chatUrl: r.t.thread_id ? chatUrl(r.t.thread_id) : dashboardTours(), canReply: !!replyTo, dayBefore: true,
        });
        await sendLandlordTourEmail({ sandbox: r.sandbox, kind: "tour_reminder", to: u.email, ...email, userId: u.id, replyTo, threadId: r.t.thread_id });
        continue;
      }
      await sendTourEmail({
        sandbox: r.sandbox,
        kind: "tour_reminder", to: u.email, name: u.name, audience: u === r.student ? "student" : "landlord", subject: `Reminder: tour of ${r.listingLabel} ${when}`,
        intro: `Your tour of ${r.listingLabel} is ${when}.`,
        lines: [`Address: ${r.address}`],
        note: replyTo ? "Reply to this email to message the other side." : "",
        ctaLabel: "Open the chat", ctaUrl: r.t.thread_id ? chatUrl(r.t.thread_id) : studentUrl(r), userId: u.id, replyTo, threadId: r.t.thread_id,
      });
    }
    return "sent";
  }
  if (!canEmail(r.landlord)) return "no_recipient";
  // Same as the request, with the reminder line on top, to the same routed inbox.
  const replyTo = tourReplyAddress({ tourId: r.t.id, landlordId: r.landlord.id });
  const email = buildTourRequestEmail({
    firstName: r.firstName, listingLabel: r.listingLabel, unit: r.unit, slots: rangeLines(r.t.student_slots),
    details: await landlordDetails(r), dashboardUrl: dashboardTours(), completedAccount: completedAccount(r.landlord),
    canReply: !!replyTo, reminderDay: day || 1,
  });
  await sendLandlordTourEmail({
    sandbox: r.sandbox,
    kind: "tour_reminder",
    to: await routedInquiryEmail({ landlordId: r.landlord.id, listingId: r.t.listing_id, leaseId: r.t.lease_id, accountEmail: r.landlord.email }),
    ...email,
    userId: r.landlord.id,
    replyTo,
  });
  return "sent";
}

export async function notifyTourNoAnswer({ tourId }) {
  const r = await loadTour(tourId);
  if (!r) return "no_recipient";
  if (r.t.proxy_thread_id) {
    await postProxyMessage({ threadId: r.t.proxy_thread_id, listingId: r.t.listing_id, type: "proxy_note",
      body: "The landlord hasn't responded to your tour request yet. I'll let you know if they do. If you're still interested, you can keep the request open, try other times, or browse similar places on Proximity.",
      metadata: { tourId: r.t.id, noAnswer: true } });
  }
  if (!canEmail(r.student)) return "posted";
  await sendTourEmail({
    sandbox: r.sandbox,
    kind: "tour_no_answer", to: r.student.email, name: r.student.name, audience: "student",
    subject: `No answer yet on your tour request for ${r.listingLabel}`,
    intro: `The landlord hasn't responded to your tour request for ${r.listingLabel} yet.`,
    lines: [], note: "If you're still interested, keep the request open, try other times, or browse similar places.",
    ctaLabel: "Browse similar places", ctaUrl: `${getBaseUrl()}/browse`, userId: r.student.id,
  });
  return "sent";
}
