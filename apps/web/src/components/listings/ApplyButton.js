"use client";

/*
 * Apply, beside Tour in the Proxy input and beside Send message in the plain
 * contact form (Wyatt, 2026-11-14). It opens the landlord's own application
 * (their portal or form) in a new tab and records that this student went to
 * it. Renders nothing when no landlord on the listing has added a link.
 *
 * Signed out, it asks them to sign in first, so every Apply is tied to a
 * student. The owner's own preview and Proxy's test mode open the link but
 * record nothing. The tab opens inside a click (before any await), or the
 * browser would block it as a popup.
 *
 * Referral source (Wyatt, 2026-12-01): when the landlord's switch is on
 * (users.ask_referral_source, on by default), every Apply first shows a small
 * popup asking the student to enter Proximity as their referral source. Some
 * landlords can only credit a lease to us through that field. The application
 * opens, and is recorded, only when they click "I understand, continue";
 * closing the popup records nothing.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { signIn } from "next-auth/react";
import { HelpCircle, Pen, X } from "lucide-react";
import { pickApplication } from "@/lib/listings/applicationLink";
import { trackEvent } from "@/utils/analytics";

export const APPLY_CLICKED_EVENT = "proximity:apply-clicked";

const STYLES = {
  // Same size and border as Tour beside it.
  chat: "h-11 rounded-xl border border-gray-300 bg-white px-3 text-sm font-semibold text-gray-700 hover:bg-gray-50",
  form: "rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-800 hover:bg-gray-50",
};

/*
 * The question mark beside the title. Hover (with a mouse) or a tap drops the
 * briefing down inside the popup, below the title, so it pushes the text down
 * rather than floating over the buttons on a small screen.
 */
function WhyButton({ open, setOpen }) {
  return (
    <button
      type="button"
      onClick={() => setOpen((o) => !o)}
      // Hover is for a mouse only: a tap fires a pointer enter too, which would
      // open it and the click straight after would shut it again.
      onPointerEnter={(e) => e.pointerType === "mouse" && setOpen(true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && setOpen(false)}
      aria-expanded={open}
      aria-controls="referral-source-why"
      aria-label="Why we ask"
      className={`rounded-full transition ${open ? "text-gray-700" : "text-gray-400 hover:text-gray-600"}`}
    >
      <HelpCircle className="h-4 w-4" />
    </button>
  );
}

function ReferralSourceDialog({ onContinue, onCancel }) {
  const [why, setWhy] = useState(false);
  useEffect(() => {
    const esc = (e) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onCancel]);

  // Sits at z-[80] like ConfirmDialog, above the listing modal, on <body> so no
  // stacking context around the button can paint over it.
  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="referral-source-title"
        className="relative w-full max-w-sm rounded-xl bg-white p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close"
          className="absolute right-3 top-3 rounded-full p-1 text-gray-400 transition hover:bg-gray-100 hover:text-gray-600"
        >
          <X className="h-4 w-4" />
        </button>
        <h2 id="referral-source-title" className="flex items-center gap-1.5 pr-6 text-base font-semibold text-gray-900">
          One quick thing before you apply <WhyButton open={why} setOpen={setWhy} />
        </h2>
        {why && (
          <p
            id="referral-source-why"
            className="mt-2 rounded-lg bg-gray-50 p-3 text-xs leading-relaxed text-gray-600"
          >
            Listing Proximity as your referral source helps us track which leads turn into signed
            leases, and saves you, the landlord and us extra follow-up work.
          </p>
        )}
        <p className="mt-2 text-sm text-gray-600">
          When the application asks how you heard about the property, enter{" "}
          <span className="font-semibold text-gray-900">Proximity</span> as your referral source.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-100"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onContinue}
            className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700"
          >
            I understand, continue
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

export default function ApplyButton({ listing, selectedLease = null, signedIn, record = true, variant = "chat", className = "" }) {
  const [asking, setAsking] = useState(false);
  const app = pickApplication(listing, selectedLease);
  if (!app) return null;
  const listingId = listing?._id ?? listing?.id;

  // Opens the application and counts it. Runs inside a click, so the new tab
  // is not blocked.
  const openApplication = () => {
    setAsking(false);
    window.open(app.url, "_blank", "noopener,noreferrer");
    if (!record) return;
    trackEvent("Application Started", { listing_id: listingId });
    window.dispatchEvent(new CustomEvent(APPLY_CLICKED_EVENT, { detail: { listingId } }));
    fetch("/api/applications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ listingId, leaseId: app.leaseId }),
      keepalive: true,
    }).catch(() => {});
  };

  const onClick = () => {
    if (!signedIn) { signIn(); return; }
    if (app.askReferralSource) {
      setAsking(true);
      if (record) trackEvent("Referral Prompt Shown", { listing_id: listingId });
      return;
    }
    openApplication();
  };

  const cancel = () => {
    setAsking(false);
    if (record) trackEvent("Referral Prompt Dismissed", { listing_id: listingId });
  };

  return (
    <>
      <button
        type="button"
        onClick={onClick}
        aria-label={signedIn ? "Apply on the landlord's application (opens in a new tab)" : "Sign in to apply"}
        title={signedIn ? "Opens the landlord's application in a new tab" : "Sign in to apply"}
        className={`inline-flex shrink-0 items-center justify-center gap-1.5 ${STYLES[variant] ?? STYLES.chat} ${className}`}
      >
        <Pen className={variant === "chat" ? "h-5 w-5" : "h-4 w-4"} />
        Apply
      </button>
      {asking && <ReferralSourceDialog onContinue={openApplication} onCancel={cancel} />}
    </>
  );
}
