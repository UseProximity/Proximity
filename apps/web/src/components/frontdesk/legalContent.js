/*
 * Front Desk Terms of Service and Privacy Policy text. These are separate from
 * the student marketplace legal pages on purpose.
 *
 * DRAFT: taken from the texting registration package. A lawyer has not reviewed
 * it. Anything in [square brackets] is still to be filled in, and the pages show
 * a warning about those outside production.
 */
import { SUPPORT_EMAIL } from "./content";

export const FRONTDESK_LEGAL = {
  terms: {
    title: "Front Desk Terms of Service",
    description: "The terms for Proximity Front Desk, for property owners and for anyone who calls or texts a Front Desk number.",
    lastUpdated: "[date]",
    sibling: { slug: "privacy", label: "Front Desk Privacy Policy" },
    sections: [
      {
        h: "1. About these Terms",
        p: 'These Terms cover Proximity Front Desk, a service of Proximity LLC, a licensed Missouri real estate brokerage ("Proximity," "we," "us"). They apply to property owners and managers who use Front Desk ("Owners") and to anyone who calls or texts a Front Desk number ("you"). They do not replace the terms for Proximity\'s other services.',
      },
      {
        h: "2. What Front Desk does",
        p: "Proximity assigns each participating property a Proximity phone number. Calls to that number ring the Owner. Texts are relayed between you and the Owner through Proximity, so neither of you sees the other's personal phone number. Proximity's automated assistant may answer questions about the property, schedule tours and record maintenance requests when the Owner is unavailable, and routes anything it can't answer to the Owner. Calls, texts, transcripts and summaries are logged in the Owner's Front Desk account.",
      },
      {
        h: "3. Calls and recording",
        p: "Calls to Front Desk numbers are recorded and transcribed, including with automated tools, so the Owner and Proximity have an accurate record and can respond. A notice plays at the start of each call. If you don't want to be recorded, hang up and text the number instead.",
      },
      {
        h: "4. Text messages (SMS program)",
        p: `Program name: Proximity Front Desk. When you text a Front Desk number, you agree to receive replies about the property conversation you started, including messages relayed from the Owner and replies from Proximity's automated assistant. Proximity sends reminders or follow-ups (such as a tour reminder) only if you ask for them. Message frequency varies with your conversation. Message and data rates may apply. Reply STOP at any time to opt out; we'll confirm by text and send nothing further unless you reply START. Reply HELP for help, or email ${SUPPORT_EMAIL}. Carriers are not liable for delayed or undelivered messages. Consent to receive texts is not a condition of renting or of using any Proximity service.`,
      },
      {
        h: "5. Automated assistant",
        p: "Some replies are generated automatically. The assistant does not make rental, pricing, screening or approval decisions; those are made by the Owner. It may be wrong, so confirm anything important with the Owner. You can ask for the Owner at any time.",
      },
      {
        h: "6. Owner responsibilities",
        p: "Owners agree to keep property information accurate; follow all fair housing and consumer protection laws; make all rental and screening decisions themselves; respond to messages routed to them; and not use Front Desk numbers for marketing, mass messages or any message the recipient didn't ask for.",
      },
      {
        h: "7. Acceptable use",
        p: "Don't use Front Desk to harass anyone, send spam or unlawful content, request payment through methods we can't protect, or share someone else's personal information. We screen messages and may block, remove or report messages or users that break these Terms.",
      },
      {
        h: "8. Phone numbers",
        p: "Front Desk numbers belong to Proximity and are assigned to a property while the Owner's account is active. Proximity may reassign a number after an account closes.",
      },
      {
        h: "9. Fees",
        p: "Owner pricing is shown at signup. Callers and texters are never charged by Proximity, but carrier message and data rates may apply.",
      },
      {
        h: "10. Disclaimers and liability",
        p: "Front Desk is provided as is. To the extent the law allows, Proximity is not liable for missed or delayed calls or messages, Owner decisions or communications, or indirect or consequential damages. Proximity's total liability is limited to the fees the Owner paid in the prior 12 months.",
      },
      {
        h: "11. Changes and termination",
        p: "We may update these Terms and will post the date above. We may suspend or end access for anyone who breaks them. Owners can cancel at any time.",
      },
      {
        h: "12. Governing law and contact",
        p: `Missouri law governs these Terms. Questions: ${SUPPORT_EMAIL}, Proximity LLC, [mailing address].`,
      },
    ],
  },
  privacy: {
    title: "Front Desk Privacy Policy",
    description: "How Proximity Front Desk collects, uses and shares information from calls and texts.",
    lastUpdated: "[date]",
    sibling: { slug: "terms", label: "Front Desk Terms of Service" },
    sections: [
      {
        h: "1. What this covers",
        p: "This policy covers Proximity Front Desk only. Proximity's other services have their own privacy policy.",
      },
      {
        h: "2. What we collect",
        p: "From callers and texters: your phone number, the content of your texts, call recordings, transcripts and summaries, the time of each call or message, and details you choose to share (such as a tour time or maintenance issue). From Owners: name, contact details, business details, property information and account activity.",
      },
      {
        h: "3. How we use it",
        p: "To connect and relay calls and texts between you and the Owner, answer questions through the automated assistant, schedule tours, record maintenance requests, keep records for the Owner, prevent spam and abuse, and comply with the law.",
      },
      {
        h: "4. Who we share it with",
        p: "The Owner or manager of the property you are communicating with. Service providers that deliver or process calls and messages for us (such as our telecom and AI providers), under confidentiality obligations. Authorities when the law requires it.",
      },
      {
        h: "5. Mobile numbers and text messages",
        p: "Mobile numbers and text-message opt-in data are never sold, rented or shared with third parties or affiliates for marketing or promotional purposes. We share message content only with the Owner you are communicating with and with the service providers described above.",
      },
      {
        h: "6. Retention and deletion",
        p: `We keep recordings, transcripts and messages for [retention period], then delete them unless the law requires us to keep them longer. You can ask us to delete your information by emailing ${SUPPORT_EMAIL}.`,
      },
      {
        h: "7. Security",
        p: "We use reasonable safeguards to protect your information. We don't ask for Social Security numbers or ID documents over text.",
      },
      {
        h: "8. Children",
        p: "Front Desk is not intended for children under 13.",
      },
      {
        h: "9. Changes and contact",
        p: `We'll post updates on this page with a new date. Questions: ${SUPPORT_EMAIL}, Proximity LLC, [mailing address].`,
      },
    ],
  },
};

// Every [bracketed] gap still left in a document, so the page can warn about them.
export function legalPlaceholders(doc) {
  const text = [doc.lastUpdated, ...doc.sections.map((s) => s.p)].join(" ");
  return [...new Set(text.match(/\[[^\]]+\]/g) || [])];
}
