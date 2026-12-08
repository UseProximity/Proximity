/*
 * Sends "Sign Up Completed" (provider: google) once, after a student creates an
 * account with "Continue with Google". That account is made on the server during
 * the Google redirect (auth.js), where no browser analytics can run, so without
 * this Google Ads never counted those sign-ups. Renders nothing.
 */
"use client";

import { useEffect, useRef } from "react";
import { useSession } from "next-auth/react";
import { trackEvent } from "@/utils/analytics";
import { shouldTrackGoogleSignup, markGoogleSignupTracked } from "./googleSignupTracking";

export default function GoogleSignupTracker() {
  const { data: session, update } = useSession();
  const sent = useRef(false);

  useEffect(() => {
    const user = session?.user;
    if (sent.current) return;
    let storage = null;
    try { storage = window.localStorage; } catch {}
    if (!shouldTrackGoogleSignup(user, storage)) return;
    sent.current = true;
    trackEvent("Sign Up Completed", { provider: "google" });
    markGoogleSignupTracked(user.id, storage);
    update({ googleSignupTracked: true }).catch(() => {});
  }, [session, update]);

  return null;
}
