"use client";
/*
 * The landlord lead form: name, email or phone, property address, and
 * optionally a listing link and the number of units. Posts to
 * /api/landlords/lead, which saves the lead and emails info@.
 *
 * ?address= in the URL prefills the address, so "own this building?" links on
 * listing pages land with it already filled in.
 */
import { useEffect, useState } from "react";
import { trackEvent } from "@/utils/analytics";
import { CONTACT } from "./content";
import { PillButton } from "./ui";

const FIELD =
  "h-12 w-full rounded-lg border border-black/15 bg-white px-4 text-base text-[#0A0A0A] placeholder:text-black/35 focus:border-[#E82027] focus:outline-none focus:ring-1 focus:ring-[#E82027]";

// Hidden from people, tempting to bots. A filled value is dropped by the server.
function Honeypot() {
  return (
    <input
      type="text"
      name="company_site"
      tabIndex={-1}
      autoComplete="off"
      aria-hidden
      className="absolute left-[-9999px] h-0 w-0 opacity-0"
    />
  );
}

export default function LeadForm({ idPrefix = "lead", pagePath = "/landlords", dark = false }) {
  const [state, setState] = useState({ status: "idle", error: "" });
  const [units, setUnits] = useState("");
  const [address, setAddress] = useState("");

  // ?address= from an "Own this building?" link. Read on the client so the page
  // itself stays static.
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("address");
    if (fromUrl) setAddress(fromUrl.slice(0, 300));
  }, []);

  async function onSubmit(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setState({ status: "sending", error: "" });
    try {
      const res = await fetch("/api/landlords/lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: f.get("name"),
          contact: f.get("contact"),
          propertyAddress: f.get("propertyAddress"),
          listingUrl: f.get("listingUrl"),
          units: f.get("units") || null,
          company_site: f.get("company_site"),
          pagePath,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.");
      setState({ status: "done", error: "" });
      try {
        trackEvent("landlord_lead_submitted", { units: f.get("units") || "unknown" });
      } catch {
        /* analytics is best-effort */
      }
    } catch (err) {
      setState({ status: "idle", error: err.message });
    }
  }

  const label = `mb-1.5 block text-sm font-semibold ${dark ? "text-white" : "text-[#0A0A0A]"}`;

  if (state.status === "done") {
    return (
      <div role="status" className="rounded-2xl bg-white p-8 text-[#0A0A0A] shadow-sm ring-1 ring-black/5">
        <p className="text-2xl font-extrabold">Got it. We are on it.</p>
        <p className="mt-3 text-base leading-7 text-black/70">
          We will reach out within one business day to build your listing. You approve it before
          any student sees it. Want to talk sooner? Call or text {CONTACT.phoneDisplay}.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="relative space-y-4" noValidate>
      <Honeypot />
      <div>
        <label htmlFor={`${idPrefix}-name`} className={label}>
          Your name
        </label>
        <input id={`${idPrefix}-name`} name="name" required maxLength={120} autoComplete="name" className={FIELD} />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-contact`} className={label}>
          Email or phone
        </label>
        <input
          id={`${idPrefix}-contact`}
          name="contact"
          required
          maxLength={200}
          autoComplete="email"
          placeholder="you@email.com or (314) 555-0100"
          className={FIELD}
        />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-address`} className={label}>
          Property address
        </label>
        <input
          id={`${idPrefix}-address`}
          name="propertyAddress"
          required
          maxLength={300}
          autoComplete="street-address"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="6600 Kingsbury Blvd"
          className={FIELD}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`${idPrefix}-units`} className={label}>
            How many units?
          </label>
          <select
            id={`${idPrefix}-units`}
            name="units"
            value={units}
            onChange={(e) => setUnits(e.target.value)}
            className={FIELD}
          >
            <option value="">Choose one</option>
            <option value="1">1</option>
            <option value="2-4">2 to 4</option>
            <option value="5-24">5 to 24</option>
            <option value="25+">25 or more</option>
          </select>
        </div>
        <div>
          <label htmlFor={`${idPrefix}-url`} className={label}>
            Listing link <span className="font-normal opacity-60">(optional)</span>
          </label>
          <input
            id={`${idPrefix}-url`}
            name="listingUrl"
            maxLength={500}
            inputMode="url"
            placeholder="Zillow, AppFolio or your site"
            className={FIELD}
          />
        </div>
      </div>
      {units === "25+" && (
        <p className={`text-sm leading-6 ${dark ? "text-white/80" : "text-black/65"}`}>
          Managing a larger portfolio? Send this, or{" "}
          <a href={CONTACT.calendly} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
            book a 30 minute call
          </a>{" "}
          and we will walk through connecting your vacancies.
        </p>
      )}
      {state.error && (
        <p role="alert" className={`text-sm font-medium ${dark ? "text-[#F5C5C5]" : "text-[#C0181E]"}`}>
          {state.error}
        </p>
      )}
      <PillButton type="submit" size="lg" disabled={state.status === "sending"} className="w-full disabled:opacity-60">
        {state.status === "sending" ? "Sending" : "Get my listing built, free"}
      </PillButton>
      <p className={`text-xs leading-5 ${dark ? "text-white/60" : "text-black/50"}`}>
        No account, no card. We only use this to contact you about listing your property.
      </p>
    </form>
  );
}
