import { useEffect, useMemo, useState } from "react";
import PatternDiagram from "./PatternDiagram";
import { getJson } from "../api";

/** The run's hops as the kit's call data, one entry per arrow. The lanes (browser/bff/idp/gateway/agent)
 * map onto the diagram's boxes (user/mint/agent/gateway/policy/tool): browser->user, bff->mint, idp->mint,
 * gateway->gateway, agent->agent. Verdict: the hop's own. */
const HOP_NODE = { browser: "user", bff: "mint", idp: "mint", gateway: "gateway", agent: "agent" };

export function hopCalls(run) {
  if (!run || !Array.isArray(run.hops)) return [];
  return run.hops
    .map((h) => ({ from: HOP_NODE[h.from] ?? h.from, to: HOP_NODE[h.to] ?? h.to, hop: { title: h.label ?? h.kind, fact: h.fact ?? "", verdict: h.verdict ?? "ok", request: h.request, response: h.response } }))
    .filter((c) => c.from !== c.to);
}

export default function DiagramTab({ resetSignal, run = null }) {
  const [pattern, setPattern] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { setPattern(null); getJson(`/api/diagram?name=delegation-flow`).then(setPattern, (e) => setError(e.message)); }, []);
  // The last run's hops ride on the matching arrows: the expanded box shows what went over the wire.
  const withHops = useMemo(() => {
    if (!pattern) return null;
    const calls = hopCalls(run);
    if (!calls.length) return pattern;
    const steps = pattern.steps.map((st) => ({ ...st }));
    let ci = 0;
    for (const st of steps) if (st.from === calls[ci]?.from && st.to === calls[ci]?.to) st.hop = calls[ci++].hop;
    return { ...pattern, steps };
  }, [pattern, run]);
  if (error) return <p className="field-error" role="alert">Could not load the diagram ({error}).</p>;
  if (!withHops) return <p className="muted">Loading...</p>;
  return (
    <>
      <PatternDiagram pattern={withHops} resetSignal={resetSignal} />
    </>
  );
}
