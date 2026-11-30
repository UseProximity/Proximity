"use client";

/*
 * Change password, for the account settings on both dashboards.
 *
 * Calls /api/auth/change-password, the same route the mobile app's Change
 * password screen uses. GET says whether the account has a password at all:
 * Google or Apple only accounts have none, so they get a note instead of a form
 * that can only fail.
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
  // null while loading, then true or false.
  const [hasPassword, setHasPassword] = useState(null);
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/change-password")
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        // On a failed check, show the form anyway. The POST gives the real
        // answer, and hiding the card would leave the user with no way in.
        if (!cancelled) setHasPassword(body ? !!body.hasPassword : true);
      })
      .catch(() => {
        if (!cancelled) setHasPassword(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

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

    if (next.length < MIN_LENGTH) {
      setError(`New password must be at least ${MIN_LENGTH} characters.`);
      return;
    }
    if (next !== confirm) {
      setError("New passwords do not match.");
      return;
    }
    if (next === current) {
      setError("New password must be different from your current password.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body?.error || "Couldn't change your password. Please try again.");
        return;
      }
      reset();
      setOpen(false);
      setDone(true);
    } catch {
      setError("Couldn't change your password. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={`bg-white rounded-xl border border-gray-200 p-5 ${className}`}>
      <p className="text-xs font-semibold uppercase tracking-wide mb-2 text-gray-500">Security</p>
      <h3 className="text-sm font-semibold text-gray-900">Password</h3>

      {hasPassword === null && <p className="text-xs text-gray-400 mt-1">Loading...</p>}

      {hasPassword === false && (
        <p className="text-xs text-gray-500 mt-1 max-w-prose">
          You sign in with Google or Apple, so there is no password to change.
        </p>
      )}

      {hasPassword && !open && (
        <>
          <p className="text-xs text-gray-500 mt-1 mb-3 max-w-prose">
            {done
              ? "Your password has been changed. Use it the next time you sign in."
              : "Change the password you use to sign in."}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="border-gray-300"
            onClick={() => {
              setDone(false);
              setOpen(true);
            }}
          >
            Change password
          </Button>
        </>
      )}

      {hasPassword && open && (
        <form className="mt-3 space-y-3 max-w-md" onSubmit={handleSubmit}>
          {/* For password managers only: ties the new password to this email. */}
          <input
            type="email"
            name="username"
            autoComplete="username"
            value={email || ""}
            readOnly
            hidden
          />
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
              required
            />
          </div>
          <div>
            <label htmlFor="cp-new" className="block text-sm font-medium text-gray-700">
              New password
            </label>
            <input
              id="cp-new"
              type="password"
              autoComplete="new-password"
              minLength={MIN_LENGTH}
              value={next}
              onChange={(e) => setNext(e.target.value)}
              className={inputClass}
              placeholder={`At least ${MIN_LENGTH} characters`}
              required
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
              required
            />
          </div>

          {error && (
            <p className="text-sm text-red-700 bg-red-50 border border-red-100 rounded-md px-3 py-2">{error}</p>
          )}

          <div className="flex gap-3 pt-1">
            <Button type="submit" disabled={saving} className="disabled:opacity-70">
              {saving ? "Saving..." : "Update password"}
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
