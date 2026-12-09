"use client";

/*
 * Admin: the per-listing agents. Counts, what is waiting for the team
 * (fair-housing flags, new owners' edits), what is waiting for landlords,
 * website changes held by syncs, units and listings gone from a website,
 * and the per-listing switch (off, pilot, on). The Knowledge tab shows what
 * each listing's agent knows and its sources (AgentsKnowledgeView).
 */
import ChangeCompare from "@/components/listings/ChangeCompare";
import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import AgentsLaunchPanel from "@/components/admin/AgentsLaunchPanel";
import AgentsKnowledgeView from "@/components/admin/AgentsKnowledgeView";
import AgentChangeCard from "@/components/admin/AgentChangeCard";
import SyncDecisions from "@/components/admin/SyncDecisions";
import JevAccuracy from "@/components/admin/JevAccuracy";
import { ListingLink } from "@/components/admin/RecordLink";
import { useAdminNav, useUrlTab } from "@/components/admin/adminShared";

const TABS = [["overview", "Launch and review"], ["decisions", "Sync decisions"], ["jev", "Jev accuracy"], ["knowledge", "Knowledge"]];
const TAB_KEYS = TABS.map(([k]) => k);

function Tabs({ tab, setTab }) {
  return (
    <div className="mb-6 flex gap-1 border-b border-gray-200">
      {TABS.map(([k, label]) => (
        <button key={k} type="button" onClick={() => setTab(k)} className={`-mb-px border-b-2 px-3 py-2 text-sm ${tab === k ? "border-gray-900 font-semibold text-gray-900" : "border-transparent text-gray-500 hover:text-gray-800"}`}>{label}</button>
      ))}
    </div>
  );
}

const when = (iso) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "");

function Section({ title, children, count }) {
  return (
    <section className="mb-8">
      <h3 className="mb-2 text-sm font-semibold text-gray-900">{title}{count != null ? <span className="ml-2 text-xs font-normal text-gray-500">({count})</span> : null}</h3>
      {children}
    </section>
  );
}

/* Website changes grouped by listing, each with Apply and Reject, and Apply all per listing. */
function WebsiteList({ rows, busy, decide, decideAll }) {
  const groups = new Map();
  for (const e of rows) {
    if (!groups.has(e.listingId)) groups.set(e.listingId, { listing: e.listing, heldBecause: e.heldBecause, rows: [] });
    groups.get(e.listingId).rows.push(e);
  }
  return (
    <div className="space-y-3">
      {[...groups.entries()].slice(0, 100).map(([id, g]) => (
        <div key={id} className="rounded-xl border border-gray-200 bg-white">
          <div className="flex items-center justify-between gap-2 border-b border-gray-100 px-3 py-2 text-sm">
            <span className="font-medium text-gray-900"><ListingLink id={id}>{g.listing}</ListingLink></span>
            <span className="flex items-center gap-2 text-xs text-gray-500">
              {g.rows.length} change{g.rows.length === 1 ? "" : "s"}{g.heldBecause ? ` · ${g.heldBecause}` : ""}
              {g.rows.length > 1 && decideAll && <button disabled={!!busy} onClick={() => decideAll(id, g.rows)} className="rounded-lg bg-gray-900 px-2 py-1 font-semibold text-white">{busy === `all:${id}` ? "Applying..." : "Apply all"}</button>}
            </span>
          </div>
          {g.rows.map((e) => (
            <div key={e.id} className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
              <div className="min-w-0 flex-1">
                <span className="text-xs text-gray-500">{e.unit ? `${e.unit} · ` : ""}{e.kind.replace(/_/g, " ")} · {when(e.createdAt)}</span>
                {e.view ? <div className="mt-0.5"><ChangeCompare view={e.view} /></div> : null}
                {e.note && <p className="mt-1 text-[11px] text-amber-700">{e.note}</p>}
              </div>
              <div className="flex shrink-0 gap-2"><button disabled={busy === e.id || busy === `all:${id}`} onClick={() => decide("source", e, "approve")} className="rounded-lg bg-gray-900 px-2 py-1 text-xs font-semibold text-white disabled:opacity-50">Apply</button><button disabled={busy === e.id || busy === `all:${id}`} onClick={() => decide("source", e, "reject")} className="rounded-lg border border-gray-300 px-2 py-1 text-xs disabled:opacity-50">Reject</button></div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export default function AgentsView({ search = "" }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);
  const [filter, setFilter] = useState("all");
  const [tab, setTab] = useUrlTab(TAB_KEYS, "overview");
  const readOnly = !!useAdminNav()?.isReadOnly;

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/admin/agents/queue");
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d?.error || "Could not load");
      setData(d);
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const decide = async (kind, e, decision) => {
    setBusy(e.id);
    try {
      const r = await fetch("/api/admin/agents/queue", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, eventId: e.id, listingId: e.listingId, decision }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast.error(d?.error || "Could not apply that"); return; }
      toast.success(decision === "approve" ? "Applied" : "Rejected");
      load();
    } finally {
      setBusy(null);
    }
  };

  // One listing's held website changes, applied in one request; a refused
  // one (changed since the read, the publish gate) is reported and the rest go on.
  const decideAll = async (listingId, rows) => {
    setBusy(`all:${listingId}`);
    try {
      const r = await fetch("/api/admin/agents/queue", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "applyAll", listingId, eventIds: rows.map((e) => e.id) }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast.error(d?.error || "Could not apply these"); return; }
      const byId = new Map(rows.map((e) => [e.id, e]));
      const results = d.results ?? [];
      const ok = results.filter((x) => x.ok).length;
      const failed = results.filter((x) => !x.ok).map((x) => {
        const e = byId.get(x.id);
        return `${e?.unit ?? e?.kind?.replace(/_/g, " ") ?? "A change"}: ${x.error || "could not apply"}`;
      });
      if (ok) toast.success(`Applied ${ok} change${ok === 1 ? "" : "s"}`);
      if (failed.length) toast.error(`${failed.length} not applied. ${failed[0]}`);
      load();
    } finally {
      setBusy(null);
    }
  };

  const setStatus = async (listingId, status) => {
    const r = await fetch("/api/admin/agents/queue", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "status", listingId, status }) });
    if (!r.ok) { toast.error("Could not change the switch"); return; }
    toast.success(`Agent ${status}`);
    load();
  };

  const seed = async () => {
    setBusy("seed");
    try {
      const r = await fetch("/api/admin/agents", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "seed", onlyUnseeded: true }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast.error(d?.error || "Seed failed"); return; }
      toast.success(`Seeded ${d.result?.listings ?? 0} listings`);
      load();
    } finally {
      setBusy(null);
    }
  };

  if (tab === "knowledge") return <div><Tabs tab={tab} setTab={setTab} /><AgentsKnowledgeView search={search} /></div>;
  if (tab === "jev") return <div><Tabs tab={tab} setTab={setTab} /><JevAccuracy readOnly={readOnly} /></div>;
  if (tab === "decisions") return <div><Tabs tab={tab} setTab={setTab} /><SyncDecisions search={search} readOnly={readOnly} /></div>;
  if (error) return <div><Tabs tab={tab} setTab={setTab} /><div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div></div>;
  if (!data) return <div><Tabs tab={tab} setTab={setTab} /><div className="py-20 text-center text-sm text-gray-400">Loading agents...</div></div>;

  const q = search.trim().toLowerCase();
  const matches = (s) => !q || String(s ?? "").toLowerCase().includes(q);
  const agents = data.agents.filter((a) => matches(a.listing) && (filter === "all" || a.status === filter));
  // A skipped run's held changes show here for the team and on the
  // landlord's own tabs too; whoever decides first, decides.
  const teamWebsite = data.website.filter((e) => (e.teamReview || e.churnHeld) && matches(e.listing));
  const landlordWebsite = data.website.filter((e) => !e.teamReview && !e.churnHeld);
  const c = data.counts;

  return (
    <div>
      <Tabs tab={tab} setTab={setTab} />
      {readOnly && <p className="mb-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-600">You have read-only access, so the controls on this page are switched off.</p>}
      {/* A disabled fieldset switches off every button and select inside it. */}
      <fieldset disabled={readOnly} className="min-w-0">
      <AgentsLaunchPanel onChanged={load} />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[["Agents", Object.values(c.agents ?? {}).reduce((n, v) => n + v, 0)], ["Live (pilot + on)", (c.agents?.pilot ?? 0) + (c.agents?.on ?? 0)], ["Facts", Object.values(c.facts ?? {}).reduce((n, v) => n + v, 0)], ["Held changes", (c.open?.held ?? 0) + (c.open?.proposed ?? 0)], ["Global switch", c.enabled ? "on" : "off"]].map(([k, v]) => (
          <div key={k} className="rounded-xl border border-gray-200 bg-white p-3"><div className="text-xs text-gray-500">{k}</div><div className="text-lg font-semibold text-gray-900">{v}</div></div>
        ))}
      </div>

      <Section title="Waiting for the team" count={data.forAdmin.length}>
        {data.forAdmin.length === 0 ? <p className="text-sm text-gray-500">Nothing.</p> : data.forAdmin.map((e) => (
          <AgentChangeCard key={e.id} event={e} tone="amber" busy={busy === e.id} onDecide={(decision) => decide("fact", e, decision)} />
        ))}
      </Section>

      <Section title="Gone from a website" count={data.gone.length}>
        {data.gone.length === 0 ? <p className="text-sm text-gray-500">Nothing.</p> : data.gone.map((e) => (
          <div key={e.id} className="mb-1 text-sm text-gray-700">{e.listing}{e.unit ? ` · ${e.unit}` : ""} · {when(e.createdAt)}</div>
        ))}
      </Section>

      <Section title="Website changes waiting for the team" count={teamWebsite.length}>
        <p className="mb-2 text-xs text-gray-500">Changes from a nightly sync that was skipped because too much changed at once. Nothing here reaches students until it is applied. The landlord sees them on the listing&apos;s Agent tab and can apply or reject them too.</p>
        {teamWebsite.length === 0 ? <p className="text-sm text-gray-500">Nothing.</p> : <WebsiteList rows={teamWebsite} busy={busy} decide={decide} decideAll={decideAll} />}
      </Section>

      <Section title="Waiting for landlords" count={data.forLandlords.length + landlordWebsite.length}>
        {data.forLandlords.filter((e) => matches(e.listing)).map((e) => (
          <AgentChangeCard key={e.id} event={e} busy={busy === e.id} onDecide={(decision) => decide("fact", e, decision)} />
        ))}
        {landlordWebsite.filter((e) => matches(e.listing)).slice(0, 300).map((e) => (
          <div key={e.id} className="mb-1 flex items-start justify-between gap-3 rounded-lg border border-gray-100 bg-white px-3 py-2 text-sm">
            <div className="min-w-0 flex-1">
              <span className="text-xs text-gray-500">{e.listing} · {when(e.createdAt)} · from the website sync</span>
              {e.view ? (
                <div className="mt-0.5"><ChangeCompare view={e.view} /></div>
              ) : (
                <div className="text-gray-900">{e.unit ? `${e.unit}: ` : ""}{e.kind.replace(/_/g, " ")}{e.field ? ` (${e.field})` : ""}</div>
              )}
              {e.heldBecause && <p className="mt-1 text-[11px] text-amber-700">Held: {e.heldBecause}</p>}
            </div>
            <div className="flex shrink-0 gap-2"><button disabled={busy === e.id} onClick={() => decide("source", e, "approve")} className="rounded-lg bg-gray-900 px-2 py-1 text-xs font-semibold text-white">Apply</button><button disabled={busy === e.id} onClick={() => decide("source", e, "reject")} className="rounded-lg border border-gray-300 px-2 py-1 text-xs">Reject</button></div>
          </div>
        ))}
      </Section>

      <Section title="Listings" count={agents.length}>
        <div className="mb-2 flex items-center gap-2 text-xs">
          {["all", "off", "pilot", "on"].map((f) => <button key={f} onClick={() => setFilter(f)} className={`rounded-full px-3 py-1 ${filter === f ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-700"}`}>{f}</button>)}
          <button disabled={busy === "seed"} onClick={seed} className="ml-auto rounded-lg border border-gray-300 px-3 py-1 text-xs">Seed unseeded listings</button>
        </div>
        <div className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
          {agents.slice(0, 300).map((a) => (
            <div key={a.listingId} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
              <div><span className="text-gray-900"><ListingLink id={a.listingId}>{a.listing}</ListingLink></span><span className="ml-2 text-xs text-gray-500">{a.published ? "" : "draft · "}seeded {when(a.seededAt) || "never"}{a.lastSyncAt ? ` · synced ${when(a.lastSyncAt)}` : ""}</span></div>
              <select value={a.status} onChange={(e) => setStatus(a.listingId, e.target.value)} className="rounded-lg border border-gray-300 px-2 py-1 text-xs">
                <option value="off">off</option><option value="pilot">pilot</option><option value="on">on</option>
              </select>
            </div>
          ))}
        </div>
      </Section>
      </fieldset>
    </div>
  );
}
