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
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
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
 * The question mark after the instruction. A mouse opens its tooltip on hover,
 * and a click keeps it open. A tap toggles it (a tap also fires a pointer
 * enter, which must not count as hover). A tap anywhere else in the popup
 * closes it.
 */
function WhyButton({ open, setOpen, iconRef }) {
  const pointer = useRef("mouse");
  return (
    <button
      ref={iconRef}
      type="button"
      onPointerDown={(e) => { pointer.current = e.pointerType; }}
      onPointerEnter={(e) => e.pointerType === "mouse" && setOpen(true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && setOpen(false)}
      onClick={(e) => {
        e.stopPropagation();
        if (pointer.current === "mouse") setOpen(true);
        else setOpen((o) => !o);
      }}
      aria-describedby={open ? "referral-source-why" : undefined}
      aria-label="Why we ask"
      className={`inline-flex rounded-full align-[-3px] transition ${open ? "text-gray-700" : "text-gray-400 hover:text-gray-600"}`}
    >
      <HelpCircle className="h-4 w-4" />
    </button>
  );
}

/*
 * The why, in a white tooltip that fades in just under the question mark. It
 * is as wide as the sentence above it, so it never runs off a phone screen
 * wherever the icon wraps to. It floats (an earlier version sat in the popup's
 * flow, and growing the popup re-centred it, moving the icon out from under
 * the cursor and closing it again). It takes taps itself: a tap on it closes
 * it (the popup's click handler) and never reaches the buttons it covers, so
 * closing it can't press "I understand, continue". With a mouse it is gone as
 * soon as the pointer leaves the icon. The arrow is placed under the icon after
 * layout.
 */
function WhyTooltip({ iconRef }) {
  const boxRef = useRef(null);
  const [arrowLeft, setArrowLeft] = useState(null);
  useLayoutEffect(() => {
    const icon = iconRef.current?.getBoundingClientRect();
    const box = boxRef.current?.getBoundingClientRect();
    if (icon && box) setArrowLeft(icon.left + icon.width / 2 - box.left - 6);
  }, [iconRef]);
  return (
    <motion.div
      ref={boxRef}
      id="referral-source-why"
      role="tooltip"
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.12, ease: "easeOut" }}
      className="absolute inset-x-0 top-full z-10 mt-2.5 cursor-default rounded-xl border border-gray-200 bg-white px-5 py-4 text-center text-sm leading-relaxed text-gray-600 shadow-lg [text-wrap:balance]"
    >
      This helps us and the landlord track which leads come through Proximity, saving everyone
      extra work.
      {arrowLeft != null && (
        // A measured position: the one inline style here, since where the icon
        // lands depends on how the sentence wraps.
        <span
          className="absolute -top-1.5 h-3 w-3 rotate-45 border-l border-t border-gray-200 bg-white"
          style={{ left: arrowLeft }}
        />
      )}
    </motion.div>
  );
}

function ReferralSourceDialog({ onContinue, onCancel }) {
  const [why, setWhy] = useState(false);
  const iconRef = useRef(null);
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
        aria-labelledby="referral-source-ask"
        className="relative w-full max-w-sm rounded-xl bg-white px-8 pb-6 pt-9 shadow-xl"
        onClick={(e) => {
          e.stopPropagation();
          setWhy(false);
        }}
      >
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close"
          className="absolute right-3 top-3 rounded-full p-1 text-gray-400 transition hover:bg-gray-100 hover:text-gray-600"
        >
          <X className="h-4 w-4" />
        </button>
        {/* Two even lines, centred. The tooltip hangs off the bottom of this
            block, so it opens just under the question mark at its end. */}
        <div className="relative">
          <p id="referral-source-ask" className="text-center text-base leading-relaxed text-gray-700 [text-wrap:balance]">
            If the application asks for a referral source, enter{" "}
            <span className="font-semibold text-gray-900">Proximity</span>.{" "}
            <WhyButton open={why} setOpen={setWhy} iconRef={iconRef} />
          </p>
          {why && <WhyTooltip iconRef={iconRef} />}
        </div>
        <div className="mt-6 flex justify-center gap-2">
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
