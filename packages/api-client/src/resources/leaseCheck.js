// Wraps the Lease Check API (apps/web/src/app/api/lease-check/route.js and
// property/route.js), the same calls web's LeaseCheckClient makes. All need a
// signed-in user. The file bytes go straight to R2 through the presigned URLs
// (see uploads.uploadToPresignedUrl), not through this resource.
export function createLeaseCheckResource(client) {
  return {
    // files: [{ name, type, size }]. Answers { leaseCheckId, presigned: [{ uploadUrl, key }] }.
    presign: (files) =>
      client.request("/api/lease-check", {
        method: "POST",
        body: JSON.stringify({ files }),
      }),

    // Runs the analysis (60-120 s). Answers { leaseCheckId, summary, flags,
    // unreadablePages, property, landlordName, ... }.
    analyze: (leaseCheckId, keys) =>
      client.request("/api/lease-check", {
        method: "PUT",
        body: JSON.stringify({ leaseCheckId, keys }),
      }),

    // The user's last 10 completed checks: { checks }.
    history: () => client.request("/api/lease-check"),

    // Manual correction: { leaseCheckId, address } answers { property };
    // { leaseCheckId, landlordName } answers { landlord }.
    lookupProperty: (body) =>
      client.request("/api/lease-check/property", {
        method: "POST",
        body: JSON.stringify(body),
      }),
  };
}
