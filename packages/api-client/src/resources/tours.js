// Wraps the student's tour routes (apps/web/src/app/api/tours/*): the same calls
// web's ProxyPanel, TourDialog and StudentTours make. All need a signed-in user.
// A tour is { id, listingId, leaseId, status, studentSlots, confirmedSlot, ... }
// (shape() in apps/web/src/lib/agents/tours.js); slots are UTC ISO strings, one
// per one-hour block.
export function createToursResource(client) {
  const act = (tourId, body) =>
    client.request(`/api/tours/${encodeURIComponent(tourId)}`, {
      method: "POST",
      body: JSON.stringify(body),
    });

  return {
    // { tours }: the student's tour requests, newest first.
    list: () => client.request("/api/tours"),

    // { tour }: the student's open request on this listing, or null.
    forListing: (listingId) => client.request(`/api/tours?listingId=${encodeURIComponent(listingId)}`),

    // A new request. The server also posts it into the Proxy conversation
    // named by proxyThreadId. { tour }.
    create: ({ listingId, leaseId = null, slots, proxyThreadId = null }) =>
      client.request("/api/tours", {
        method: "POST",
        body: JSON.stringify({ listingId, leaseId, slots, proxyThreadId }),
      }),

    // New times for an open request. { tour }.
    update: (tourId, slots) => act(tourId, { action: "update", slots }),

    // Cancels a request, open or confirmed. { tour }.
    cancel: (tourId) => act(tourId, { action: "cancel" }),

    // { pattern, slots, booked: [{ at, listing }], phone, email }: the hours this
    // student usually picks and the tours they already have booked.
    availability: () => client.request("/api/tours/availability"),
  };
}
