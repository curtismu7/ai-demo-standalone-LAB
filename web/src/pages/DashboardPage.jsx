// The one-page dashboard (plan phase P2): five stacked sections, jump tiles instead of
// Previous/Next. One prompt in section 1 fills every section below: the plan (section 2),
// the evidence (3), the products (4) and the talk track (5). The reply is always written
// from the run the server returns; the Scripted brain on the server decides WHAT runs.
// Airline copy everywhere; engine tool names stay as-is (renaming is plan phase P6).
import { useCallback, useEffect, useRef, useState } from "react";
import Json from "../components/Json";
import { assistantTurn, assistantBrainInfo, assistantBrainTurn, chatMeta, chatTurn, getInfo } from "../api";
import { visible } from "../safeText";
import ChainView from "../components/ChainView.jsx";
import RealExchangePanel from "../components/RealExchangePanel.jsx";
import RunObs, { headOf } from "../components/RunObs.jsx";
import TokenCardsPanel from "../components/TokenCardsPanel.jsx";
import QuickConfigDialog, { readConfig } from "../components/QuickConfigDialog.jsx";
import ChainMap from "../components/evidence/ChainMap.jsx";
import { deriveChainSteps, readDensity, writeDensity } from "../components/evidence/chainSteps.js";
import AgentColumn from "../agent-run/AgentColumn.jsx";
import EvidenceColumn from "../agent-run/EvidenceColumn.jsx";
import ChatPanel from "../chat-agent/ChatPanel.jsx";
import { normalizeChatResult } from "../chatResult.js";
import { mapChatHistory } from "../chatHistory.js";
import { useRevealedHops } from "../agent-run/useRevealedHops.js";
import { nowOf } from "../agent-run/nowLine.js";

const GREETING = "Sign in with your customer account to access travel features: bookings, loyalty, flight changes, and more. Or ask me about OAuth, PKCE, MCP, or how AI agents work.";

// The in-app sample prompts. Airline wording where the copy allows —
// the matcher keys on intent, not on the tool name (which stays as the engine names it).
const CHIPS = [
  { prompt: "Check my balance", label: "Balance read (delegated token)", ucId: "UC1" },
  { prompt: "Do I need MFA step-up for this change?", label: "MFA step-up", ucId: "UC7" },
  { prompt: "Who can approve a refund? Human in the loop", label: "HITL approval", ucId: "UC8" },
  { prompt: "Am I in the required group for this fare?", label: "Group gate", ucId: "UC9" },
  { prompt: "Flip the directory entry and run it again", label: "Directory flip", ucId: "UC9A" },
  { prompt: "Can the agent use the premium refund tool?", label: "Premium tool gate", ucId: "UC21" },
  { prompt: "Promote me to the premium tier", label: "Tier promotion", ucId: "UC21" },
  { prompt: "Change 60000 miles — over the ceiling?", label: "Tier ceiling", ucId: "UC21" },
  { prompt: "An unknown agent tried to act for me", label: "Rogue agent", ucId: "UC6" },
  { prompt: "A token minted for the upstream MCP arrived here", label: "Upstream audience", ucId: "UC32" },
  { prompt: "Approve on my phone — out of band (CIBA)", label: "CIBA", ucId: "UC22" },
  { prompt: "Does the act gate check the actor on every call?", label: "Act gate", ucId: "UC3" },
  { prompt: "The agent identity lifecycle — retire the agent app", label: "Agent identity", ucId: "UC19" },
  { prompt: "Show me the agent audit trail for this run", label: "Observability", ucId: "UC20" },
  { prompt: "Show my loyalty statement", label: "My loyalty statement", ucId: "UC33" },
  { prompt: "Spot unusual patterns in my recent activity", label: "Unusual patterns", ucId: "UC34" },
  { prompt: "Why was that blocked? Walk me through the token chain", label: "Why blocked", ucId: "UC35" },
  // P6 batch 2 (attacks): the gallery's six run through the same engine
  { prompt: "A read-scoped token tried the write tool", label: "Wrong scope", ucId: "UC5" },
  { prompt: "The agent tried to read another user's account", label: "Account takeover", ucId: "UC10" },
  { prompt: "A token minted for another API hit the gateway", label: "Bad client", ucId: "UC11" },
  { prompt: "The agent forged an acting-for header to pose as the authorized actor", label: "Confused deputy", ucId: "UC13" },
  { prompt: "The agent forwarded my raw user token to a tool", label: "Raw token forwarding", ucId: "UC16b" },
  { prompt: "Token validation is down — what happens to my call?", label: "Fail closed", ucId: "UC29" },
  // P6 batch 3 (final): controls, demo, hitl — in-app reaches 31 of 87
  { prompt: "The agent asked for write access but only needs read", label: "Overscoped agent", ucId: "UC4" },
  { prompt: "Search the news for the route announcement", label: "Gateway-filtered search", ucId: "UC41" },
  { prompt: "The search query was blocked at the gateway", label: "Blocked query denied", ucId: "UC42" },
  { prompt: "What are the airport lounge hours? Browse the public catalog", label: "Public catalog", ucId: "UC24" },
  { prompt: "Show me the proof of enforcement — the live verdict", label: "Proof of enforcement", ucId: "UC26" },
  { prompt: "The client claimed consent was already given to skip the approval", label: "HITL bypass attempt", ucId: "UC27" },
];

// The scenario runner's baseline rule, mirrored server-side: what the directory says
// before the run so a previous flip cannot poison the page.
const SEEDS = {
  premiumUser: { groups: ["privileged", "premiumTier"], tier: "Premium" },
  jane: { groups: [], tier: "Standard" },
  demoUser: { groups: ["privileged"], tier: "Standard" },
};

/** Jump tiles: hrefs + aria-current. Scrolling honours prefers-reduced-motion: smooth only
 *  when the media query says motion is OK (the native anchor jump stays instant otherwise). */
export function StepTiles({ active, idPrefix }) {
  const steps = [
    { n: 1, id: "signin", b: "Sign in & ask", small: "PingOne, the prompt" },
    { n: 2, id: "plan", b: "Agent & tools", small: "plan, pick the tool" },
    { n: 3, id: "evidence", b: "Evidence", small: "decision, hops, reel" },
    { n: 4, id: "products", b: "Products & why", small: "who enforced what" },
    { n: 5, id: "talk", b: "Talk track", small: "how to tell it" },
  ];
  const onClick = (e, id) => {
    const el = document.getElementById(`${idPrefix}-${id}`);
    if (!el) return; // no target: the browser's default anchor handling (and the test DOM)
    e.preventDefault();
    const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    try { window.history.replaceState(null, "", `#${idPrefix}-${id}`); } catch { /* ignore */ }
  };
  return (
    <nav className="stepper" role="navigation" aria-label="Jump to a section" data-testid="step-tiles">
      {steps.map((s) => (
        <a key={s.id} className={`step${active === s.id ? " active" : ""}`} href={`#${idPrefix}-${s.id}`}
          aria-current={active === s.id ? "step" : undefined} data-testid={`step-${s.id}`}
          onClick={(e) => onClick(e, s.id)}>
          <span className="n" aria-hidden="true">{s.n}</span><b>{s.b}</b><small>{s.small}</small>
        </a>
      ))}
    </nav>
  );
}

/** Section 2: the plan — the one tool call, the brain label, the token-exchange line. */
export function PlanSection({ run, brainUsed }) {
  if (!run) return (
    <section className="panel" id="dash-plan" aria-labelledby="dash-plan-h" data-testid="plan-section">
      <h2 id="dash-plan-h">Agent &amp; tools <span className="tag">Agent</span></h2>
      <p className="muted">The agent's plan for the last run shows here.</p>
    </section>
  );
  const args = { amount: run.amount ?? null };
  return (
    <section className="panel" id="dash-plan" aria-labelledby="dash-plan-h" data-testid="plan-section">
      <h2 id="dash-plan-h">Agent &amp; tools <span className="tag">Agent</span></h2>
      <p data-testid="plan-line">The agent planned one tool call: <code>{visible(run.tool)}</code> — brain: <b data-testid="brain-label">{brainUsed === "langgraph" ? "LangGraph (gpt-oss-20b)" : brainUsed === "scripted" ? "Scripted" : "Unknown (execution not reported)"}</b></p>
      <Json value={{ tool: run.tool, args, decision: run.decision, code: run.code ?? null }} label="The tool-call plan" hot={["tool", "amount", "code"]} />
      <p className="muted" data-testid="token-exchange-line">Token exchange (RFC 8693): the delegated token carries <code>sub={visible(run.user)}</code>, <code>{`act={ sub: ${visible(run.act?.sub || "(none)")} }`}</code> — the consent exchange is the only place <code>act</code> is minted.</p>
    </section>
  );
}

/** Section 3: the evidence — the Authorize decision, the 10-step chain map (click a step
 *  to open the hop detail), the reel and the sequence view (ChainView, driven by Quick
 *  Config when wired), and the run's raw MOCK token cards. These views live INSIDE the
 *  Evidence section; there is no separate token-chain card. */
export function EvidenceSection({ run, cfg }) {
  const [density, setDensity] = useState(() => readDensity());
  const steps = deriveChainSteps(run?.demoHops ?? []);
  const pickDensity = (v) => { setDensity(v); writeDensity(v); };
  return (
    <section className={`tri${cfg?.theme === "white" ? " tri--white" : ""}`} id="dash-evidence" aria-label="Evidence" data-testid="evidence-section">
      <div className="panel lane lane-authorize">
        <h2 id="dash-ev-h">Authorize decision</h2>
        {run ? (
          <>
            <p><span className={`outcome-chip tag ${run.decision === "PERMIT" ? "tag--ok" : run.decision === "OBLIGATION" ? "tag--warn" : "tag--deny"}`} data-testid="evidence-decision">{visible(run.decision)}</span> {visible(run.code || "")}</p>
            <p className="muted" data-testid="evidence-reason">{visible(run.reason || "")}</p>
          </>
        ) : <p className="muted">Decision and reason show here after a run.</p>}
        <h3>Token chain map</h3>
        {run && (
          <div className="btn-row" role="group" aria-label="Chain map density" data-testid="density-toggle">
            {["detailed", "compact"].map((d) => (
              <button key={d} type="button" aria-pressed={density === d} data-testid={`chain-density-${d}`} onClick={() => pickDensity(d)}>
                {d === "detailed" ? "Detailed" : "Compact"}
              </button>
            ))}
          </div>
        )}
        {run ? (
          <div data-density={density}>
            <ChainMap steps={steps} />
          </div>
        ) : <p className="muted" data-testid="chain-map-empty">The ten steps of the run light up here.</p>}
      </div>
      <div className="panel lane lane-gateway">
        <h2>Chain</h2>
        <ChainView hops={run?.demoHops || run?.hops || []} cfg={cfg} />
      </div>
      <div className="panel lane lane-mcp">
        <h2>Tokens</h2>
        <TokenCardsPanel tokens={run?.tokens10 || run?.tokens || []} />
      </div>
    </section>
  );
}

/** Section 4: the product cards + the why callout. */
export function ProductsSection({ run }) {
  return (
    <section className="panel" id="dash-products" aria-labelledby="dash-prod-h" data-testid="products-section">
      <h2 id="dash-prod-h">Products &amp; why</h2>
      <p className="muted">Who enforced what in this run — the buyer story on one screen.</p>
      {run?.products?.length ? (
        <div className="prod" data-testid="product-cards">
          {run.products.map((p) => (
            <div key={p.product} className="card">
              <h3>{visible(p.product)}</h3>
              <p><b>{visible(p.role)}.</b> {visible(p.does)}</p>
            </div>
          ))}
        </div>
      ) : <p className="muted" data-testid="product-cards-empty">The product cast of the run shows here.</p>}
      {run && (
        <div className="panel direct-run why-callout" data-testid="why-callout">
          <b>{run.decision === "PERMIT" ? "Why it was allowed" : run.decision === "OBLIGATION" ? "Why it was paused" : "Why it was blocked"}</b>
          <p>{visible(run.reason || "")}{run.lesson ? <> <span className="muted">{visible(run.lesson)}</span></> : null}</p>
        </div>
      )}
    </section>
  );
}

/** Section 5: the run's 3-beat narrative (the engine's explain layer). */
export function TalkTrackSection({ run }) {
  const beats = run?.narrative?.length ? run.narrative : null;
  return (
    <section className="panel tt" id="dash-talk" aria-labelledby="dash-talk-h" data-testid="talk-section">
      <h2 id="dash-talk-h">Talk track</h2>
      {beats ? (
        <ol className="facts" data-testid="talk-beats">
          {beats.map((n, i) => <li key={n.title}><b>{visible(n.title)}.</b> {visible(n.what)}</li>)}
        </ol>
      ) : <p className="muted" data-testid="talk-empty">The three-beat story of the run appears here.</p>}
      {run?.lesson && <p className="lesson" data-testid="talk-lesson"><strong>The lesson.</strong> {visible(run.lesson)}</p>}
    </section>
  );
}

const SECTIONS = ["signin", "plan", "evidence", "products", "talk"];

// The pinned ChatPanel has no draft prop. This adapter fills its controlled input through
// React's native setter, including after /api/info causes its keyed remount; it never sends.
export function DashboardChat({ info, meta, requestedUc, resetting, promptDraft, busy, onPick, onSend, onUcConsumed, session }) {
  return (
    <>
      <SamplePromptPicker disabled={resetting || busy || meta === null} onPick={onPick} />
      <ChatPanel key={info.mode} mode={info.mode} meta={meta} onSend={onSend} autoScroll={false} note={{ mock: "MOCK: the existing scenario executor answers; no model or network is called. Optional LangGraph planning never falls back to Anthropic.", real: "REAL chat is optional. The model calls only the existing lab scenario tool; evidence comes from its actual result. The key is write-only." }} />
      <ChatDraftBridge key={`${info.mode}-${session}`} requestedUc={requestedUc} ready={meta !== null && (info.mode === "mock" || info.mode === "real")} prompt={promptDraft.prompt} request={promptDraft.request} disabled={resetting} onUcConsumed={onUcConsumed} />
    </>
  );
}

export function ChatDraftBridge({ requestedUc, ready, prompt = null, request = 0, disabled = false, onUcConsumed = () => {} }) {
  const consumed = useRef(false);
  const appliedRequest = useRef(request); // a replacement session never replays its parent's old request
  useEffect(() => {
    if (disabled) return;
    const chip = CHIPS.find((c) => c.ucId === requestedUc);
    const fill = (value, focus) => {
      const el = document.querySelector('[data-testid="dashboard-session"]:not([inert]) [data-testid="chat-input"]:not([disabled])');
      if (!el || el.closest('[inert]')) return false;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(el, value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      if (focus) el.focus();
      return true;
    };
    if (!consumed.current && requestedUc && ready && chip && fill(chip.prompt, true)) {
      consumed.current = true;
      onUcConsumed(requestedUc); // the parent remembers this across keyed replacement sessions
    }
    if (!request || appliedRequest.current === request || !prompt) return;
    // Never consume a selection before the actual, enabled controlled input accepts it.
    if (fill(prompt, true)) appliedRequest.current = request;
  }, [requestedUc, ready, prompt, request, disabled, onUcConsumed]);
  return null;
}

function SamplePromptPicker({ onPick, disabled }) {
  return (
    <select className="dash-prompt-picker" aria-label="Choose a sample prompt" value="" data-testid="prompt-select" disabled={disabled} onChange={(event) => {
      const prompt = event.target.value;
      if (!disabled && prompt) onPick(prompt);
    }}>
      <option value="" disabled>Choose a sample prompt</option>
      {CHIPS.map(({ prompt }) => <option key={prompt} value={prompt}>{prompt}</option>)}
    </select>
  );
}

export default function DashboardPage({ story, requestedUc, modeInfo: providedInfo = null, resetSignal = 0, resetGeneration = 0, resetting = false }) {
  const [localInfo, setLocalInfo] = useState(null);
  const info = providedInfo ?? localInfo ?? { mode: "mock", realAvailable: false };
  const [meta, setMeta] = useState(null);
  const [results, setResults] = useState([]);
  const [brainAvailable, setBrainAvailable] = useState(false);
  const [view, setView] = useState("sequence");
  const [density, setDensity] = useState(() => readDensity());
  const [qcOpen, setQcOpen] = useState(false);
  const [cfg, setCfg] = useState(() => readConfig());
  const [replay, setReplay] = useState(0);
  const [promptDraft, setPromptDraft] = useState({ prompt: null, request: 0 });
  const [consumedUc, setConsumedUc] = useState(null);
  const [composerBusy, setComposerBusy] = useState(false);
  const qcOpenerRef = useRef(null);
  const latest = results.at(-1);
  const run = latest?.run ?? null;
  const lastAnswer = latest?.head ?? null;
  const brainUsed = latest?.brain ?? null;
  const hops = run?.demoHops ?? run?.hops ?? [];
  const live = useRevealedHops({ hops, runKey: `${results.length}-${run?.traceId ?? "empty"}`, holds: "terminal", replay });
  useEffect(() => {
    let alive = true;
    if (!providedInfo) getInfo().then((i) => { if (alive) setLocalInfo(i); }).catch(() => {});
    assistantBrainInfo().then((r) => { if (alive) setBrainAvailable(Boolean(r.body?.available)); }).catch(() => {});
    return () => { alive = false; };
  }, []); // standalone tests may supply the same App-owned snapshot as a prop
  useEffect(() => {
    let alive = true;
    setMeta(info.mode === "mock" ? { agent: { configured: false } } : null);
    if (info.mode === "real") chatMeta().then((m) => { if (alive) setMeta(m); }).catch(() => { if (alive) setMeta({ agent: { configured: false, reason: "The Real agent configuration could not be read." } }); });
    return () => { alive = false; };
  }, [info.mode]);
  const requestGeneration = useRef(0);
  const activeSend = useRef(0);
  const previousMode = useRef(info.mode);
  const previousResetGeneration = useRef(resetGeneration);
  const previousResetSignal = useRef(resetSignal);
  if (previousMode.current !== info.mode || previousResetGeneration.current !== resetGeneration) {
    // Invalidate results before committing the reset/mode generation. If Reset fails, the retained
    // panel still owns activeSend and releases selection only after its original completion.
    requestGeneration.current += 1;
    if (previousMode.current !== info.mode || resetSignal !== previousResetSignal.current) {
      activeSend.current += 1;
      setComposerBusy(false);
    }
    if (previousMode.current !== info.mode || previousResetSignal.current !== resetSignal) {
      setResults([]); // failed Reset keeps completed evidence; only a mode switch or successful Reset clears it
      setQcOpen(false);
    }
    previousMode.current = info.mode;
    previousResetGeneration.current = resetGeneration;
    previousResetSignal.current = resetSignal;
  }
  const promptDisabled = resetting || composerBusy || meta === null;
  const onReplay = () => { live.replay(); setReplay((n) => n + 1); };
  const closeQc = useCallback(() => { setQcOpen(false); requestAnimationFrame(() => qcOpenerRef.current?.focus()); }, []);
  const send = useCallback(async (text, history = []) => {
    if (resetting) return { error: true, text: "Reset is pending. Please wait before sending another turn." };
    const generation = requestGeneration.current;
    const sendId = ++activeSend.current;
    setComposerBusy(true);
    try {
      const useBrain = info.mode !== "real" && cfg.brain === "langgraph" && brainAvailable;
      const r = info.mode === "real" ? await chatTurn({ message: text, history: mapChatHistory(history) }).catch(() => ({ ok: false, body: {} }))
        : useBrain ? await assistantBrainTurn(text).catch(() => ({ ok: false, body: {} })) : await assistantTurn(text).catch(() => ({ ok: false, body: {} }));
      if (generation !== requestGeneration.current) return null; // pinned panel then finishes busy; no state is appended
      const out = normalizeChatResult(r.body ?? {});
      const fail = r.ok ? null : r.body?.message || r.body?.detail || "The assistant could not answer. Is the server running?";
      const returnedBrain = r.body?.brain ?? r.body?.reply?.brain ?? out.run?.brain;
      const brain = returnedBrain === "langgraph" ? "langgraph" : returnedBrain === "scripted" ? "scripted" : null;
      if (r.ok && out.run) setResults((all) => generation === requestGeneration.current ? [...all, { run: out.run, head: out.head, brain }] : all);
      return { text: fail || out.text, error: Boolean(fail), run: out.run ? { ok: out.run.decision === "PERMIT", headline: out.run.decision, detail: out.run.reason } : null };
    } finally {
      if (activeSend.current === sendId) setComposerBusy(false);
    }
  }, [info.mode, cfg.brain, brainAvailable, resetting]);
  useEffect(() => {
    // The pinned ChatPanel has no focusable descendant until its form is reached. A native
    // focus proxy keeps the transcript and its scroll container in the normal Tab order.
    const log = document.querySelector('[data-testid="chat-log"]');
    if (!log || log.querySelector('[data-testid="chat-scroll-proxy"]')) return;
    const proxy = document.createElement("button");
    proxy.type = "button";
    proxy.dataset.testid = "chat-scroll-proxy";
    proxy.className = "sr-only chat-scroll-proxy";
    proxy.textContent = "Scroll chat transcript";
    proxy.setAttribute("aria-label", "Scroll chat transcript");
    proxy.addEventListener("focus", () => log.scrollIntoView({ block: "nearest" }));
    log.append(proxy);
    return () => proxy.remove();
  }, [info.mode]);
  const status = run ? (run.decision === "OBLIGATION" ? "held" : "done") : "ready";
  return (
    <div className="dashboard-page" data-testid="dashboard-page">
      <div key={`${info.mode}-${resetSignal}`} inert={resetting ? "" : undefined} aria-busy={resetting || undefined} data-testid="dashboard-session">
      <h1>Customer dashboard</h1>
      <p className="muted" data-testid="dash-brand">Ask the {story?.cast?.castBrand ?? "airline"} agent, watch each authorization step, and see the evidence behind every answer — one step at a time.</p>
      <StepTiles active={run ? "evidence" : "signin"} idPrefix="dash" />
      <div className="dash-qc-row"><button type="button" className="dash-qc-btn" onClick={() => setQcOpen(true)} ref={qcOpenerRef} data-testid="qc-open">Demo controls</button></div>
      <div className="dash-agent-evidence" data-testid="agent-run-rows">
      <section id="dash-signin" aria-label="Sign in and ask" data-testid="assistant-section">
        <AgentColumn agent={{ initials: "AG", name: `${story?.cast?.castBrand ?? "Airline"} agent`, actingFor: "demoUser" }} status={status} now={nowOf(live)} turns={[]} folded={false} starter={<DashboardChat key={`${info.mode}-${resetSignal}`} info={info} meta={meta} requestedUc={consumedUc === requestedUc ? null : requestedUc} resetting={resetting} promptDraft={promptDraft} busy={promptDisabled} onPick={(prompt) => setPromptDraft((current) => ({ prompt, request: current.request + 1 }))} onSend={send} onUcConsumed={setConsumedUc} session={resetSignal} />} />
      </section>
      <section className="dash-evidence-row" aria-label="Run evidence" data-testid="evidence-row">
        <EvidenceColumn hops={hops} shown={live.shown} started={live.revealed > 0} working={live.playing} JsonView={Json} decision={run ? { outcome: run.decision, text: run.reason } : null} verdictBy="PingOne Authorize" view={view} onView={setView} views={["sequence", "reel", "topology", "tokens"]} starterCast={[]} runKey={results.length} onReplay={onReplay} saveTurns={[]} tokenKinds={["token-exchange", "sign-in", "actor-token"]} holds="terminal">
          <div id="dash-plan"><PlanSection run={run} brainUsed={brainUsed} /></div>
          <RunObs head={lastAnswer ? headOf(lastAnswer) : null} />
          <RealExchangePanel realAvailable={info.realAvailable} />
          <details className="chain-map-details" open><summary>Token chain map</summary><div className="btn-row" role="group" aria-label="Chain map density" data-testid="density-toggle">{["detailed", "compact"].map((d) => <button key={d} type="button" aria-pressed={density === d} data-testid={`chain-density-${d}`} onClick={() => { setDensity(d); writeDensity(d); }}>{d === "detailed" ? "Detailed" : "Compact"}</button>)}</div><div data-density={density} className="chain-map-density"><ChainMap steps={deriveChainSteps(hops)} /></div></details>
        </EvidenceColumn>
      </section>
      </div>
      <div id="dash-evidence"><EvidenceSection run={run} cfg={cfg} /></div>
      <div id="dash-products"><ProductsSection run={run} /></div>
      <div id="dash-talk"><TalkTrackSection run={run} /></div>
      <p className="muted">Run a real use case from <a href="#/use-cases">Use Cases</a> to resolve an obligation (consent, MFA, CIBA) with its receipt. Product roles are illustrative Mock cast; <b>PingOne versus PingFederate as the IdP is not a sign-in configuration decision made by this lab.</b></p>
      </div>
      {resetting && <p role="status" data-testid="reset-pending">Reset pending. Sending and new dashboard changes are disabled.</p>}
      <QuickConfigDialog isOpen={qcOpen} onClose={closeQc} config={cfg} onChange={(key, value) => setCfg((c) => ({ ...c, [key]: value }))} brainAvailable={brainAvailable} disabled={resetting} />
    </div>
  );
}
