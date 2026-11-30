"use client";

/*
 * Password settings, for the account settings on both dashboards.
 *
 * Two modes, picked by GET /api/auth/change-password:
 *  - The account has a password: change it (current + new) through
 *    POST /api/auth/change-password, the route the mobile app's Change password
 *    screen also uses.
 *  - It has none: set a first one through POST /api/auth/set-password. That
 *    covers Google or Apple accounts and also landlords the listing importer
 *    created, or invited accounts, who arrive by an email link. Only a real
 *    Google or Apple account is told it signs in that way.
 *
 * The autocomplete hints and the hidden username field matter. They let the
 * browser's password manager store the new password against the right email,
 * so the sign-in page stops autofilling the old one afterwards.
 *
 * Acts on the signed-in account, so callers must not render it while an admin
 * is viewing as someone else.
 */
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";

const MIN_LENGTH = 8;

const inputClass =
  "mt-1 w-full rounded-md border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-red-500";

export default function ChangePasswordCard({ email = "", className = "" }) {
  // null while loading, then { hasPassword, oauth }.
  const [status, setStatus] = useState(null);
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null); // "changed" | "set" | null

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/change-password")
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        // On a failed check, show the change form. The POST gives the real
        // answer, and hiding the card would leave the user with no way in.
        if (cancelled) return;
        setStatus(body ? { hasPassword: !!body.hasPassword, oauth: !!body.oauth } : { hasPassword: true, oauth: false });
      })
      .catch(() => {
        if (!cancelled) setStatus({ hasPassword: true, oauth: false });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const changing = !!status?.hasPassword;

  function reset() {
    setCurrent("");
    setNext("");
    setConfirm("");
    setError(null);
  }

  function cancel() {
    reset();
    setOpen(false);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);

    if (changing && !current) {
      setError("Enter your current password.");
      return;
    }
    if (next.length < MIN_LENGTH) {
      setError(`New password must be at least ${MIN_LENGTH} characters.`);
      return;
    }
    if (next !== confirm) {
      setError("New passwords do not match.");
      return;
    }
    if (changing && next === current) {
      setError("New password must be different from your current password.");
      return;
    }

    setSaving(true);
    try {
      const res = changing
        ? await fetch("/api/auth/change-password", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ currentPassword: current, newPassword: next }),
          })
        : await fetch("/api/auth/set-password", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ password: next }),
          });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body?.error || "Couldn't save your password. Please try again.");
        return;
      }
      reset();
      setOpen(false);
      setDone(changing ? "changed" : "set");
      setStatus((s) => ({ ...s, hasPassword: true }));
    } catch {
      setError("Couldn't save your password. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  let blurb = "Change the password you use to sign in.";
  if (done === "changed") blurb = "Your password has been changed. Use it the next time you sign in.";
  else if (done === "set") blurb = "Your password is set. You can now sign in with your email and this password.";
  else if (status && !status.hasPassword) {
    blurb = status.oauth
      ? "You sign in with Google or Apple. You can also add a password to sign in with your email."
      : "Your account doesn't have a password yet. Set one so you can sign in with your email.";
  }

  return (
    <div className={`bg-white rounded-xl border border-gray-200 p-5 ${className}`}>
      <p className="text-xs font-semibold uppercase tracking-wide mb-2 text-gray-500">Security</p>
      <h3 className="text-sm font-semibold text-gray-900">Password</h3>

      {status === null && <p className="text-xs text-gray-400 mt-1">Loading...</p>}

      {status && !open && (
        <>
          <p className="text-xs text-gray-500 mt-1 mb-3 max-w-prose">{blurb}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="border-gray-300"
            onClick={() => {
              setDone(null);
              setOpen(true);
            }}
          >
            {changing ? "Change password" : "Set a password"}
          </Button>
        </>
      )}

      {status && open && (
        <form className="mt-3 space-y-3 max-w-md" onSubmit={handleSubmit} noValidate>
          {/* For password managers only: ties the new password to this email. */}
          <input
            type="email"
            name="username"
            autoComplete="username"
            value={email || ""}
            readOnly
            hidden
          />
          {changing && (
            <div>
              <label htmlFor="cp-current" className="block text-sm font-medium text-gray-700">
                Current password
              </label>
              <input
                id="cp-current"
                type="password"
                autoComplete="current-password"
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
                className={inputClass}
              />
            </div>
          )}
          <div>
            <label htmlFor="cp-new" className="block text-sm font-medium text-gray-700">
              New password
            </label>
            <input
              id="cp-new"
              type="password"
              autoComplete="new-password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
              className={inputClass}
              placeholder={`At least ${MIN_LENGTH} characters`}
            />
          </div>
          <div>
            <label htmlFor="cp-confirm" className="block text-sm font-medium text-gray-700">
              Confirm new password
            </label>
            <input
              id="cp-confirm"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className={inputClass}
            />
          </div>

          {error && (
            <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-100 rounded-md px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex gap-3 pt-1">
            <Button type="submit" disabled={saving} className="disabled:opacity-70">
              {saving ? "Saving..." : changing ? "Update password" : "Set password"}
            </Button>
            <Button type="button" variant="outline" className="border-gray-300" disabled={saving} onClick={cancel}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
