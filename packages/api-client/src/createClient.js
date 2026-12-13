import { createListingsResource } from "./resources/listings.js";
import { createDormReviewsResource } from "./resources/dormReviews.js";
import { createTestimonialsResource } from "./resources/testimonials.js";
import { createFindYourPlaceResource } from "./resources/findYourPlace.js";
import { createLandlordResource } from "./resources/landlord.js";
import { createLeaseCheckResource } from "./resources/leaseCheck.js";
import { AuthResource } from "./resources/auth.js";
import { UserResource } from "./resources/user.js";
import { FavoritesResource } from "./resources/favorites.js";
import { UploadsResource } from "./resources/uploads.js";
import { DevicesResource } from "./resources/devices.js";
import { ChatResource } from "./resources/chat.js";
import { createProxyResource } from "./resources/proxy.js";
import { createToursResource } from "./resources/tours.js";

// No web equivalent to port: web calls its own API routes directly via
// same-origin fetch under a cookie session (NextAuth). Mobile needs an
// explicit base URL + bearer-token attachment instead, since it's a separate
// app hitting the Next.js API cross-origin.
//
// getToken/getRefreshToken/onTokenExpired/onTokenRefreshed stay pluggable:
// when there's no logged-in user, getToken()/getRefreshToken() return null
// and requests just go out unauthenticated (used by every public resource:
// listings, dormReviews, testimonials).
//
// testEmailTo is the mobile equivalent of web's `staging_email_to` cookie
// (the "📧 Test emails →" picker): mobile has no cookies, so it sends the
// same preference as an `x-staging-email-to` header instead. The server only
// honors it outside real production (see apps/web/src/lib/outreach.js), so
// it's inert/no-op if ever left set in a production build.
//
// getTestEmailTo is the same preference read at request time, for a destination
// the tester can change while the app is running (it takes precedence).
//
// streamFetch is a fetch whose responses can be read as they arrive (Expo's
// expo/fetch). React Native's own fetch cannot, so without it a streamed answer
// (requestNdjson) is read in one piece once it has finished.
export function createApiClient({ baseUrl, getToken, getRefreshToken, onTokenExpired, onTokenRefreshed, testEmailTo, getTestEmailTo, streamFetch }) {
  return new ApiClient({ baseUrl, getToken, getRefreshToken, onTokenExpired, onTokenRefreshed, testEmailTo, getTestEmailTo, streamFetch });
}

class ApiClient {
  constructor({ baseUrl, getToken, getRefreshToken, onTokenExpired, onTokenRefreshed, testEmailTo, getTestEmailTo, streamFetch }) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
    this.getToken = getToken ?? (() => null);
    this.getRefreshToken = getRefreshToken ?? (() => null);
    this.onTokenExpired = onTokenExpired ?? (() => {});
    this.onTokenRefreshed = onTokenRefreshed ?? null;
    this.testEmailTo = testEmailTo ?? null;
    this.getTestEmailTo = getTestEmailTo ?? null;
    this.streamFetch = streamFetch ?? null;

    this.listings = createListingsResource(this);
    this.dormReviews = createDormReviewsResource(this);
    this.testimonials = createTestimonialsResource(this);
    this.findYourPlace = createFindYourPlaceResource(this);
    this.landlord = createLandlordResource(this);
    this.leaseCheck = createLeaseCheckResource(this);
    this.auth = new AuthResource(this);
    this.user = new UserResource(this);
    this.favorites = new FavoritesResource(this);
    this.uploads = new UploadsResource(this);
    this.devices = new DevicesResource(this);
    this.chat = new ChatResource(this);
    this.proxy = createProxyResource(this);
    this.tours = createToursResource(this);
  }

  async request(path, options = {}) {
    const { skipAuth = false, ...fetchOptions } = options;

    const res = await this.fetchWithAuth(
      path,
      fetchOptions,
      { "Content-Type": "application/json", ...(fetchOptions.headers ?? {}) },
      skipAuth
    );
    await this.throwIfNotOk(res);
    return res.json();
  }

  // Authenticated binary fetch (e.g. chat attachments). Same bearer attachment
  // and refresh-and-retry as request(), but it sets no JSON Content-Type and
  // hands back the body as a Blob instead of parsing it as JSON.
  // Returns { blob, contentType, fileName }.
  async requestBinary(path, options = {}) {
    const res = await this.fetchWithAuth(path, options, { ...(options.headers ?? {}) }, false);
    await this.throwIfNotOk(res);

    const blob = await res.blob();
    const disposition = res.headers.get("content-disposition") ?? "";
    const nameMatch = /filename="([^"]*)"/.exec(disposition);
    return {
      blob,
      contentType: res.headers.get("content-type") ?? blob.type ?? null,
      fileName: nameMatch ? nameMatch[1] : null,
    };
  }

  // A newline-delimited JSON answer (one JSON object per line), read as it
  // arrives when the app gave a streamFetch: onLine gets each object in order.
  // Without one, the answer is read whole once it has finished and its lines
  // are handed over then. Same bearer and refresh-and-retry as request(); an
  // error status is thrown like request() does, before any line is read; a
  // read that fails after that throws with `.cutOff`.
  async requestNdjson(path, options = {}, onLine) {
    const res = await this.fetchWithAuth(
      path,
      options,
      { "Content-Type": "application/json", Accept: "application/x-ndjson", ...(options.headers ?? {}) },
      false,
      this.streamFetch ?? undefined
    );
    await this.throwIfNotOk(res);

    const emit = (line) => {
      const text = line.trim();
      if (!text) return;
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch {
        return; // a broken line is skipped, as web's reader does
      }
      onLine(parsed);
    };
    // The answer has started, so a read that fails from here on is the
    // connection dropping mid-answer: thrown with `.cutOff`, whatever wording
    // the platform's network error uses ("The network connection was lost.").
    const read = async (next) => {
      try {
        return await next();
      } catch (err) {
        if (err && typeof err === "object") err.cutOff = true;
        throw err;
      }
    };
    const reader = res.body?.getReader?.();
    if (!reader) {
      (await read(() => res.text())).split("\n").forEach(emit);
      return;
    }
    const decoder = new TextDecoder();
    let buffer = "";
    for (;;) {
      const { done, value } = await read(() => reader.read());
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop();
      lines.forEach(emit);
    }
    emit(buffer + decoder.decode());
  }

  // Attaches the bearer token and performs the fetch; on a 401 it refreshes the
  // access token once and retries. Shared by request(), requestBinary() and
  // requestNdjson(); only requestNdjson() passes its own fetch (fetchImpl).
  async fetchWithAuth(path, fetchOptions, baseHeaders, skipAuth, fetchImpl = fetch) {
    const token = skipAuth ? null : await this.getToken();
    const testEmailTo = this.getTestEmailTo?.() || this.testEmailTo;
    const headers = {
      ...baseHeaders,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(testEmailTo ? { "x-staging-email-to": testEmailTo } : {}),
    };

    const url = this.baseUrl + path;
    let res = await fetchImpl(url, { ...fetchOptions, headers });

    // Only attempt a refresh-and-retry when a token was actually attached to
    // this request. A 401 on an unauthenticated request (e.g. a failed login
    // attempt, or any public resource call) is a normal request error, not a
    // "your session expired" event, and must not trigger a refresh/logout.
    if (res.status === 401 && token) {
      const refreshToken = this.getRefreshToken();
      if (refreshToken) {
        let accessToken;
        try {
          ({ accessToken } = await this.auth.refresh(refreshToken, { signal: fetchOptions.signal }));
          // A success without a usable token (e.g. a proxy answering 200 with other
          // JSON) says nothing about the credential: fail this request, keep the
          // session and store nothing. No status, so it is not read as a 401 below.
          if (typeof accessToken !== "string" || !accessToken) {
            throw new Error("Refresh response did not include an access token");
          }
          // The caller gave up (e.g. logout timed out): don't write a late token
          // back into the store or report the session as expired.
          if (fetchOptions.signal?.aborted) throw new Error("Request aborted");
          if (this.onTokenRefreshed) await this.onTokenRefreshed(accessToken);
        } catch (refreshErr) {
          if (fetchOptions.signal?.aborted) throw refreshErr;
          // Only the server saying the refresh credential itself is no good (401:
          // invalid, expired, wrong type or deleted account) ends the session. A
          // network error, a timeout or a 5xx says nothing about the credential, so
          // the user stays signed in and the original request fails like any other.
          if (refreshErr?.status !== 401) throw refreshErr;
          await this.onTokenExpired();
          const err = new Error("Session expired");
          err.status = 401;
          throw err;
        }

        const retryHeaders = { ...headers, Authorization: `Bearer ${accessToken}` };
        res = await fetchImpl(url, { ...fetchOptions, headers: retryHeaders });

        if (res.status === 401) {
          await this.onTokenExpired();
          const err = new Error("Session expired");
          err.status = 401;
          throw err;
        }
      } else {
        await this.onTokenExpired();
      }
    }

    return res;
  }

  async throwIfNotOk(res) {
    if (res.ok) return;
    let body;
    try {
      body = await res.json();
    } catch {
      body = {};
    }
    const err = new Error(body?.error ?? `Request failed with status ${res.status}`);
    err.status = res.status;
    err.body = body;
    throw err;
  }
}
