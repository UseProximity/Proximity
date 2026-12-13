// Wraps the Proxy routes a student uses (apps/web/src/app/api/proxy/threads/*)
// and GET /api/agents/enabled: the same calls web's ProxyPanel makes. Proxy is
// one conversation per listing per person; every route here accepts a mobile
// Bearer token (lib/agents/access.js proxyActor).
const threadPath = (threadId) => `/api/proxy/threads/${encodeURIComponent(threadId)}`;

export function createProxyResource(client) {
  return {
    // { enabled }: whether Proxy is switched on at all (LISTING_AGENTS_ENABLED).
    enabled: () => client.request("/api/agents/enabled"),

    // Opens the listing's conversation, starting it if there is none, and marks
    // it read. { thread: { id, listingId, leaseId, ... }, messages, testMode,
    // existingChat }. A 404 { error } when Proxy is off for the listing.
    openThread: ({ listingId, leaseId = null }) =>
      client.request("/api/proxy/threads", {
        method: "POST",
        body: JSON.stringify({ listingId, leaseId }),
      }),

    // { thread, messages }: the conversation as it is now. Marks it read.
    getThread: (threadId) => client.request(threadPath(threadId)),

    // Moves the conversation onto another lease of the listing. { leaseId,
    // message }: message is the "Now answering about ..." line, or null.
    switchLease: (threadId, leaseId) =>
      client.request(`${threadPath(threadId)}/lease`, {
        method: "POST",
        body: JSON.stringify({ leaseId }),
      }),

    // Reports one of Proxy's answers. { ok: true }; 429 after several a day.
    report: (threadId, messageId) =>
      client.request(`${threadPath(threadId)}/report`, {
        method: "POST",
        body: JSON.stringify({ messageId }),
      }),

    /*
     * A question to Proxy. Resolves with { messages, outcome, intent,
     * questionIds }, the saved messages included. With a stream-capable fetch
     * the reply streams: onDelta gets each new piece of its text as it is
     * written. Without one, the plain JSON answer the route gives the app.
     *
     * Throws like request() for a refusal before Proxy starts (404, 429, ...).
     * A failure Proxy reports in the stream throws with `.body` = { error, code }
     * and `.proxyError`. A stream that ends with neither "done" nor "error", or
     * whose read fails part way (the connection dropped), throws with `.cutOff`. The question may already be
     * saved in any of these cases: the caller looks before offering a resend.
     */
    async sendMessage(threadId, { body, leaseId = null }, { onDelta, signal } = {}) {
      const options = { method: "POST", body: JSON.stringify({ body, leaseId }), signal };
      if (!client.streamFetch) return client.request(`${threadPath(threadId)}/messages`, options);

      let final = null;
      await client.requestNdjson(`${threadPath(threadId)}/messages`, options, (line) => {
        if (final) return;
        if (line?.type === "delta") {
          if (typeof line.text === "string" && line.text) onDelta?.(line.text);
        } else if (line?.type === "done" || line?.type === "error") {
          final = line;
        }
      });
      if (!final) {
        const err = new Error("The answer was cut off");
        err.cutOff = true;
        throw err;
      }
      if (final.type === "error") {
        const err = new Error(final.error ?? "Proxy could not answer");
        err.body = { error: final.error ?? null, code: final.code ?? null };
        err.proxyError = true;
        throw err;
      }
      const { type, ...done } = final;
      return done;
    },
  };
}
