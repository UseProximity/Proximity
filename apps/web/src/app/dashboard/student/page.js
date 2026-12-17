"use client";

import { useState, useEffect, useRef } from "react";
import { useSession } from "next-auth/react";
import { usePathname, useSearchParams, useRouter } from "next/navigation";
import DeleteAccountButton from "@/components/account/DeleteAccountButton";
import ChangePasswordCard from "@/components/account/ChangePasswordCard";
import Link from "next/link";
import { Plus, LayoutGrid } from "lucide-react";
import { calcAge } from "@/utils/listingFormatters";
import { listingRentRanges } from "@proximity/shared";
import RentRanges from "@/components/listings/RentRanges";
import SubleaseFormPanel from "@/components/listings/SubleaseFormPanel";
import StudentTours from "@/components/proxy/StudentTours";
import useAgentsEnabled from "@/components/proxy/useAgentsEnabled";
import { ListingCard as BrowseCard } from "@/components/listings/MapPopupCard";
import { listingHref, openListingPageOnPhone } from "@/lib/listings/listingLink";
import LeasePrefsControls from "@/components/listings/LeasePrefsControls";
import { useLeasePreferences } from "@/context/LeasePreferencesContext";
import { queueSessionUpdate } from "@/lib/auth/sessionUpdates";

// The listing's price as the browse card shows it, one line per rent basis.
function ListingPrice({ listing }) {
  const rents = listingRentRanges(listing.unitTypes);
  return rents.length ? <RentRanges ranges={rents} suffixClassName="text-xs font-normal" /> : "Contact for Pricing";
}

function SubleaseCard({ listing, onEdit, onDelete, onRemove, deleting }) {
  const router = useRouter();
  const addressBeforeComma = (listing.address || "").split(",")[0].trim();
  const title = listing.title || addressBeforeComma;
  const cityStateZip = (listing.title && listing.title !== addressBeforeComma)
    ? (listing.address || "")
    : (listing.address || "").replace(/^[^,]+,\s*/, "");
  const imageUrl = listing.images?.[0];
  const listingId = listing._id || listing.id;
  const isActive = !listing.unavailable;

  return (
    <div className="relative bg-white rounded-2xl shadow-md overflow-hidden border border-gray-100 flex flex-col">
      <div className="relative">
        {imageUrl ? (
          <img src={imageUrl} alt={listing.address} className="w-full aspect-video object-cover" />
        ) : (
          <div className="w-full aspect-video bg-gray-100 flex items-center justify-center text-gray-400 text-sm">
            No image
          </div>
        )}
        <div className="absolute top-2 left-2">
          <span className="bg-red-600 text-white text-xs font-semibold px-2 py-0.5 rounded-full capitalize">
            {listing.leaseType || "sublease"}
          </span>
        </div>
      </div>
      <div className="p-3 bg-[#fafafa] flex flex-col flex-1">
        <div className="flex items-start justify-between gap-2 mb-2">
          <div className="min-w-0">
            <h3 className="font-bold text-sm text-gray-900 leading-snug truncate">{title}</h3>
            {cityStateZip && <p className="text-xs text-gray-500 mt-0.5 truncate">{cityStateZip}</p>}
          </div>
          <span className="text-red-500 font-bold text-sm whitespace-nowrap flex-shrink-0 text-right">
            <ListingPrice listing={listing} />
          </span>
        </div>
        <div className="flex items-center gap-2 mt-auto pt-2 border-t border-gray-100 flex-wrap">
          <Link
            href={`/browse?listing=${listingId}`}
            onClick={(e) => openListingPageOnPhone(e, router, listingId)}
            className="flex-1 min-w-[4rem] text-center text-xs font-medium text-gray-600 hover:text-gray-900 py-1.5 rounded-md hover:bg-gray-100 transition-colors"
          >
            View
          </Link>
          <button
            onClick={() => onEdit(listing)}
            className="flex-1 min-w-[4rem] text-center text-xs font-medium text-blue-600 hover:text-blue-800 py-1.5 rounded-md hover:bg-blue-50 transition-colors"
          >
            Edit
          </button>
          {/* "Withdraw", not "Delete" — it takes the offering off the market
              and leaves the property alone. See handleWithdrawSublease. */}
          <button
            onClick={() => onDelete(listing)}
            disabled={deleting}
            className="flex-1 min-w-[4rem] text-center text-xs font-medium text-red-600 hover:text-red-800 py-1.5 rounded-md hover:bg-red-50 transition-colors disabled:opacity-50"
          >
            {deleting ? "…" : "Withdraw"}
          </button>
          {/* The permanent one. See handleDeleteSublease. */}
          <button
            onClick={() => onRemove(listing)}
            disabled={deleting}
            className="flex-1 min-w-[4rem] text-center text-xs font-medium text-gray-500 hover:text-red-700 py-1.5 rounded-md hover:bg-red-50 transition-colors disabled:opacity-50"
          >
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Edit Profile Modal ────────────────────────────────────────────────────────

function EditProfileModal({ user, onClose, onSaved }) {
  const { update: updateSession } = useSession();
  const router = useRouter();
  const initialRole = (user.role || "student").toLowerCase();
  /*
   * Bed count, move-in month and lease length. Seeded from the shared copy, which already
   * holds any change made on a listing this visit, and falling back to the
   * dashboard payload until that copy has loaded.
   */
  const leasePrefs = useLeasePreferences();
  const [housing, setHousing] = useState(
    leasePrefs.loaded
      ? leasePrefs.prefs
      : {
          beds: user.preferredBeds ?? [],
          moveIn: user.preferredMoveInDate ?? null,
          months: user.preferredLeaseMonths ?? [],
        }
  );
  const [form, setForm] = useState({
    name: user.name || "",
    birthday: user.birthday
      ? new Date(user.birthday).toISOString().split("T")[0]
      : "",
    gender: (user.gender || "unspecified").toLowerCase(),
    role: initialRole,
    phone: user.phone || "",
    description: user.description || "",
    referralSource: user.referralSource || "",
    emailNotifications:
      user.emailNotifications ?? user.email_notifications !== false,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(user.image || null);
  const fileInputRef = useRef(null);

  function formatPhone(raw) {
    const digits = raw.replace(/\D/g, "").slice(0, 10);
    if (digits.length <= 3) return digits.length ? `(${digits}` : "";
    if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }

  function handleChange(e) {
    const { name, value } = e.target;
    if (name === "phone") {
      setForm((prev) => ({ ...prev, phone: formatPhone(value) }));
    } else {
      setForm((prev) => ({ ...prev, [name]: value }));
    }
  }

  function handlePhotoChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      let imageUrl = user.image || null;
      if (photoFile) {
        const fd = new FormData();
        fd.append("file", photoFile);
        const uploadRes = await fetch("/api/uploadProfilePhoto", {
          method: "POST",
          body: fd,
        });
        if (!uploadRes.ok) throw new Error("Photo upload failed");
        const uploadData = await uploadRes.json();
        imageUrl = uploadData.url;
      }

      const res = await fetch("/api/editProfile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          birthday: form.birthday || undefined,
          preferredMoveInDate: housing.moveIn ?? null,
          preferredLeaseMonths: housing.months ?? [],
          preferredBeds: housing.beds ?? [],
          ...(imageUrl !== undefined && { image: imageUrl }),
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to save");
      }
      const updated = await res.json();
      // Every listing's lease options read the shared copy: bring it up to date.
      leasePrefs.hydrate({
        beds: updated.preferredBeds,
        moveIn: updated.preferredMoveInDate,
        months: updated.preferredLeaseMonths,
      });
      onSaved(updated);

      // If role changed, push the new role into the JWT and route them to
      // the correct dashboard. Without this the session still thinks they're
      // a student and Header + dashboard layout redirects break.
      const newRole = (updated?.role ?? form.role ?? "").toLowerCase();
      if (newRole && newRole !== initialRole) {
        await queueSessionUpdate(() => updateSession({ role: newRole }));
        if (newRole === "landlord") {
          router.replace("/dashboard/landlord");
          return;
        }
        if (newRole === "admin" || newRole === "super") {
          router.replace("/dashboard/admin");
          return;
        }
      }
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 relative max-h-[90vh] overflow-y-auto">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 transition-colors"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>

        <h2 className="text-lg font-bold text-gray-900 mb-5">Edit Profile</h2>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Profile Picture */}
          <div className="flex flex-col items-center gap-2">
            <div
              onClick={() => fileInputRef.current?.click()}
              className="relative w-32 h-32 rounded-full overflow-hidden border-2 border-gray-200 cursor-pointer group"
            >
              {photoPreview ? (
                <img src={photoPreview} alt="Profile" className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full bg-gray-100 flex items-center justify-center">
                  <svg className="w-8 h-8 text-gray-400" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" />
                  </svg>
                </div>
              )}
              <div className="absolute inset-0 bg-black/40 flex items-center justify-center [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 transition-opacity">
                <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6.827 6.175A2.31 2.31 0 0 1 5.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 0 0-1.134-.175 2.31 2.31 0 0 1-1.64-1.055l-.822-1.316a2.192 2.192 0 0 0-1.736-1.039 48.774 48.774 0 0 0-5.232 0 2.192 2.192 0 0 0-1.736 1.039l-.821 1.316Z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 12.75a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0ZM18.75 10.5h.008v.008h-.008V10.5Z" />
                </svg>
              </div>
            </div>
            <button type="button" onClick={() => fileInputRef.current?.click()}
              className="text-xs text-red-500 font-semibold hover:text-red-600">
              {photoPreview ? "Change Photo" : "Add Photo"}
            </button>
            <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoChange} />
          </div>

          {/* Name */}
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Name</label>
            <input type="text" name="name" value={form.name} onChange={handleChange}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-400" />
          </div>

          {/* Birthday + Gender row */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Birthday</label>
              <input type="date" name="birthday" max={new Date().toISOString().split("T")[0]}
                value={form.birthday} onChange={handleChange}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-400" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Gender</label>
              <select name="gender" value={form.gender} onChange={handleChange}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-400">
                <option value="unspecified">Prefer not to say</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>

          {/* Role */}
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">I am a</label>
            <select name="role" value={form.role} onChange={handleChange}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-400">
              <option value="student">Student</option>
              <option value="landlord">Landlord</option>
              {user.role === "super" && <option value="super">Super</option>}
            </select>
          </div>

          {/* No phone field: nothing on Proximity calls or texts anyone, and
              landlords reach students through messages (Wyatt, 2026-10-18). */}

          {/* Bio */}
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Bio</label>
            <textarea name="description" value={form.description} onChange={handleChange} rows={3}
              placeholder="Tell landlords a bit about yourself…"
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-400 resize-none" />
          </div>

          {/* How'd you find us */}
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">How&apos;d you find us?</label>
            <select name="referralSource" value={form.referralSource} onChange={handleChange}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-400">
              <option value="">Not specified</option>
              <option value="Social Media">Social Media</option>
              <option value="A Friend">A Friend</option>
              <option value="Colleague">Colleague</option>
              <option value="On Campus">On Campus</option>
              <option value="Other">Other</option>
            </select>
          </div>

          {/* Housing search: narrows the lease options on every listing. */}
          {form.role === "student" && (
            <div className="rounded-lg border border-gray-200 px-3 py-3">
              <p className="text-sm font-semibold text-gray-800">Housing search</p>
              <p className="text-xs text-gray-500 mt-0.5 mb-2">
                What size, when you want to move in and for how long. Every listing
                opens on the leases that fit.
              </p>
              <LeasePrefsControls
                variant="form"
                idPrefix="profile-lease-prefs"
                value={housing}
                onChange={(patch) => setHousing((prev) => ({ ...prev, ...patch }))}
                onClear={() => setHousing({ beds: [], moveIn: null, months: [] })}
              />
            </div>
          )}

          {/* Email notifications */}
          <div className="flex items-start justify-between gap-3 rounded-lg border border-gray-200 px-3 py-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-gray-800">Email notifications</p>
              <p className="text-xs text-gray-500 mt-0.5">
                Get an email when someone messages you about a listing.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={form.emailNotifications}
              onClick={() =>
                setForm((prev) => ({
                  ...prev,
                  emailNotifications: !prev.emailNotifications,
                }))
              }
              className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                form.emailNotifications ? "bg-red-600" : "bg-gray-200"
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                  form.emailNotifications ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          {error && <p className="text-xs text-red-500">{error}</p>}

          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose}
              className="flex-1 px-4 py-2 rounded-xl border border-gray-200 text-sm font-semibold text-gray-600 hover:bg-gray-50 transition-colors">
              Cancel
            </button>
            <button type="submit" disabled={saving}
              className="flex-1 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold transition-colors disabled:opacity-60">
              {saving ? "Saving…" : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Shared listing card (same style as browse/popular) ──────────────────────

function ListingCard({ listing, badge }) {
  const pathname = usePathname();
  const router = useRouter();
  const addressBeforeComma = (listing.address || "").split(",")[0].trim();
  const title = listing.title || addressBeforeComma;
  const cityStateZip = (listing.title && listing.title !== addressBeforeComma)
    ? (listing.address || "")
    : (listing.address || "").replace(/^[^,]+,\s*/, "");
  const bedValues = listing.unitTypes
    .map((u) => u.bedrooms)
    .filter(Number.isFinite);
  const bathValues = listing.unitTypes
    .map((u) => u.bathrooms)
    .filter(Number.isFinite);
  const bedLabel =
    bedValues.length === 0
      ? "N/A"
      : Math.min(...bedValues) === Math.max(...bedValues)
      ? String(Math.min(...bedValues))
      : `${Math.min(...bedValues)}-${Math.max(...bedValues)}`;
  const bathLabel =
    bathValues.length === 0
      ? "N/A"
      : Math.min(...bathValues) === Math.max(...bathValues)
      ? String(Math.min(...bathValues))
      : `${Math.min(...bathValues)}-${Math.max(...bathValues)}`;
  const imageUrl = listing.images?.[0];
  const imageCount = listing.images?.length || 0;

  return (
    <Link href={`${pathname}?listing=${listing._id}`} onClick={(e) => openListingPageOnPhone(e, router, listing._id)} className="group block">
      <div className="relative bg-white rounded-2xl shadow-md overflow-hidden border border-gray-100 hover:border-red-200 transition-colors duration-200 flex flex-col">
        <div className="relative">
          {imageUrl ? (
            <img src={imageUrl} alt={listing.address} className="w-full aspect-video object-cover" />
          ) : (
            <div className="w-full aspect-video bg-gray-100 flex items-center justify-center text-gray-400 text-sm">
              No image
            </div>
          )}
          {imageCount > 1 && (
            <div className="absolute bottom-3 right-3 bg-black/70 text-white text-xs font-semibold px-2.5 py-1 rounded-full">
              See all {imageCount} photos
            </div>
          )}
          {badge && (
            <div className="absolute top-3 right-3 bg-white rounded-full p-1 shadow-md">
              {badge}
            </div>
          )}
        </div>
        <div className="p-3 bg-[#fafafa] flex flex-col flex-1">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="font-bold text-sm text-gray-900 leading-snug">{title}</h3>
              {cityStateZip && <p className="text-xs text-gray-500 mt-0.5">{cityStateZip}</p>}
            </div>
            <span className="text-red-500 font-bold text-sm whitespace-nowrap flex-shrink-0 text-right">
              <ListingPrice listing={listing} />
            </span>
          </div>
          <div className="mt-auto pt-2">
            <span className="text-gray-500 text-xs">
              {bedLabel} bed {" | "} {bathLabel} bath
              {Array.isArray(listing.leaseAvailability) &&
              listing.leaseAvailability.length > 0
                ? ` | ${listing.leaseAvailability.join(", ")}`
                : ""}
            </span>
          </div>
        </div>
        <div className="absolute bottom-0 left-0 w-0 h-0.5 bg-red-600 transition-[width] duration-300 group-hover:w-full" />
      </div>
    </Link>
  );
}

// Green checkmark badge for contacted cards
const CheckBadge = () => (
  <svg className="w-5 h-5 text-green-500" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
  </svg>
);

// ─── Icon SVGs ────────────────────────────────────────────────────────────────

const BellIcon = ({ className = "w-5 h-5" }) => (
  <svg className={className} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6 6 0 10-12 0v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
  </svg>
);

const ClockIcon = ({ className = "w-5 h-5" }) => (
  <svg className={className} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
  </svg>
);

// ─── Main page ────────────────────────────────────────────────────────────────

const CARDS_PER_PAGE = 2;
const SUBLEASES_PER_PAGE = 4;

export default function StudentDashboardPage({ initialViewAsId } = {}) {
  const agentsOn = useAgentsEnabled();
  const { data: session } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [dbUser, setDbUser] = useState(null);
  const [contactedPage, setContactedPage] = useState(0);
  const [subleasePage, setSubleasePage] = useState(0);
  const [editOpen, setEditOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  /*
   * The old flat sublease form. Editing no longer goes through it — Edit opens
   * the property → unit → lease editor instead — so nothing sets mode "edit" any
   * more. Kept because /add-sublease still renders the same panel, and this
   * modal is the in-dashboard entry point to it.
   */
  const [subleaseModal, setSubleaseModal] = useState(null); // null | { mode: "add" }
  const [deletingId, setDeletingId] = useState(null);

  const notifRef = useRef(null);
  const activityRef = useRef(null);

  // Lock viewAsId on mount — never let URL changes reset it
  const viewAsIdRef = useRef(initialViewAsId ?? searchParams.get("viewAs"));
  const viewAsId = viewAsIdRef.current;
  const isViewingAs = !!viewAsId;

  useEffect(() => {
    const url = isViewingAs
      ? `/api/admin/viewUser?id=${encodeURIComponent(viewAsId)}`
      : "/api/getUser";
    fetch(url)
      .then((r) => r.json())
      .then((data) => {
        if (!data?.error) setDbUser(data);
      })
      .catch(console.error);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps


  // Close dropdowns on outside click
  useEffect(() => {
    function handleClick(e) {
      if (notifRef.current && !notifRef.current.contains(e.target))
        setNotifOpen(false);
      if (activityRef.current && !activityRef.current.contains(e.target))
        setActivityOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const user = {
    _id: dbUser?._id ?? null,
    name: dbUser?.name ?? session?.user?.name ?? null,
    email: dbUser?.email ?? session?.user?.email ?? null,
    image: dbUser?.image ?? session?.user?.image ?? null,
    createdAt: dbUser?.createdAt ?? null,
    numReviews: dbUser?.numReviews ?? 0,
    listings: dbUser?.listings ?? [],
    favorites: dbUser?.favorites ?? [],
    contacted: dbUser?.contacted ?? [],
    birthday: dbUser?.birthday ?? null,
    gender: dbUser?.gender ?? null,
    role: dbUser?.role ?? session?.user?.role ?? "student",
    phone: dbUser?.phone ?? null,
    description: dbUser?.description ?? null,
    preferredMoveInDate: dbUser?.preferredMoveInDate ?? null,
    preferredLeaseMonths: dbUser?.preferredLeaseMonths ?? [],
    preferredBeds: dbUser?.preferredBeds ?? [],
  };

  const contacted = user.contacted;
  const favorites = user.favorites;
  const subleases = user.listings;

  const joinedDate = user.createdAt
    ? new Date(user.createdAt)
    : user._id
    ? new Date(parseInt(user._id.substring(0, 8), 16) * 1000)
    : null;
  const joinedYear = joinedDate
    ? joinedDate.toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : "—";

  const contactedPages = Math.max(1, Math.ceil(contacted.length / CARDS_PER_PAGE));
  const contactedVisible = contacted.slice(
    contactedPage * CARDS_PER_PAGE,
    contactedPage * CARDS_PER_PAGE + CARDS_PER_PAGE
  );

  const subleasePages = Math.max(1, Math.ceil(subleases.length / SUBLEASES_PER_PAGE));
  const subleasesVisible = subleases.slice(
    subleasePage * SUBLEASES_PER_PAGE,
    subleasePage * SUBLEASES_PER_PAGE + SUBLEASES_PER_PAGE
  );

  /*
   * Take a sublease down.
   *
   * This withdraws the OFFERING, never the property. It used to DELETE the
   * listing, which is the building's shared record — and since that endpoint is
   * guarded by property ownership, the button silently did nothing for exactly
   * the people it was for: a student subletting a room in someone else's
   * building. Withdrawing is also the honest verb. The lease row survives as the
   * record of who offered what, so nothing about the sublease is lost and it can
   * be put back.
   */
  async function handleWithdrawSublease(listing) {
    const listingId = listing._id || listing.id;
    const lease =
      (listing.myLeases ?? []).find((l) => l.isActive) ?? listing.myLeases?.[0];

    if (!lease) {
      alert(
        "We couldn't find your sublease at this property. Try reloading the page."
      );
      return;
    }

    if (
      !confirm(
        "Take this sublease down? Students will stop seeing it. The property itself isn't affected, and you can put it back."
      )
    )
      return;

    setDeletingId(listingId);
    try {
      // Withdrawing is an edit, not a delete: the offering stays on record and
      // can be put back. DELETE on this route removes it for good.
      const res = await fetch(`/api/leases/${lease.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: false, unavailable: true }),
      });
      if (res.ok) {
        setDbUser((prev) => ({
          ...prev,
          listings: (prev?.listings ?? []).filter(
            (l) => (l._id || l.id) !== listingId
          ),
        }));
      } else {
        const data = await res.json().catch(() => ({}));
        alert(data.error || "Could not take that sublease down. Please try again.");
      }
    } catch {
      alert("Network error.");
    } finally {
      setDeletingId(null);
    }
  }

  /*
   * Delete a sublease for good, the counterpart to Withdraw. Removes every one
   * of the student's offerings at this property. When they also created the
   * property (a new address typed into the sublease form) and nobody else is
   * on it, the server removes the property too, so a mistyped address doesn't
   * stay in browse with no way to take it down.
   */
  async function handleDeleteSublease(listing) {
    const listingId = listing._id || listing.id;
    const leases = listing.myLeases ?? [];

    if (!leases.length) {
      alert(
        "We couldn't find your sublease at this property. Try reloading the page."
      );
      return;
    }

    if (
      !confirm(
        "Delete this sublease for good? Students stop seeing it and it can't be put back. To take it down for now, use Withdraw instead."
      )
    )
      return;

    setDeletingId(listingId);
    try {
      for (const lease of leases) {
        const res = await fetch(`/api/leases/${lease.id}`, { method: "DELETE" });
        // Already gone counts as done: a retry after a half-finished delete.
        if (!res.ok && res.status !== 404) {
          const data = await res.json().catch(() => ({}));
          alert(data.error || "Could not delete that sublease. Please try again.");
          return;
        }
      }
      setDbUser((prev) => ({
        ...prev,
        listings: (prev?.listings ?? []).filter(
          (l) => (l._id || l.id) !== listingId
        ),
      }));
    } catch {
      alert("Network error.");
    } finally {
      setDeletingId(null);
    }
  }

  function handleSubleaseSuccess() {
    setSubleaseModal(null);
    // Refresh user data to pick up the new/edited listing
    fetch("/api/getUser")
      .then((r) => r.json())
      .then((data) => { if (!data?.error) setDbUser(data); })
      .catch(console.error);
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {isViewingAs && dbUser && (
        <div className="bg-gray-900 text-white px-6 py-2 flex items-center justify-between text-sm">
          <span>
            Viewing as <span className="font-semibold">{dbUser.name || dbUser.email}</span>
            <span className="ml-2 text-gray-400 font-mono text-xs">{dbUser.id}</span>
          </span>
          <a href="/dashboard/admin" className="text-gray-300 hover:text-white underline">← Exit</a>
        </div>
      )}
      <div className="max-w-screen-2xl mx-auto px-4 py-6 md:px-10 md:py-10">
        {/* Title bar */}
        <div className="flex items-center justify-between mb-8">
          <h1 className="text-2xl font-bold text-gray-900">My Account</h1>

          {/* Banner icon dropdowns — mobile only */}
          <div className="flex items-center gap-2 lg:hidden">
            {/* Recent Activity dropdown */}
            <div ref={activityRef}>
              <button
                onClick={() => { setActivityOpen((o) => !o); setNotifOpen(false); }}
                className="p-2 rounded-lg text-gray-500 hover:text-gray-800 hover:bg-gray-100 transition-colors"
                aria-label="Recent Activity"
              >
                <ClockIcon className="w-5 h-5" />
              </button>
              {activityOpen && (
                <div className="fixed left-1/2 -translate-x-1/2 top-24 w-[80vw] bg-white rounded-xl border border-gray-200 shadow-lg z-40 p-4">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <ClockIcon className="w-4 h-4 text-gray-700" />
                      <h3 className="font-semibold text-gray-900 text-sm">Recent Activity</h3>
                    </div>
                    <button onClick={() => setActivityOpen(false)} className="text-gray-400 hover:text-gray-600 transition-colors">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </div>
                  <div className="text-center py-6 text-gray-400 text-sm">No recent activity</div>
                </div>
              )}
            </div>

            {/* Notifications dropdown */}
            <div ref={notifRef}>
              <button
                onClick={() => { setNotifOpen((o) => !o); setActivityOpen(false); }}
                className="p-2 rounded-lg text-gray-500 hover:text-gray-800 hover:bg-gray-100 transition-colors"
                aria-label="Notifications"
              >
                <BellIcon className="w-5 h-5" />
              </button>
              {notifOpen && (
                <div className="fixed left-1/2 -translate-x-1/2 top-24 w-[80vw] bg-white rounded-xl border border-gray-200 shadow-lg z-40 p-4">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <BellIcon className="w-4 h-4 text-gray-700" />
                      <h3 className="font-semibold text-gray-900 text-sm">Notifications</h3>
                    </div>
                    <button onClick={() => setNotifOpen(false)} className="text-gray-400 hover:text-gray-600 transition-colors">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </div>
                  <div className="text-center py-6 text-gray-400 text-sm">No new notifications</div>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="border-b border-gray-200 mb-8" />

        {/* Two-column layout */}
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_2.5fr] gap-10 items-start">
          {/* ── LEFT COLUMN ── */}
          <div className="space-y-5">
            {/* Profile card */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
              <div className="flex flex-col items-center text-center relative">

                {user?.image ? (
                  <img src={user.image} alt={user.name}
                    className="w-32 h-32 rounded-full object-cover border border-gray-200 shadow mb-4" />
                ) : (
                  <div className="w-32 h-32 rounded-full bg-gray-200 flex items-center justify-center mb-4">
                    <svg className="w-10 h-10 text-gray-400" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M12 12c2.7 0 4.8-2.1 4.8-4.8S14.7 2.4 12 2.4 7.2 4.5 7.2 7.2 9.3 12 12 12zm0 2.4c-3.2 0-9.6 1.6-9.6 4.8v2.4h19.2v-2.4c0-3.2-6.4-4.8-9.6-4.8z" />
                    </svg>
                  </div>
                )}

                <h2 className="font-bold text-gray-900 text-xl md:text-2xl leading-tight">{user?.name || "—"}</h2>
                <p className="text-base md:text-lg text-gray-500 mt-0.5 capitalize">{user.role || "Student"}</p>
                {(user.birthday || (user.gender && user.gender !== "unspecified")) && (
                  <p className="text-sm md:text-base text-gray-400 mt-0.5">
                    {[
                      calcAge(user.birthday) != null ? `Age ${calcAge(user.birthday)}` : null,
                      user.gender && user.gender !== "unspecified" ? user.gender : null,
                    ].filter(Boolean).join(" · ")}
                  </p>
                )}
                <p className="text-sm md:text-base text-gray-400 mt-0.5">Washington University in St. Louis</p>

                <div className="w-full border-t border-gray-100 mt-4 pt-4 flex justify-around">
                  <div className="text-center">
                    <p className="font-semibold text-gray-800 text-sm md:text-base">Joined {joinedYear}</p>
                  </div>
                </div>
                <div className="w-full flex justify-around mt-3">
                  <div className="text-center">
                    <p className="font-semibold text-gray-800 text-sm md:text-base">{user?.numReviews ?? 0}</p>
                    <p className="text-xs md:text-sm text-gray-400">Posts</p>
                  </div>
                  <div className="text-center">
                    <p className="font-semibold text-gray-800 text-sm md:text-base">{subleases.length}</p>
                    <p className="text-xs md:text-sm text-gray-400">Subleases</p>
                  </div>
                </div>
                <button
                  onClick={() => setEditOpen(true)}
                  className="mt-4 w-full py-2 text-sm font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
                >
                  Edit Profile
                </button>
              </div>
            </div>

            {/* Notifications card — desktop only */}
            <div className="hidden lg:block bg-white rounded-xl border border-gray-200 shadow-sm p-5">
              <div className="flex items-center gap-2 mb-4">
                <BellIcon className="w-4 h-4 text-gray-700" />
                <h3 className="font-semibold text-gray-900 text-sm">Notifications</h3>
              </div>
              <div className="text-center py-6 text-gray-400 text-sm">No new notifications</div>
            </div>

            {/* Recent Activity card — desktop only */}
            <div className="hidden lg:block bg-white rounded-xl border border-gray-200 shadow-sm p-5">
              <div className="flex items-center gap-2 mb-4">
                <ClockIcon className="w-4 h-4 text-gray-700" />
                <h3 className="font-semibold text-gray-900 text-sm">Recent Activity</h3>
              </div>
              <div className="text-center py-6 text-gray-400 text-sm">No recent activity</div>
            </div>

            {/* Admin Dashboard link — super only */}
            {user.role === "super" && (
              <a href="/dashboard/admin" target="_blank" rel="noopener noreferrer"
                className="block bg-gray-900 hover:bg-gray-800 transition-colors rounded-xl border border-gray-700 shadow-sm p-5 text-center">
                <p className="font-semibold text-white text-sm">Admin Dashboard</p>
                <p className="text-xs text-gray-400 mt-1">Opens in new tab</p>
              </a>
            )}
            {user.role === "super" && (
              <a href="/dashboard/admin/reviews?filter=unverified" target="_blank" rel="noopener noreferrer"
                className="block bg-gray-900 hover:bg-gray-800 transition-colors rounded-xl border border-gray-700 shadow-sm p-5 text-center">
                <p className="font-semibold text-white text-sm">Pending Reviews</p>
                <p className="text-xs text-gray-400 mt-1">Opens in new tab</p>
              </a>
            )}

            {/* Danger zone: not shown while an admin is viewing as another user, since
                the button deletes the signed-in account, not the one being viewed. */}
            {!isViewingAs && <ChangePasswordCard email={user.email} />}
            {!isViewingAs && <DeleteAccountButton variant="card" />}
          </div>

          {/* ── RIGHT COLUMN ── */}
          <div className="space-y-8">
            {/* Tours booked through Proxy (per-listing agents). Renders nothing when there are none. */}
            {agentsOn && <StudentTours />}
            {/* Contacted section */}
            <div>
              <div className="flex items-center gap-2 mb-1">
                <svg className="w-5 h-5 text-gray-700" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
                {/* "Inquiries" once every Proxy question counts as one; until the agents are on it is still "Contacted". */}
                <h2 className="text-lg font-bold text-gray-900">{agentsOn ? "Inquiries" : "Contacted"}</h2>
              </div>
              <div className="border-b border-gray-200 mb-4" />

              {contacted.length === 0 ? (
                <div>
                  <p className="text-sm text-gray-500 mb-6">
                    {agentsOn ? "You haven't asked about any places yet." : "You haven't contacted any leasing agents yet."} Browse listings to get started.
                  </p>
                  <Link href="/browse"
                    className="inline-block px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white text-sm font-semibold rounded-xl transition-colors">
                    Browse Listings
                  </Link>
                </div>
              ) : (
                <>
                  <p className="text-sm text-gray-500 mb-4">
                    Congrats, you&apos;ve reached out to the leasing agent. Check your email and your Proximity messages for updates.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mb-4">
                    {/* The same card as the main page and browse grid (Wyatt, 2026-10-27). */}
                    {contactedVisible.map((listing) => (
                      <BrowseCard key={listing._id} listing={listing} session={session} onCardClick={(id) => router.push(listingHref(id, window.location.pathname))} />
                    ))}
                  </div>
                  {contactedPages > 1 && (
                    <div className="flex items-center gap-1 text-sm">
                      {Array.from({ length: contactedPages }, (_, i) => (
                        <button key={i} onClick={() => setContactedPage(i)}
                          className={`w-7 h-7 rounded flex items-center justify-center transition-colors ${
                            i === contactedPage ? "font-bold text-gray-900 underline" : "text-gray-500 hover:text-gray-800"
                          }`}>
                          {i + 1}
                        </button>
                      ))}
                      {contactedPage < contactedPages - 1 && (
                        <button onClick={() => setContactedPage((p) => Math.min(p + 1, contactedPages - 1))}
                          className="ml-1 text-gray-500 hover:text-gray-800">
                          Next
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Saved Lists section */}
            <div>
              <div className="flex items-center gap-2 mb-1">
                <svg className="w-5 h-5 text-gray-700" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                </svg>
                <h2 className="text-lg font-bold text-gray-900">Saved Lists</h2>
              </div>
              <div className="border-b border-gray-200 mb-4" />

              {favorites.length === 0 ? (
                <div>
                  <p className="text-sm text-gray-500 mb-6">
                    You haven&apos;t saved any listings yet. Heart a listing while browsing to save it here.
                  </p>
                  <Link href="/browse"
                    className="inline-block px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white text-sm font-semibold rounded-xl transition-colors">
                    Browse Listings
                  </Link>
                </div>
              ) : (
                <>
                  <p className="text-sm text-gray-500 mb-4">
                    Psst... Don&apos;t forget about these listings! Follow-up before they get signed!
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mb-5">
                    {favorites.slice(0, 4).map((listing) => (
                      <ListingCard key={listing._id} listing={listing} />
                    ))}
                  </div>
                  {favorites.length > 4 && (
                    <Link href="/browse" className="group relative block w-full rounded-2xl overflow-hidden shadow-md">
                      {favorites[4]?.images?.[0] && (
                        <img src={favorites[4].images[0]} alt="View all saved"
                          className="w-full h-40 object-cover brightness-50" />
                      )}
                      <div className="absolute inset-0 bg-black/50 flex items-center justify-center gap-3">
                        <span className="text-white text-lg font-bold">View All Saved Listings</span>
                        <div className="bg-red-600 rounded-full p-2">
                          <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" />
                          </svg>
                        </div>
                      </div>
                    </Link>
                  )}
                </>
              )}
            </div>

            {/* ── My Subleases section ── */}
            {(user.role === "student" || user.role === "super") && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-2">
                    <svg className="w-5 h-5 text-gray-700" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
                    </svg>
                    <h2 className="text-lg font-bold text-gray-900">My Subleases</h2>
                  </div>
                  <div className="flex items-center gap-2">
                    {/*
                      * Only once they have something to manage. The property
                      * dashboard admits a stake rather than a role, so a student
                      * with a sublease belongs there — but sending one who has
                      * none would just bounce them straight back here.
                      */}
                    {subleases.length > 0 && (
                      <button
                        onClick={() => router.push("/dashboard/landlord?tab=properties")}
                        className="flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-semibold text-gray-700 transition-colors hover:border-red-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <LayoutGrid className="w-4 h-4" />
                        Manage my listings
                      </button>
                    )}
                    <button
                      onClick={() => router.push("/add-sublease")}
                      className="flex items-center gap-1.5 bg-red-600 hover:bg-red-700 text-white text-sm font-semibold px-3 py-1.5 rounded-lg transition-colors"
                    >
                      <Plus className="w-4 h-4" />
                      Add Sublease
                    </button>
                  </div>
                </div>
                <div className="border-b border-gray-200 mb-4" />

                {subleases.length === 0 ? (
                  <div>
                    <p className="text-sm text-gray-500 mb-6">
                      You haven&apos;t posted any subleases yet. Click &ldquo;Add Sublease&rdquo; to list your space.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mb-4">
                      {subleasesVisible.map((listing) => (
                        <SubleaseCard
                          key={listing._id}
                          listing={listing}
                          /*
                            * Edit opens the full property → unit → lease editor
                            * rather than the old flat form. Same screen a
                            * landlord gets, with the same per-level rules: the
                            * building read-only unless they own it, their own
                            * terms editable.
                            */
                          onEdit={(l) =>
                            router.push(
                              `/dashboard/landlord?tab=properties&property=${l._id || l.id}`
                            )
                          }
                          onDelete={handleWithdrawSublease}
                          onRemove={handleDeleteSublease}
                          deleting={deletingId === (listing._id || listing.id)}
                        />
                      ))}
                    </div>
                    {subleasePages > 1 && (
                      <div className="flex items-center gap-1 text-sm">
                        {Array.from({ length: subleasePages }, (_, i) => (
                          <button key={i} onClick={() => setSubleasePage(i)}
                            className={`w-7 h-7 rounded flex items-center justify-center transition-colors ${
                              i === subleasePage ? "font-bold text-gray-900 underline" : "text-gray-500 hover:text-gray-800"
                            }`}>
                            {i + 1}
                          </button>
                        ))}
                        {subleasePage < subleasePages - 1 && (
                          <button onClick={() => setSubleasePage((p) => Math.min(p + 1, subleasePages - 1))}
                            className="ml-1 text-gray-500 hover:text-gray-800">
                            Next
                          </button>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Edit profile modal */}
      {editOpen && (
        <EditProfileModal
          user={user}
          onClose={() => setEditOpen(false)}
          onSaved={(updated) => {
            setDbUser((prev) => ({
              ...prev,
              name: updated.name,
              birthday: updated.birthday,
              gender: updated.gender,
              role: updated.role,
              phone: updated.phone,
              description: updated.description,
              preferredMoveInDate: updated.preferredMoveInDate,
              preferredLeaseMonths: updated.preferredLeaseMonths,
              preferredBeds: updated.preferredBeds,
            }));
          }}
        />
      )}

      {/* Add/Edit sublease modal */}
      {subleaseModal && (
        <SubleaseFormPanel
          listing={subleaseModal.mode === "edit" ? subleaseModal.listing : null}
          onClose={() => setSubleaseModal(null)}
          onSuccess={handleSubleaseSuccess}
          user={user}
        />
      )}
    </div>
  );
}
