"use client";

/*
 * Admin: how often Jev is right (Wyatt, 2026-12-08, option B). Per kind of
 * change: how many Jev checked, how many are labelled by what happened after
 * (later reads, a person's apply or reject, an Undo), how often its "yes" was
 * right, and a suggested threshold a super admin can apply and undo.
 */
import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";

const pct = (n) => (n == null ? "n/a" : `${Math.round(n * 100)}%`);
const two = (n) => (n == null ? "" : Number(n).toFixed(2));
const when = (iso) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric" });

function Suggestion({ k, busy, act, readOnly }) {
  const s = k.suggestion;
  if (!s.ok) return <span className="text-gray-500">{s.reason}</span>;
  if (s.threshold == null) return <span className="text-gray-500">{s.reason}</span>;
  const more = s.passThen - s.passNow;
  return (
    <div className="space-y-1">
      <div>
        <span className="font-medium text-gray-900">{two(s.from)} to {two(s.threshold)}</span>
        <span className="text-gray-500">: {s.reason}.</span>
      </div>
      <div className="text-gray-600">
        Yes right {pct(s.before?.precision)} now, {pct(s.after?.precision)} then. {more === 0 ? "No change" : `${Math.abs(more)} ${more > 0 ? "more" : "fewer"}`} of the {k.checked} checked changes would pass.
      </div>
      <button type="button" disabled={readOnly || busy === k.kind} onClick={() => act(k.kind, "apply", s.threshold)} className="rounded-lg bg-gray-900 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50">Apply {two(s.threshold)}</button>
    </div>
  );
}

export default function JevAccuracy({ readOnly = false }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);
  const [showPlatforms, setShowPlatforms] = useState(false);
  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/admin/agents/jev");
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d?.error || "Could not load Jev's scorecard");
      setData(d);
      setError(null);
    } catch (err) { setError(err.message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const act = async (kind, action, threshold) => {
    setBusy(kind);
    try {
      const r = await fetch("/api/admin/agents/jev", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, kind, threshold }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d?.error || "Could not do that");
      toast.success(action === "undo" ? "Put back" : "Threshold set");
      await load();
    } catch (err) { toast.error(err.message); } finally { setBusy(null); }
  };

  if (error) return <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>;
  if (!data) return <div className="py-20 text-center text-sm text-gray-400">Loading Jev&apos;s scorecard...</div>;

  return (
    <div className="space-y-4 text-sm">
      <div className="rounded-xl border border-gray-200 bg-white p-3 text-xs text-gray-700">
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <span className="font-semibold text-gray-900">Last {data.days} days</span>
          <span className="tabular-nums">{data.checked} changes Jev checked</span>
          <span className="tabular-nums">{data.labelled} labelled by what happened after</span>
          <span>{data.model}</span>
        </div>
        <p className="mt-2 text-gray-500">A change counts as right when later reads keep saying it or a person applied it, and as wrong when the next reads stop saying it, put the old value back, or a person rejected it. An Undo or a landlord edit counts half. A change is labelled once it is 7 days old or 2 later reads saw its unit. &ldquo;Yes&rdquo; means Jev&apos;s answer reached the kind&apos;s threshold. A read only counts for a unit it saw: a removal proposed again by a read that missed the unit does not confirm it.</p>
        {data.truncated && <p className="mt-2 font-medium text-amber-700">More changes than one scorecard reads: the oldest are left out.</p>}
      </div>

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="w-full min-w-[860px] text-left text-xs tabular-nums">
          <thead>
            <tr className="text-gray-500">
              <th className="px-3 py-2 font-medium">Kind of change</th>
              <th className="px-3 font-medium">Threshold</th>
              <th className="px-3 font-medium">Checked</th>
              <th className="px-3 font-medium">Labelled</th>
              <th className="px-3 font-medium">Yes was right</th>
              <th className="px-3 font-medium">No caught a wrong one</th>
              <th className="px-3 font-medium">Accuracy</th>
              <th className="px-3 font-medium">Suggestion</th>
            </tr>
          </thead>
          <tbody>
            {data.kinds.map((k) => (
              <tr key={k.kind} className="border-t border-gray-100 align-top">
                <td className="px-3 py-2 font-medium text-gray-900">{k.label}</td>
                <td className="px-3 py-2">
                  <div>{two(k.threshold)} <span className="text-gray-500">{k.setByPerson ? "set" : "default"}</span></div>
                  {k.last && !k.last.undo && (
                    <button type="button" disabled={readOnly || busy === k.kind} onClick={() => act(k.kind, "undo")} className="mt-1 rounded border border-gray-300 px-2 py-0.5 text-gray-700 disabled:opacity-50">Undo ({when(k.last.at)})</button>
                  )}
                </td>
                <td className="px-3 py-2">{k.checked}</td>
                <td className="px-3 py-2">{k.labelled}</td>
                <td className="px-3 py-2">{pct(k.precision)} <span className="text-gray-500">of {k.yes}</span></td>
                <td className="px-3 py-2">{pct(k.catchRate)} <span className="text-gray-500">of {k.no}</span></td>
                <td className="px-3 py-2">{pct(k.accuracy)}</td>
                <td className="px-3 py-2"><Suggestion k={k} busy={busy} act={act} readOnly={readOnly} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="rounded-xl border border-gray-200 bg-white p-3 text-xs text-gray-700">
        <button type="button" onClick={() => setShowPlatforms(!showPlatforms)} className="underline">{showPlatforms ? "Hide" : "By Jev version and by platform"}</button>
        {showPlatforms && (
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            {[["Jev version", data.byModel], ["Read by (shown only, never tuned on)", data.byPlatform]].map(([title, list]) => (
              <table key={title} className="w-full text-left tabular-nums">
                <thead><tr className="text-gray-500"><th className="py-1 pr-3 font-medium">{title}</th><th className="pr-3 font-medium">Checked</th><th className="pr-3 font-medium">Labelled</th><th className="font-medium">Accuracy</th></tr></thead>
                <tbody>
                  {list.map((g) => <tr key={g.key} className="border-t border-gray-100"><td className="py-1 pr-3">{g.key}</td><td className="pr-3">{g.checked}</td><td className="pr-3">{g.labelled}</td><td>{pct(g.accuracy)}</td></tr>)}
                </tbody>
              </table>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
