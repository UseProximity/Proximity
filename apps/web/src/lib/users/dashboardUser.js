import supabase from "@/lib/supabase";
import { savedList } from "@/lib/listings/leasePrefsColumns";
import { LISTING_SELECT as SHARED_LISTING_SELECT } from "@/lib/listings/listingSelect";
import { stripSandboxReviews } from "@/lib/reviewSandbox";
import {
  isLiveLease,
  isPublished,
  unitIsAvailable,
  listingIsUnavailable,
} from "@/lib/listings/unitAvailability";
import { sortUnits } from "@/utils/unitOrder";
import { stripSecrets } from "@/lib/security/secretColumns";

/*
 * The dashboard payload, built once for whoever is being looked at.
 *
 * There are two doors onto the same screen: /api/getUser, which serves the
 * person who logged in, and /api/admin/viewUser, which serves an admin looking
 * at somebody else through "view as". They rendered the same components, so
 * they had to return the same shape, and for a while they did: viewUser began
 * as a copy of getUser.
 *
 * The copy then fell five months behind, and because both halves still ran
 * without erroring nothing ever announced it. By the time it was found, an
 * admin viewing as a landlord was reading a different building than the
 * landlord was. At Kingsland Courtyard the copy showed six 4-bed units, every
 * one of them flagged hidden and carrying no offering; the landlord's own
 * dashboard and browse both showed the one live unit and its lease. Five of
 * those six rows were soft-deleted duplicates the copy's select never filtered,
 * and it never joined unit_leases at all, so there were no offerings to show
 * and no `available` to read.
 *
 * That is the whole reason this module exists. View-as is not a second
 * rendering of the dashboard, it is the same one pointed at another user, and
 * the only way to keep it honest is to leave it no query of its own to drift.
 * Everything the dashboard reads is built here. The routes are doors: they
 * decide WHO may be looked at, and nothing about what is returned.
 */

function amenitiesRowToArray(row) {
  if (!row) return [];
  return [
    "air_conditioning","dishwasher","gym","laundry","mailroom","microwave",
    "oven","parking","pets_allowed","pool","refrigerator","rooftop",
    "storage","stove","study_room",
  ].filter((k) => row[k] === true);
}

function utilitiesRowToArray(row) {
  if (!row) return [];
  return ["electric","gas","heat","water","internet","trash","cable","sewer","cooling"]
    .filter((k) => row[k] === true);
}

function serializeListing(l, currentUserId = null, coOwnerMap = {}, metricsMap = {}) {
  const landlords = Array.isArray(l.listing_landlords) ? l.listing_landlords : [];
  const primaryLandlord = landlords.find((x) => x.is_primary) ?? landlords[0] ?? null;
  const owner = primaryLandlord?.user_id ?? null;

  /*
   * Contact details stay with the people they belong to. The same serializer
   * builds a student's saved and contacted listings (no currentUserId), and the
   * Privacy Policy promises a listing's contact email and phone never reach the
   * browser there. A landlord gets their own, plus the imported ownerless
   * offerings on a property they own, which only they can fix.
   */
  const ownsProperty = !!currentUserId && landlords.some((x) => x.user_id === currentUserId);
  const showLeaseContact = (lease) =>
    !!currentUserId && (lease.owner_id === currentUserId || (!lease.owner_id && ownsProperty));

  const coOwners = landlords
    .filter((x) => x.user_id !== currentUserId)
    .map((x) => ({
      id: x.user_id,
      name: coOwnerMap[x.user_id]?.name ?? null,
      email: coOwnerMap[x.user_id]?.email ?? null,
    }));

  const legitReviews = (l.listing_reviews ?? []).filter(
    (r) => r.legitimacy && !r.deleted_at
  );
  const numReviews = legitReviews.length;
  const rating = numReviews
    ? legitReviews.reduce((s, r) => s + r.rating, 0) / numReviews
    : 0;

  /*
   * Drafts (202610100002) are shown to the people who own them and nobody else.
   * A draft unit belongs to the property's owners and to whoever is letting it;
   * a draft offering belongs to its owner alone, so a landlord sharing a
   * building never sees a competitor's unpublished price. ownsProperty is the
   * same test the contact rules above use.
   */
  const isMine = (lease) => !!currentUserId && lease.owner_id === currentUserId;
  const visibleUnits = (l.listing_units ?? []).filter(
    (u) =>
      !u.deleted_at &&
      (isPublished(u) || ownsProperty || (u.unit_leases ?? []).some(isMine))
  );
  const isDraft = l.published_at === null;
  // A draft unit that arrived with someone else's offering is theirs to
  // publish (see /api/landlord/publish), so it is not the viewer's pending work.
  const addedByOthers = (u) => {
    const leases = (u.unit_leases ?? []).filter((lease) => !lease.deleted_at);
    return leases.length > 0 && !leases.some(isMine);
  };
  // Unpublished additions to a live property. Inside a draft property every
  // row is unpublished by virtue of the property, so nothing is counted there.
  const draftUnitCount = isDraft
    ? 0
    : visibleUnits.filter((u) => !isPublished(u) && !addedByOthers(u)).length;
  const draftLeaseCount = isDraft
    ? 0
    : visibleUnits
        .filter(isPublished)
        .flatMap((u) => u.unit_leases ?? [])
        .filter((lease) => isMine(lease) && !lease.deleted_at && !isPublished(lease)).length;

  /*
   * The viewer's OWN offerings at this property. A property can now carry leases
   * from several landlords, so the dashboard must be able to show a landlord
   * their own terms rather than the building's aggregate — which, at someone
   * else's property, is mostly other people's prices.
   */
  const leasesWhere = (keep) => currentUserId
    ? sortUnits(visibleUnits).flatMap((u) =>
        (u.unit_leases ?? [])
          .filter((lease) => keep(lease) && !lease.deleted_at)
          .map((lease) => ({
            id: lease.id,
            unitId: u.id,
            unitLabel: u.name ?? null,
            bedrooms: u.bedrooms ?? null,
            bathrooms: u.bathrooms ?? null,
            rent: lease.rent != null ? Number(lease.rent) : null,
            rentIsPerPerson: lease.rent_is_per_person ?? null,
            leaseTermMonths: Array.isArray(lease.lease_term_months)
              ? lease.lease_term_months.map(Number)
              : [],
            sublease: !!lease.sublease,
            furnished: lease.furnished ?? null,
            availableFrom: lease.available_from ?? null,
            // The contact block (EditorContact) is read off these: one per
            // landlord per property, so every lease here carries the same one.
            contactName: lease.contact_name ?? l.contact_name ?? "",
            contactEmail: lease.contact_email ?? l.contact_email ?? "",
            contactPhone: lease.contact_phone ?? l.contact_phone ?? "",
            // Saved with the contact block, so it agrees across these too.
            applicationUrl: lease.application_url ?? "",
            description: lease.description ?? "",
            isActive: !!lease.is_active,
            unavailable: !!lease.unavailable,
            /*
             * Whether this offering is on the market, by the same definition
             * browse uses. is_active and unavailable are two halves of one
             * answer and reading either alone gets it wrong: a withdrawal sets
             * both, and the dashboard used to test is_active by itself — which
             * is how "Withdraw" stayed on screen after a withdrawal and, worse,
             * re-withdrew the same lease when pressed again.
             */
            isLive: isLiveLease(lease) && isPublished(u),
            isDraft: !isPublished(lease) || !isPublished(u),
          }))
      )
    : [];
  const myLeases = leasesWhere((lease) => lease.owner_id === currentUserId);
  /*
   * What the contact block (EditorContact) writes to: their own leases, plus
   * imported ownerless ones on a property they own, the same rows
   * showLeaseContact lets them see. Without these an owner whose building was
   * imported had a greyed-out application field and could never add a link.
   */
  const contactLeases = leasesWhere(
    (lease) => lease.owner_id === currentUserId || (!lease.owner_id && ownsProperty)
  );

  return {
    _id: l.id?.toString(),
    id: l.id,
    myLeases,
    contactLeases,
    isDraft,
    draftUnitCount,
    draftLeaseCount,
    title: l.title ?? null,
    address: l.address,
    description: l.description ?? null,
    unitTypes: sortUnits(visibleUnits).map((u) => {
      // Live offerings only — a withdrawn lease (unavailable) is not this unit's
      // current price, and showing one on the dashboard misreports the listing.
      const activeLease = (u.unit_leases ?? []).find(
        (lease) => isLiveLease(lease)
      );
      return {
        id: u.id,
        rent: activeLease?.rent != null ? Number(activeLease.rent) : null,
        area: u.area != null ? Number(u.area) : null,
        bedrooms: u.bedrooms != null ? Number(u.bedrooms) : null,
        bathrooms: u.bathrooms != null ? Number(u.bathrooms) : null,
        name: u.name ?? null,
        sortOrder: u.sort_order ?? null,
        floorPlanImageUrl: u.floor_plan_image_url ?? null,
        leaseTermMonths: Array.isArray(activeLease?.lease_term_months)
          ? activeLease.lease_term_months.map(Number)
          : [],
        available: unitIsAvailable(u),
        isDraft: !isPublished(u),
        draftByOther: !isPublished(u) && addedByOthers(u),
        /*
         * EVERY offering on this unit, not just the first live one. A unit can
         * carry competing leases from different landlords, so a dashboard that
         * shows one rent per unit is describing a listing that doesn't exist —
         * and gives a landlord no way to find the offering that is actually
         * theirs. `mine` is what the UI gates editing on; the API re-checks it.
         *
         * Withdrawn offerings included. The dashboard's Withdraw button clears
         * is_active, and this list used to drop anything not active, so a
         * withdrawn offering vanished from the editor: the unit read "No
         * offerings on this unit yet" while its footer said to restore one
         * above. The Icon went live with 13 withdrawn floor plans and no way to
         * publish any of them from the editor. Only deleted offerings are
         * hidden; withdrawn ones sort last and carry a Publish again button.
         */
        leases: (u.unit_leases ?? [])
          .filter((lease) => !lease.deleted_at && (isPublished(lease) || isMine(lease)))
          .map((lease) => ({
            id: lease.id,
            isDraft: !isPublished(lease),
            rent: lease.rent != null ? Number(lease.rent) : null,
            rentIsPerPerson: lease.rent_is_per_person ?? null,
            sublease: !!lease.sublease,
            // Withdrawn by either route: the editor's checkbox sets unavailable
            // alone, the dashboard button clears is_active as well. One flag
            // so the editor reads both the same way. Not isLiveLease: that also
            // asks whether the row is published, and a draft is not withdrawn,
            // it has simply never been put up.
            unavailable: !lease.is_active || !!lease.unavailable,
            furnished: lease.furnished ?? null,
            availableFrom: lease.available_from ?? null,
            leaseTermMonths: Array.isArray(lease.lease_term_months)
              ? lease.lease_term_months.map(Number)
              : [],
            // The offering's own contact and blurb, falling back to the
            // property's for leases that predate them. The editor opens on
            // these, so leaving them unselected showed a landlord an empty
            // contact box and lost the value on the next save.
            ...(showLeaseContact(lease)
              ? {
                  contactEmail: lease.contact_email ?? l.contact_email ?? "",
                  contactPhone: lease.contact_phone ?? l.contact_phone ?? "",
                }
              : {}),
            description: lease.description ?? "",
            mine: !!currentUserId && lease.owner_id === currentUserId,
            // An imported offering with no account behind it. Its contact can be
            // fixed by the property's owner (api/leases/[leaseId]/contact).
            ownerless: !lease.owner_id,
            landlordName: lease.contact_name ?? l.contact_name ?? null,
          }))
          .sort((a, b) => {
            // Live before withdrawn, then cheapest first.
            if (a.unavailable !== b.unavailable) return a.unavailable ? 1 : -1;
            if (a.rent == null) return 1;
            if (b.rent == null) return -1;
            return a.rent - b.rent;
          }),
      };
    }),
    leaseType: l.lease_type ?? null,
    leaseStructure: l.lease_structure ?? null,
    leaseAvailability: Array.isArray(l.lease_availability) ? l.lease_availability : [],
    moveInDate: l.move_in_date ? new Date(l.move_in_date).toISOString() : null,
    homeType: l.home_types?.label ?? null,
    amenities: amenitiesRowToArray(l.listing_amenities),
    customAmenities: (l.listing_custom_amenities ?? []).map((a) => a.label).filter(Boolean),
    furnished: l.furnished ?? false,
    utilitiesIncluded: utilitiesRowToArray(l.listing_utilities),
    subleaseFriendly: l.sublease_friendly ?? false,
    twentyOnePlus: l.twenty_one_plus ?? false,
    /*
     * What a STUDENT sees. There is no owner-level "hide" to report any more:
     * a property is available when something on it is actually for rent, and
     * withdrawing the last offering is what takes it off the market. The
     * dashboard used to render its green "Available" badge straight off
     * `listings.unavailable` while browse hid the same property for having no
     * live offering, and 721 Limit spent three weeks that way, invisible and
     * reported healthy.
     */
    unavailable: listingIsUnavailable(l),
    minRent: l.min_rent != null ? Number(l.min_rent) : null,
    maxRent: l.max_rent != null ? Number(l.max_rent) : null,
    minBathrooms: l.min_bathrooms != null ? Number(l.min_bathrooms) : null,
    maxBathrooms: l.max_bathrooms != null ? Number(l.max_bathrooms) : null,
    minBedrooms: l.min_bedrooms != null ? Number(l.min_bedrooms) : null,
    maxBedrooms: l.max_bedrooms != null ? Number(l.max_bedrooms) : null,
    minArea: l.min_area != null ? Number(l.min_area) : null,
    maxArea: l.max_area != null ? Number(l.max_area) : null,
    images: (l.listing_images ?? [])
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      .map((i) => i.url),
    /*
     * Photos as the dashboard has to manage them: by scope, with the id needed
     * to delete one and a flag for whether this landlord may move it. A flat
     * list of URLs cannot express "these are the building's, those are Apt 1W's,
     * and that one is a competitor's you may see but not touch".
     */
    photos: (l.listing_images ?? [])
      .slice()
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      .map((i) => ({
        id: i.id,
        url: i.url,
        // The units this photo is tagged with. One gallery per property, so a
        // photo can show several units, or none (the building itself).
        unitIds: (i.listing_image_units ?? []).map((t) => t.unit_id),
        mine: !!currentUserId && i.owner_id === currentUserId,
      })),
    // The listing's one video (lib/listings/listingVideo.js), managed beside the photos.
    videoUrl: l.video_url ?? null,
    videoLoopUrl: l.video_loop_url ?? null,
    rating,
    numReviews,
    numClicks: metricsMap[l.id] ?? 0,
    numSaves: 0,
    // Only on the viewer's own listings (see showLeaseContact). The name is
    // public on the listing page, so it stays.
    ...(currentUserId
      ? { contactEmail: l.contact_email ?? null, contactPhone: l.contact_phone ?? null }
      : {}),
    contactName: l.contact_name ?? null,
    owner,
    coOwners,
    latitude: l.latitude,
    longitude: l.longitude,
    createdAt: l.created_at ? new Date(l.created_at).toISOString() : null,
  };
}

/*
 * The dashboard reads through the SHARED select rather than a copy of it.
 *
 * It had its own, and the copy silently fell behind: it never fetched
 * unit_leases.owner_id, so `lease.owner_id === currentUserId` was false for
 * every row and myLeases came back empty — which made a lease-only landlord's
 * own units invisible on their dashboard while the same data rendered fine
 * everywhere that used the shared list. Two selects over one table will drift
 * again; one will not.
 *
 * The dashboard needs a few columns the renter-facing surfaces don't (the
 * denormalised min/max aggregates, custom amenities, floor plans), so they are
 * appended rather than duplicated.
 */
const LISTING_SELECT = `
  ${SHARED_LISTING_SELECT},
  min_rent, max_rent, min_bedrooms, max_bedrooms,
  min_bathrooms, max_bathrooms, min_area, max_area,
  listing_custom_amenities!listing_id(label)
`.trim();

/**
 * Build the dashboard payload for one user, identified however the caller
 * happens to hold them.
 *
 * `email` is how a logged-in session identifies itself, since provider ids
 * differ between auth methods and the email does not. `id` is how an admin
 * names somebody else. They resolve to the same row and the same payload; only
 * the lookup differs.
 *
 * Returns null when there is no such user, so the caller can 404 it.
 */
export async function buildDashboardUser({ email, id } = {}) {
  if (!email && !id) return null;

  const query = supabase
    .from("users")
    // The role NAME, not just role_id. Callers were reading `user.role` and
    // finding it undefined, and the dashboard's fallback turned every such
    // user into a landlord — which is now load-bearing, since students reach
    // that dashboard too and the landlord-only tabs key off this.
    .select("*, roles!role_id(name)");

  const { data: row, error: userError } = await (
    id ? query.eq("id", id) : query.eq("email", email)
  ).maybeSingle();

  if (userError || !row) return null;

  // The whole row is spread into the payload below (and sent to the browser, the
  // mobile app and read-only staff using "view as"), so credentials come out
  // here: the password hash and every reset/verification/setup token (see
  // stripSecrets), plus apple_sub, which is Apple's identifier for the person.
  // Every other column is passed through as before.
  const { apple_sub: _appleSub, ...user } = stripSecrets(row);

  const userId = user.id;

  // Fetch interaction type IDs for favorite and contacted
  const [{ data: favTypeRow }, { data: contactedTypeRow }] = await Promise.all([
    supabase.from("interaction_types").select("id").eq("name", "saved").single(),
    supabase.from("interaction_types").select("id").eq("name", "contacted").single(),
  ]);
  const favoriteTypeId = favTypeRow?.id;
  const contactedTypeId = contactedTypeRow?.id;

  // Fetch favorite and contacted listing IDs, plus own listing IDs — all in parallel
  const [
    { data: favInteractions },
    { data: contactedInteractions },
    { data: ownedRows },
    { data: leasedRows },
  ] = await Promise.all([
    favoriteTypeId
      ? supabase
          .from("user_listing_interactions")
          .select("listing_id")
          .eq("user_id", userId)
          .eq("interaction_type_id", favoriteTypeId)
      : Promise.resolve({ data: [] }),
    contactedTypeId
      ? supabase
          .from("user_listing_interactions")
          .select("listing_id")
          .eq("user_id", userId)
          .eq("interaction_type_id", contactedTypeId)
      : Promise.resolve({ data: [] }),
    // Property-level ownership. Lease-level ownership is unioned in below.
    supabase
      .from("listing_landlords")
      .select("listing_id")
      .eq("user_id", userId),
    /*
     * Properties where the landlord owns an OFFERING rather than the property
     * record — the case created by attaching a lease to someone else's
     * listing. Without this their own listing vanishes from the dashboard the
     * moment they publish it. Whether they may edit the property itself is a
     * separate question, answered by lib/listings/ownership.js.
     */
    supabase
      .from("unit_leases")
      .select("id, listing_units!unit_id(listing_id, deleted_at)")
      .eq("owner_id", userId)
      .is("deleted_at", null),
  ]);

  const favoriteIds = (favInteractions ?? []).map((r) => r.listing_id);
  const contactedIds = (contactedInteractions ?? []).map((r) => r.listing_id);
  /*
   * Which KIND of ownership the landlord has at each property. A lease owner
   * belongs on the dashboard, but must not be offered Edit/Delete — those act
   * on the shared property record (PATCH replaces every unit, DELETE removes
   * the listing) and would 403. See lib/listings/ownership.js.
   * Property ownership wins when someone holds both; it is strictly broader.
   */
  const ownershipById = new Map();
  for (const r of leasedRows ?? []) {
    const u = r.listing_units;
    if (u?.listing_id && !u.deleted_at) ownershipById.set(u.listing_id, "lease");
  }
  for (const r of ownedRows ?? []) {
    if (r.listing_id) ownershipById.set(r.listing_id, "property");
  }
  const ownedIds = [...ownershipById.keys()];

  // Fetch full listing data for all three sets in parallel, plus all-time click metrics for owned listings
  const [
    { data: favListings },
    { data: contactedListings },
    { data: ownListings },
    { data: clicksMetrics },
  ] = await Promise.all([
    favoriteIds.length > 0
      ? supabase.from("listings").select(LISTING_SELECT).in("id", favoriteIds).is("deleted_at", null)
      : Promise.resolve({ data: [] }),
    contactedIds.length > 0
      ? supabase.from("listings").select(LISTING_SELECT).in("id", contactedIds).is("deleted_at", null)
      : Promise.resolve({ data: [] }),
    ownedIds.length > 0
      ? supabase.from("listings").select(LISTING_SELECT).in("id", ownedIds).is("deleted_at", null)
      : Promise.resolve({ data: [] }),
    ownedIds.length > 0
      ? supabase
          .from("listing_metrics_daily")
          .select("listing_id, metric_types(name), count")
          .in("listing_id", ownedIds)
      : Promise.resolve({ data: [] }),
  ]);

  // Review sandbox accounts' reviews are not part of any listing's rating here.
  await stripSandboxReviews([...(favListings ?? []), ...(contactedListings ?? []), ...(ownListings ?? [])]);

  const metricsMap = {};
  for (const m of clicksMetrics ?? []) {
    if (m.metric_types?.name === "clicks") {
      metricsMap[m.listing_id] = (metricsMap[m.listing_id] ?? 0) + m.count;
    }
  }

  // Collect all co-landlord IDs across own listings (other landlords sharing these listings)
  const coOwnerIds = new Set();
  for (const l of ownListings ?? []) {
    for (const ll of (l.listing_landlords ?? [])) {
      if (ll.user_id !== userId) coOwnerIds.add(ll.user_id);
    }
  }
  let coOwnerMap = {};
  if (coOwnerIds.size > 0) {
    const { data: coOwnerUsers } = await supabase
      .from("users")
      .select("id, name, email")
      .in("id", [...coOwnerIds]);
    for (const u of coOwnerUsers ?? []) coOwnerMap[u.id] = u;
  }

  const safeFavorites = (favListings ?? []).map((l) => serializeListing(l));
  const safeFavoritesIds = safeFavorites.map((f) => f._id);

  const safeContacted = (contactedListings ?? []).map((l) => serializeListing(l));
  const safeContactedIds = safeContacted.map((l) => l._id);

  const safeListings = (ownListings ?? []).map((l) => ({
    ...serializeListing(l, userId, coOwnerMap, metricsMap),
    ownership: ownershipById.get(l.id) ?? "lease",
  }));
  const listingsIds = safeListings.map((l) => l._id);

  return {
    ...user,
    roles: undefined, // flattened into `role` below
    role: user.roles?.name ?? null,
    _id: user.id?.toString(),
    // Prefer camelCase for clients; snake_case remains via the spread above.
    emailNotifications: user.email_notifications !== false,
    // The student's move-in month, lease lengths and bed counts (see /api/account/lease-preferences).
    preferredMoveInDate: user.preferred_move_in_date ?? null,
    preferredLeaseMonths: savedList(user.preferred_lease_months_list, user.preferred_lease_months),
    preferredBeds: savedList(user.preferred_beds_list, user.preferred_beds),
    favorites: safeFavorites,
    favoritesIds: safeFavoritesIds,
    listings: safeListings,
    contacted: safeContacted,
    contactedIds: safeContactedIds,
    listingsIds,
    createdAt: user.created_at ? new Date(user.created_at).toISOString() : null,
    updatedAt: user.updated_at ? new Date(user.updated_at).toISOString() : null,
  };
}

/*
 * One listing in the dashboard's own shape, for the import workspace.
 *
 * The workspace mounts the same editor the dashboard does, so it needs the
 * same object: units with their offerings, photos by scope, draft flags, and
 * `ownership`. Built here, by the same serializer, for the same reason the
 * dashboard and view-as share one: a second copy would drift.
 */
export async function loadDashboardListing({ listingId, userId }) {
  const { data: l } = await supabase
    .from("listings")
    .select(LISTING_SELECT)
    .eq("id", listingId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!l) return null;
  await stripSandboxReviews([l]);
  const landlords = (l.listing_landlords ?? []).map((x) => x.user_id);
  const holdsLease = (l.listing_units ?? []).some((u) => (u.unit_leases ?? []).some((lease) => lease.owner_id === userId && !lease.deleted_at));
  if (!landlords.includes(userId) && !holdsLease) return null;
  const coOwnerIds = landlords.filter((id) => id !== userId);
  let coOwnerMap = {};
  if (coOwnerIds.length) {
    const { data: users } = await supabase.from("users").select("id, name, email").in("id", coOwnerIds);
    for (const u of users ?? []) coOwnerMap[u.id] = u;
  }
  return {
    ...serializeListing(l, userId, coOwnerMap, {}),
    ownership: landlords.includes(userId) ? "property" : "lease",
  };
}
