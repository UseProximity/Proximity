/*
 * Sends "Sign Up Completed" (provider: google) once, after a student creates an
 * account with "Continue with Google". That account is made on the server during
 * the Google redirect (auth.js), where no browser analytics can run, so without
 * this Google Ads never counted those sign-ups. Renders nothing.
 *
 * The event waits until Vercel Analytics and (in production) GA are set up, and
 * the sign-up is only marked as reported once it was handed to them. If they
 * never load on this page, the flag stays on and the next page load tries again.
 */
"use client";

import { useEffect, useRef } from "react";
import { useSession } from "next-auth/react";
import { trackEvent } from "@/utils/analytics";
import { queueSessionUpdate } from "@/lib/auth/sessionUpdates";
import {
  shouldTrackGoogleSignup,
  markGoogleSignupTracked,
  analyticsReady,
} from "./googleSignupTracking";

const POLL_MS = 250;
const GIVE_UP_MS = 15000;

export default function GoogleSignupTracker({ gaEnabled = false }) {
  const { data: session, update } = useSession();
  const sent = useRef(false);

  useEffect(() => {
    const user = session?.user;
    if (sent.current) return;
    let storage = null;
    try { storage = window.localStorage; } catch {}
    if (!shouldTrackGoogleSignup(user, storage)) return;

    let stopped = false;
    let timer = null;
    const started = Date.now();
    const attempt = () => {
      if (stopped || sent.current) return;
      if (!analyticsReady(window, gaEnabled)) {
        if (Date.now() - started < GIVE_UP_MS) timer = setTimeout(attempt, POLL_MS);
        return;
      }
      sent.current = true;
      trackEvent("Sign Up Completed", { provider: "google" });
      markGoogleSignupTracked(user.id, storage);
      queueSessionUpdate(() => update({ googleSignupTracked: true })).catch(() => {});
    };
    attempt();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [session, update, gaEnabled]);

  return null;
}
