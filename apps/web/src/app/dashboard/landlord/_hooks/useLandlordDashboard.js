"use client";

import { useState, useEffect, useRef } from "react";
import { useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { queueSessionUpdate } from "@/lib/auth/sessionUpdates";

export function useLandlordDashboard({ initialViewAsId } = {}) {
  const [activeView, setActiveView] = useState("profile");
  const [selectedProperty, setSelectedProperty] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [user, setUser] = useState(null);

  const [coOwnersModal, setCoOwnersModal] = useState(null); // null | listing
  const [leaseModal, setLeaseModal] = useState(null); // null | { property, lease }
  const [profileUpdatePrompt, setProfileUpdatePrompt] = useState(null); // null | { name?, email?, phone? }
  const [updatingProfile, setUpdatingProfile] = useState(false);

  const { update: updateSession } = useSession();
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: "",
    companyName: "",
    phone: "",
    description: "",
    birthday: "",
    gender: "unspecified",
    referralSource: "",
    role: "landlord",
    emailNotifications: true,
  });

  const router = useRouter();
  const searchParams = useSearchParams();
  // Read viewAsId once and lock it — never let URL changes reset it
  const viewAsIdRef = useRef(initialViewAsId ?? searchParams.get("viewAs"));
  const viewAsId = viewAsIdRef.current;
  const isViewingAs = !!viewAsId;
  const initializedFromUrl = useRef(false);

  useEffect(() => {
    fetchUser();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /*
   * The student-view popup (GlobalListingModal, mounted in the root layout) can
   * publish a draft from its preview strip. It lives outside this tree, so it
   * announces the publish on window and the dashboard reloads itself the same
   * way it does after its own Publish button.
   */
  useEffect(() => {
    const onPublished = () => fetchUser();
    window.addEventListener("proximity:listing-published", onPublished);
    return () => window.removeEventListener("proximity:listing-published", onPublished);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // restore tab + selected listing from URL on initial load
  useEffect(() => {
    if (!user || initializedFromUrl.current) return;
    initializedFromUrl.current = true;
    const params = new URLSearchParams(window.location.search);
    // "payments" is the Billing tab's old name, still in emails already sent (2026-11-07).
    const raw = params.get("tab");
    const tab = raw === "payments" ? "billing" : raw;
    if (raw === "payments") {
      params.set("tab", "billing");
      window.history.replaceState(null, "", `?${params.toString()}${window.location.hash}`);
    }
    const propertyId = params.get("property");
    if (tab) setActiveView(tab);
    if (tab === "drafts") setReturnView("drafts");
    if (propertyId) {
      const listing = user.listings?.find(
        (l) => l._id === propertyId || l.id === propertyId
      );
      if (listing) setSelectedProperty(listing);
    }
  }, [user]);

  // Keep selectedProperty in sync with the freshest user.listings so that
  // re-opening the edit modal after a save shows the updated data.
  useEffect(() => {
    if (!selectedProperty || !user?.listings) return;
    const fresh = user.listings.find(
      (l) => l._id === selectedProperty._id || l.id === selectedProperty.id
    );
    if (fresh && fresh !== selectedProperty) setSelectedProperty(fresh);
  }, [user, selectedProperty]);

  // keep form in sync when user loads
  useEffect(() => {
    if (!user) return;
    setForm({
      name: user.name || "",
      companyName: user.company_name || "",
      phone: user.phone || "",
      description: user.description || "",
      birthday: user.birthday
        ? new Date(user.birthday).toISOString().split("T")[0]
        : "",
      gender: user.gender || "unspecified",
      referralSource: user.referralSource || user.referral_source || "",
      role: (user.role || "landlord").toLowerCase(),
      emailNotifications:
        user.emailNotifications ?? user.email_notifications !== false,
    });
  }, [user]);

  const fetchUser = async () => {
    try {
      const url = isViewingAs
        ? `/api/admin/viewUser?id=${encodeURIComponent(viewAsId)}`
        : `/api/getUser`;
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Failed to fetch user: ${response.statusText}`);
      }
      setUser(await response.json());
    } catch (error) {
      console.error("Error fetching User:", error);
    }
  };

  // helpers for form
  const onChange = (e) => {
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: value }));
  };

  const cancelEdit = () => {
    setIsEditing(false);
    // reset to server values
    if (user) {
      setForm({
        name: user.name || "",
        companyName: user.company_name || "",
        phone: user.phone || "",
        description: user.description || "",
        birthday: user.birthday
          ? new Date(user.birthday).toISOString().split("T")[0]
          : "",
        gender: user.gender || "unspecified",
        referralSource: user.referralSource || user.referral_source || "",
        role: (user.role || "landlord").toLowerCase(),
        emailNotifications:
          user.emailNotifications ?? user.email_notifications !== false,
      });
    }
  };

  const saveProfile = async () => {
    try {
      setSaving(true);
      const initialRole = (user?.role || "landlord").toLowerCase();
      const res = await fetch("/api/editProfile", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          name: form.name?.trim(),
          companyName: form.companyName?.trim() ?? "",
          phone: form.phone?.trim(),
          description: form.description?.trim(),
          birthday: form.birthday || null,
          gender: form.gender || "unspecified",
          referralSource: form.referralSource || "",
          role: form.role,
          emailNotifications: !!form.emailNotifications,
        }),
      });
      if (!res.ok) throw new Error(`Save failed: ${res.status}`);
      const updated = await res.json();
      setUser(updated);
      setIsEditing(false);
      const newRole = (updated?.role ?? form.role ?? "").toLowerCase();
      if (newRole && newRole !== initialRole) {
        await queueSessionUpdate(() => updateSession({ role: newRole }));
        if (newRole === "student") {
          router.replace("/dashboard/student");
          return;
        }
        if (newRole === "parent" || newRole === "other") {
          router.replace("/dashboard/student");
          return;
        }
        if (newRole === "super" || newRole === "admin") {
          router.replace("/dashboard/admin");
          return;
        }
      }
    } catch (e) {
      console.error(e);
      alert("Couldn't save your profile. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleAddListing = () => router.push("/add-listing");
  const handleManageCoOwners = (listing) => setCoOwnersModal(listing);
  const handleDeleteListing = async (property) => {
    if (
      !confirm(
        `Delete "${property.title || property.address}"? This cannot be undone.`
      )
    )
      return;
    try {
      const res = await fetch(
        `/api/landlord/listings/${property._id || property.id}`,
        {
          method: "DELETE",
        }
      );
      if (res.ok) {
        setUser((prev) => ({
          ...prev,
          listings: prev.listings.filter(
            (l) => l._id !== property._id && l.id !== property.id
          ),
        }));
      } else {
        alert("Could not delete listing. Please try again.");
      }
    } catch {
      alert("Network error.");
    }
  };

  /*
   * Lease-level controls, for a landlord whose stake here is an OFFERING rather
   * than the property record. These hit /api/leases/[leaseId], which is scoped
   * to the caller's own lease — unlike the property routes above, which replace
   * the whole unit set and would (rightly) 403 them.
   */
  const handleEditLease = (property) => {
    const lease = (property.myLeases ?? []).find((x) => x.isActive) ?? property.myLeases?.[0];
    if (!lease) {
      alert("We couldn't find your listing at this property. Try reloading.");
      return;
    }
    setLeaseModal({ property, lease });
  };

  const handleWithdrawLease = async (property) => {
    /*
     * The lease that is actually ON the market — not merely is_active, which a
     * withdrawn lease can still be. Picking by is_active alone found a withdrawn
     * lease, fell through to myLeases[0] when it found none, and re-withdrew the
     * same offering: a write that changed nothing, on a card that looked the
     * same afterwards. A landlord reported it as the button doing nothing, and
     * pressed it twice more.
     */
    const lease = (property.myLeases ?? []).find((x) => x.isLive);
    if (!lease) {
      alert("That listing is already withdrawn.");
      return;
    }
    const where = lease.unitLabel ? `your listing for ${lease.unitLabel}` : "your listing";
    if (
      !confirm(
        `Withdraw ${where} at ${property.title || property.address}? Students stop seeing your price, terms and contact details, and can no longer enquire. The building stays on the site as unavailable, and your unit and photos are kept — you can publish it again whenever you like.`
      )
    )
      return;
    try {
      // Withdrawing is an edit, not a delete: the offering stays on record and
      // can be put back. DELETE on this route removes it for good.
      const res = await fetch(`/api/leases/${lease.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: false, unavailable: true }),
      });
      if (res.ok) {
        // Withdrawn, not deleted — the lease row survives as the ownership
        // record, so the property stays on their dashboard, now with no live
        // offering. Refetch rather than guess at the new shape.
        await fetchUser();
      } else {
        const data = await res.json().catch(() => ({}));
        alert(data.error || "Could not withdraw your listing. Please try again.");
      }
    } catch {
      alert("Network error.");
    }
  };

  /*
   * Put a withdrawn offering back on the market — the inverse of the above, and
   * the reason withdrawing is safe to do. Without it the only way back was the
   * lease editor, which does not say that withdrawal is what it is undoing.
   */
  const handleRepublishLease = async (property) => {
    const lease = (property.myLeases ?? []).find((x) => !x.isLive);
    if (!lease) {
      alert("We couldn't find a withdrawn listing at this property. Try reloading.");
      return;
    }
    try {
      const res = await fetch(`/api/leases/${lease.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: true, unavailable: false }),
      });
      if (res.ok) {
        await fetchUser();
      } else {
        const data = await res.json().catch(() => ({}));
        alert(data.error || "Could not publish your listing. Please try again.");
      }
    } catch {
      alert("Network error.");
    }
  };

  const handleProfileUpdate = async (shouldUpdate) => {
    if (!shouldUpdate) {
      setProfileUpdatePrompt(null);
      return;
    }
    setUpdatingProfile(true);
    try {
      await fetch("/api/editProfile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(profileUpdatePrompt.name && { name: profileUpdatePrompt.name }),
          ...(profileUpdatePrompt.email && {
            email: profileUpdatePrompt.email,
          }),
        }),
      });
      await fetchUser();
    } catch {
      // non-fatal — proceed regardless
    } finally {
      setUpdatingProfile(false);
      setProfileUpdatePrompt(null);
    }
  };

  const handleNavigation = (key) => {
    // On desktop only the content column scrolls (page.js); on mobile, the window.
    document.getElementById("landlord-dashboard-main")?.scrollTo({ top: 0, behavior: "smooth" });
    window.scrollTo({ top: 0, behavior: "smooth" });
    setActiveView(key);
    setSelectedProperty(null);
    setSidebarOpen(false);
    const p = new URLSearchParams({ tab: key });
    if (viewAsId) p.set("viewAs", viewAsId);
    window.history.replaceState(null, "", `?${p.toString()}`);
  };

  /*
   * Which list a property was opened from, Live ("properties") or "drafts", so
   * Back returns there rather than dropping someone reviewing drafts onto the
   * live list. Kept in the URL's tab so a reload lands in the same place.
   */
  const listView = activeView === "drafts" ? "drafts" : "properties";
  const [returnView, setReturnView] = useState("properties");

  const handlePropertySelect = (property) => {
    const from = listView;
    setReturnView(from);
    setSelectedProperty(property);
    setActiveView(from);
    const p = new URLSearchParams({
      tab: from,
      property: property._id || property.id,
    });
    if (viewAsId) p.set("viewAs", viewAsId);
    window.history.replaceState(null, "", `?${p.toString()}`);
  };

  const handleBackToProperties = () => {
    setSelectedProperty(null);
    setActiveView(returnView);
    const p = new URLSearchParams({ tab: returnView });
    if (viewAsId) p.set("viewAs", viewAsId);
    window.history.replaceState(null, "", `?${p.toString()}`);
  };

  const getPageTitle = () => {
    if (selectedProperty) return selectedProperty.name;
    switch (activeView) {
      case "properties":
        return "Properties";
      case "drafts":
        return "Drafts";
      case "settings":
        return "Settings";
      case "reviews":
        return "My Reviews";
      case "questions":
        return "Questions from students";
      case "tours":
        return "Tour requests";
      case "integrations":
        return "PMS Sync (Beta)";
      case "profile":
        return "My Profile";
      case "analytics":
        return "Analytics";
      case "billing":
        return "Billing";
      default:
        return "Landlord Dashboard";
    }
  };

  return {
    // state
    activeView,
    selectedProperty,
    sidebarOpen,
    setSidebarOpen,
    user,
    setUser,
    coOwnersModal,
    setCoOwnersModal,
    leaseModal,
    setLeaseModal,
    profileUpdatePrompt,
    updatingProfile,
    isEditing,
    setIsEditing,
    saving,
    form,
    // derived
    viewAsId,
    isViewingAs,
    // handlers
    onChange,
    cancelEdit,
    saveProfile,
    handleAddListing,
    handleManageCoOwners,
    handleDeleteListing,
    handleEditLease,
    handleWithdrawLease,
    handleRepublishLease,
    fetchUser,
    handleProfileUpdate,
    handleNavigation,
    handlePropertySelect,
    handleBackToProperties,
    backLabel: returnView === "drafts" ? "Back to Drafts" : "Back to Properties",
    getPageTitle,
    router,
  };
}
