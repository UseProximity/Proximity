// Small helpers for Proxy on the phone (app/proxy/[listingId].js, app/tours.js).
// Web's own Proxy logic is copied, not rewritten, in proxyShared.js, tourTime.js,
// leaseSummary.js and applicationLink.js; what is here has no web counterpart.
import apiClient from "./apiClient";
import { accessTokenNeedsRefresh } from "./accessTokenExpiry";
import { useAuthStore } from "../store/authStore";
import { chicagoParts, fmtSlot } from "./tourTime.js";
import { zoneAbbrev } from "./proxyShared.js";

/*
 * Refreshes the access token first when it is about to expire. The Proxy routes
 * in production still answer an expired token as a signed-out visitor (404 "Not
 * found") rather than a 401, so the api client's refresh-on-401 never runs for
 * them. Keep this until the server returns 401 for an expired token on those
 * routes in production (the separate server fix); after that it is optional.
 * The same inline refresh as the home screen's suggestions (app/(tabs)/index.js).
 * Never signs anyone out: a failed refresh leaves the call to fail on its own.
 */
export async function refreshTokenIfDue() {
  const { accessToken, refreshToken, user } = useAuthStore.getState();
  if (!refreshToken || !accessToken || !accessTokenNeedsRefresh(accessToken)) return;
  try {
    const { accessToken: fresh } = await apiClient.auth.refresh(refreshToken);
    // Signed out meanwhile: do not write a token back.
    if (typeof fresh !== "string" || !fresh || useAuthStore.getState().refreshToken !== refreshToken) return;
    await useAuthStore.getState().setTokens({ accessToken: fresh, refreshToken, user });
  } catch {
    // The request that follows fails or succeeds on its own.
  }
}

/*
 * The direct conversation a web link in a Proxy message points at
 * ("/?messages=1&thread=<id>", existingChat.href and message links), or null.
 */
export function chatThreadFromHref(href) {
  const match = /[?&]thread=([0-9a-f-]{36})(?:&|$)/i.exec(String(href ?? ""));
  return match ? match[1] : null;
}

/*
 * Whether this phone turns times into St. Louis time correctly. The tour grid,
 * the slots it sends and the times it shows all come from Intl with
 * timeZone "America/Chicago" (tourTime.js); a JavaScript engine without that
 * zone would throw, or quietly use the phone's own zone. Two fixed instants are
 * checked, one in standard time and one in daylight time: noon in Chicago both.
 */
let chicagoChecked = null;
export function chicagoTimeWorks() {
  if (chicagoChecked !== null) return chicagoChecked;
  try {
    const winter = chicagoParts(new Date("2026-01-15T18:00:00.000Z"));
    const summer = chicagoParts(new Date("2026-07-15T17:00:00.000Z"));
    chicagoChecked =
      winter.h === 12 && winter.d === 15 && summer.h === 12 && summer.d === 15 &&
      zoneAbbrev(new Date("2026-01-15T18:00:00.000Z")) === "CST" &&
      zoneAbbrev(new Date("2026-07-15T17:00:00.000Z")) === "CDT" &&
      fmtSlot("2026-01-15T18:00:00.000Z").includes("12:00");
  } catch {
    chicagoChecked = false;
  }
  return chicagoChecked;
}

/*
 * Whether `saved` (a message from the server) is the question the student just
 * sent. The server tidies what it saves (sanitizeStudentText in
 * apps/web/src/lib/agents/screen.js: tags and control characters out, spacing
 * collapsed), so those are ignored here.
 */
export function isSameQuestion(saved, text) {
  const tidy = (s) =>
    String(s ?? "")
      .replace(/<[^>]*>/g, " ")
      .replace(/[\u0000-\u001F\u007F]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  return !!saved?.isMine && tidy(saved.body) === tidy(text);
}
