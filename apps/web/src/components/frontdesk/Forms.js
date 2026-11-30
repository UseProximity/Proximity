"use client";
/*
 * The two forms on the Front Desk page: the landlord waitlist and the tenant
 * text sign-up. Both post to /api/frontdesk/signup.
 *
 * The tenant consent box is optional and starts unchecked, and its wording is
 * the exact text in the texting registration. The exact sentence the person saw
 * is sent with the form so it can be stored as the consent record.
 */
import { useState } from "react";
import Link from "next/link";
import { BASE, PRICING, RENTERS, WAITLIST } from "./content";
import { Heading, Label, PillButton, Section } from "./ui";

const FIELD =
  "h-12 w-full rounded-lg border border-black/20 bg-white px-4 text-base text-[#101010] placeholder:text-black/40 focus:border-[#0D3349] focus:outline-none focus:ring-1 focus:ring-[#0D3349]";

async function send(payload) {
  const res = await fetch("/api/frontdesk/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.");
  return data;
}

function useSubmit() {
  const [state, setState] = useState({ status: "idle", error: "" });
  async function submit(payload) {
    setState({ status: "sending", error: "" });
    try {
      await send(payload);
      setState({ status: "done", error: "" });
    } catch (err) {
      setState({ status: "idle", error: err.message });
    }
  }
  return [state, submit];
}

// Hidden from people, tempting to bots. A filled value is dropped by the server.
function Honeypot() {
  return (
    <input type="text" name="company_site" tabIndex={-1} autoComplete="off" aria-hidden className="absolute left-[-9999px] h-0 w-0 opacity-0" />
  );
}

export function WaitlistSection() {
  const [state, submit] = useSubmit();

  function onSubmit(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    submit({
      kind: "waitlist",
      name: f.get("name"),
      email: f.get("email"),
      units: f.get("units"),
      plan: f.get("plan"),
      company_site: f.get("company_site"),
    });
  }

  return (
    <Section id="waitlist">
      <div className="grid gap-10 rounded-2xl bg-[#0D3349] p-8 md:grid-cols-2 md:p-16">
        <div className="text-white">
          <h2 className="text-[34px] font-normal leading-[1.15] md:text-[48px]">{WAITLIST.title}</h2>
          <p className="mt-5 max-w-md text-[17px] leading-[26px] text-white/85">{WAITLIST.body}</p>
        </div>
        {state.status === "done" ? (
          <p role="status" className="self-center rounded-2xl bg-white p-8 text-lg text-[#0D3349]">
            {WAITLIST.done}
          </p>
        ) : (
          <form onSubmit={onSubmit} className="relative space-y-4 rounded-2xl bg-white p-6 md:p-8">
            <Honeypot />
            <div>
              <label htmlFor="fd-wl-name" className="mb-1.5 block text-sm font-medium text-[#101010]">
                Your name
              </label>
              <input id="fd-wl-name" name="name" required maxLength={120} autoComplete="name" className={FIELD} />
            </div>
            <div>
              <label htmlFor="fd-wl-email" className="mb-1.5 block text-sm font-medium text-[#101010]">
                Email
              </label>
              <input id="fd-wl-email" name="email" type="email" required maxLength={200} autoComplete="email" className={FIELD} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="fd-wl-units" className="mb-1.5 block text-sm font-medium text-[#101010]">
                  How many units?
                </label>
                <select id="fd-wl-units" name="units" defaultValue="" required className={FIELD}>
                  <option value="" disabled>
                    Choose one
                  </option>
                  <option>1 to 10</option>
                  <option>11 to 25</option>
                  <option>26 to 100</option>
                  <option>More than 100</option>
                </select>
              </div>
              <div>
                <label htmlFor="fd-wl-plan" className="mb-1.5 block text-sm font-medium text-[#101010]">
                  Plan you are interested in
                </label>
                <select id="fd-wl-plan" name="plan" defaultValue="Not sure yet" className={FIELD}>
                  <option>Not sure yet</option>
                  {PRICING.plans.map((p) => (
                    <option key={p.name}>{p.name}</option>
                  ))}
                </select>
              </div>
            </div>
            {state.error && (
              <p role="alert" className="text-sm text-[#B91C1C]">
                {state.error}
              </p>
            )}
            <PillButton type="submit" disabled={state.status === "sending"} className="w-full disabled:opacity-60">
              {state.status === "sending" ? "Sending" : WAITLIST.button}
            </PillButton>
            <p className="text-xs leading-5 text-black/60">
              We will only email you about Front Desk. See our{" "}
              <Link href={`${BASE}/privacy`} className="underline">
                Privacy Policy
              </Link>
              .
            </p>
          </form>
        )}
      </div>
    </Section>
  );
}

function TenantForm() {
  const [state, submit] = useSubmit();
  const [agreed, setAgreed] = useState(false);

  function onSubmit(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    submit({
      kind: "tenant",
      phone: f.get("phone"),
      smsConsent: agreed,
      consentText: agreed ? RENTERS.form.consent : null,
      company_site: f.get("company_site"),
    });
  }

  if (state.status === "done") {
    return (
      <p role="status" className="rounded-2xl bg-white p-8 text-lg text-[#0D3349]">
        {agreed
          ? "Thanks. You're signed up for texts about your rental. Reply STOP at any time to opt out."
          : "Thanks. We have your number. You did not agree to texts, so we will not text you."}
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit} className="relative rounded-2xl bg-white p-6 md:p-8">
      <Honeypot />
      <h3 className="text-[22px] font-normal leading-[30px] text-[#101010]">{RENTERS.form.title}</h3>
      <label htmlFor="fd-tenant-phone" className="mb-1.5 mt-5 block text-sm font-medium text-[#101010]">
        Mobile number
      </label>
      <input
        id="fd-tenant-phone"
        name="phone"
        type="tel"
        required
        maxLength={30}
        autoComplete="tel"
        placeholder="(314) 555-0100"
        className={FIELD}
      />
      <label className="mt-5 flex cursor-pointer items-start gap-3 text-sm leading-6 text-[#101010]">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(e) => setAgreed(e.target.checked)}
          className="mt-1 h-4 w-4 flex-none accent-[#0D3349]"
        />
        <span>
          {RENTERS.form.consent}{" "}
          <Link href={`${BASE}/terms`} className="underline">
            Terms
          </Link>
          {" | "}
          <Link href={`${BASE}/privacy`} className="underline">
            Privacy
          </Link>
        </span>
      </label>
      <p className="mt-3 text-xs leading-5 text-black/60">
        The box is optional. Consent to receive texts is not required to rent or to use Proximity.
      </p>
      {state.error && (
        <p role="alert" className="mt-3 text-sm text-[#B91C1C]">
          {state.error}
        </p>
      )}
      <PillButton type="submit" look="dark" disabled={state.status === "sending"} className="mt-5 w-full disabled:opacity-60">
        {state.status === "sending" ? "Sending" : RENTERS.form.button}
      </PillButton>
    </form>
  );
}

export function RentersSection() {
  return (
    <Section id="renters" className="bg-[#F4F6F7]">
      <div className="grid gap-12 lg:grid-cols-2 lg:gap-16">
        <div>
          <Label>{RENTERS.label}</Label>
          <Heading>{RENTERS.title}</Heading>
          <div className="mt-6 space-y-4 text-[17px] leading-[26px] text-[#101010]/85">
            {RENTERS.body.map((p) => (
              <p key={p}>{p}</p>
            ))}
            <p>
              See our{" "}
              <Link href={`${BASE}/terms`} className="underline">
                Terms
              </Link>{" "}
              and{" "}
              <Link href={`${BASE}/privacy`} className="underline">
                Privacy Policy
              </Link>
              .
            </p>
          </div>
        </div>
        <div>
          <ul className="mb-8 grid gap-4 sm:grid-cols-2">
            {RENTERS.points.map((p) => (
              <li key={p.title} className="rounded-2xl border border-black/10 bg-white p-5">
                <p className="text-base font-medium text-[#0D3349]">{p.title}</p>
                <p className="mt-1 text-sm leading-6 text-[#101010]/75">{p.body}</p>
              </li>
            ))}
          </ul>
          <TenantForm />
        </div>
      </div>
    </Section>
  );
}
