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
