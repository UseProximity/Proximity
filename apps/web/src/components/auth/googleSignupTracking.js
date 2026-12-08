/*
 * Decides whether this browser should report a Google-button sign-up to
 * Analytics (and through it, Google Ads). auth.js sets session.user.newGoogleSignup
 * when a first Google sign-in creates the account; the email form reports its own
 * sign-ups in AuthCard. A per-user key in localStorage stops a second report from
 * this browser if the flag is still on the session (say, the clearing update failed).
 */
export const trackedKey = (userId) => `prx_google_signup_tracked_${userId}`;

export function shouldTrackGoogleSignup(user, storage) {
  if (!user?.id || !user.newGoogleSignup) return false;
  try {
    return storage?.getItem(trackedKey(user.id)) !== "1";
  } catch {
    return true;
  }
}

export function markGoogleSignupTracked(userId, storage) {
  try {
    storage?.setItem(trackedKey(userId), "1");
  } catch {}
}

/*
 * Whether the event can actually be handed over yet. On a first page load this
 * component's effect runs before <Analytics /> sets up window.va and before the
 * GA init script creates window.dataLayer, and both senders silently drop an
 * event sent too early. GA is only mounted in production (layout.js), so it is
 * only waited for there.
 */
export function analyticsReady(win, gaEnabled) {
  if (!win || typeof win.va !== "function") return false;
  return !gaEnabled || Array.isArray(win.dataLayer);
}
