import { useCallback, useEffect, useRef, useState } from "react";
import PolicyGate from "./components/PolicyGate";
import DiagramTab from "./components/DiagramTab";
import TalkTrack from "./components/TalkTrack";
import ReturnLink from "./return-link/ReturnLink.jsx";
import AppControls from "./shell/ShellBar.jsx";
import VerifyMark from "./components/VerifyMark.jsx";
import ModeModal from "./mode-modal/ModeModal.jsx";
import WelcomePage from "./pages/WelcomePage.jsx";
import ObservabilityPage from "./pages/ObservabilityPage.jsx";
import AirlinePage from "./pages/AirlinePage.jsx";
import AccountChip from "./components/AccountChip.jsx";
import UseCasesPage from "./pages/UseCasesPage.jsx";
import DashboardOnePage from "./pages/DashboardPage.jsx";
import { readReturnContext } from "./return-link/returnTargets.js";
import { scenarioFor } from "./handoffMap";
import { takeReturn } from "./returned";
import { getJson, resetWorkspace } from "./api";
export const ROUTES = [
  { id: "dashboard", href: "#/dashboard", label: "Dashboard" },
  { id: "use-cases", href: "#/use-cases", label: "Use Cases" },
  { id: "observability", href: "#/observability", label: "Observability" },
  { id: "guide", href: "#/guide", label: "Guide" },
  { id: "welcome", href: "#/welcome", label: "Welcome" },
  { id: "airline", href: "#/airline", label: "Airline" },
];
const DIAGRAM_ROUTE = "diagram"; // the stage-1 diagram view stays reachable under #/diagram (noted in the P1 PR)

const hashRoute = () => {
  const h = window.location.hash.replace(/^#\/?/, "");
  const m = /^scenario-([a-z0-9-]{1,40})$/.exec(h);
  if (m) return { route: "use-cases", scenario: m[1] };
  if (h === DIAGRAM_ROUTE) return { route: DIAGRAM_ROUTE, scenario: null };
  return { route: ROUTES.some((r) => r.id === h) ? h : "dashboard", scenario: null };
};

// The Real-or-mock modal's lines (it replaced the simulation banner). Real here is limited: one live PingOne token exchange (the dashboard's Real panel) and,
// when the owner has configured it, a real login (the account chip's Sign in, which works in either mode); the rest stays the mock engine.
const MODE_LINES = {
  mock: "Everything here is simulated: bookings, tokens and decisions come from this lab's mock engine, and the assistant is scripted. Nothing calls a real airline, identity provider, gateway or tenant, except the optional Sign in once the owner has configured a real login. Every value is a labelled demo value.",
  real: "The dashboard's Real PingOne exchange panel sends one live token exchange to your PingOne, and the optional Sign in (when configured) logs in a real user. The policy engine, the directory, the OTP, the bookings, the run logs and the assistant stay simulated.",
};

// ui-pattern: allow P3 the dashboard frame is the wide catalog layout this lab ships with; P3 narrows it in a later phase
export default function App() {
  // Opened from Customer Agent LAB: preselect the matching scenario (handoffMap.js), once, on load.
  const [handoff] = useState(() => readReturnContext(window.location.search));
  // Came Back from a lab this page handed off to (?returned=<app>&uc=<id>): open the Use
  // Cases page with that use case preselected. takeReturn() also strips the two parameters
  // from the address bar. Ids only; an unknown app or a malformed id is ignored entirely.
  const [returned] = useState(() => takeReturn());
  const [story, setStory] = useState(null);
  const [modeInfo, setModeInfo] = useState(null); // one current /api/info snapshot for the header, modal and dashboard
  const [error, setError] = useState(null);
  const [route, setRoute] = useState(hashRoute().route);
  const [lastRun, setLastRun] = useState(null); // the use-cases page's last run; the diagram shows its hops in the expanded boxes
  const [requested, setRequested] = useState(() => hashRoute().scenario || scenarioFor(handoff));
  // Back from a hand-off: open the Use Cases page with the returned use case preselected
  // (the launcher shows its chip; the visitor has already seen the run once).
  useEffect(() => {
    if (!returned) return;
    setRoute("use-cases");
    setRequested(returned.uc);
  }, []); // once, on load
  const [presenter, setPresenter] = useState(false);
  const [talkOpen, setTalkOpen] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);
  const [resetState, setResetState] = useState({ generation: 0, pending: false });
  const [resetMsg, setResetMsg] = useState("");

  useEffect(() => { getJson("/api/scenarios").then((j) => { setStory(j); setError(null); }, (e) => setError(e.message)); }, []);
  useEffect(() => {
    const on = () => { const p = hashRoute(); setRoute((r) => (p.route === r ? r : p.route)); setRequested((v) => (p.scenario === v ? v : p.scenario)); };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const pickScenario = (sid) => { try { window.history.replaceState(null, "", `#/scenario-${sid}`); } catch { /* ignore */ } };
  // P5 launcher: "Runs here" goes to the dashboard with the use case preselected; the
  // dashboard's assistant turn runs it (the same entry path a chip takes).
  const runHere = (ucId) => {
    setRoute("dashboard");
    setRequested((v) => (v === ucId ? v : ucId));
    try { window.history.replaceState(null, "", "#/dashboard"); } catch { /* ignore */ }
  };

  useEffect(() => {
    const on = (e) => {
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (e.key === "p" || e.key === "P") setPresenter((v) => !v);
      else if (e.key === "Escape") setPresenter(false);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  const resettingRef = useRef(false);
  const reset = useCallback(async () => {
    if (resettingRef.current) return; // repeated clicks share the one pending server Reset
    resettingRef.current = true;
    // Invalidate this turn immediately; a second click while the server works changes no client state.
    setResetState((s) => ({ generation: s.generation + 1, pending: true }));
    const ok = await resetWorkspace().catch(() => false);
    resettingRef.current = false;
    setResetState((s) => ({ generation: s.generation + 1, pending: false }));
    if (ok) {
      setResetSignal((n) => n + 1);
      setLastRun(null);
      setResetMsg("Reset: your workspace's directory flips and runs are back to defaults.");
    } else setResetMsg("Reset failed on the server; the dashboard was not cleared. Your last run may still be displayed.");
  }, []);

  return (
    <div className={`app${presenter ? " app--presenter" : ""}`}>
      <a className="skip" href="#main">Skip to content</a>
      <AppControls route={route} onReset={reset} presenter={presenter} onTogglePresenter={() => setPresenter((v) => !v)} talkTrack={{ active: talkOpen, onToggle: () => setTalkOpen((v) => !v), talk: story?.talkTrack ?? [] }} onModeChange={setModeInfo} />
      <div className="account-row"><ReturnLink app="ai-demo-standalone" variant="header" /><VerifyMark id="ai-demo-standalone" /><AccountChip /></div>
      <main id="main" tabIndex={-1}>
        <ReturnLink app="ai-demo-standalone" />
        <p className="sr-only" role="status" aria-live="polite" data-testid="reset-message">{resetMsg}</p>
        {error ? <p className="app-error" role="alert">Could not load the lab ({error}). Is the server running?</p> : !story ? <p className="muted">Loading...</p> : (
          <>
            {presenter && route !== "guide" && (
              <aside className="presenter-say" data-testid="presenter-say" aria-label="Talk track">
                {story.talkTrack.filter((t) => (route === "dashboard" || route === "use-cases" ? ["say-first", "one-engine", "groups", "tiers", "who-acting", "unverified"] : ["say-first"]).includes(t.id)).map((t) => <p key={t.id}><strong>{t.title}.</strong> {t.say}</p>)}
              </aside>
            )}
            {route === "dashboard" && <DashboardOnePage story={story} requestedUc={requested && /^UC/.test(requested) ? requested : null} modeInfo={modeInfo} resetSignal={resetSignal} resetGeneration={resetState.generation} resetting={resetState.pending} />}
            {route === "use-cases" && <UseCasesPage story={story} resetSignal={resetSignal} requestedId={requested} onSelect={pickScenario} onRunHere={runHere} onRun={setLastRun} />}{route === "guide" && <GuidePage story={story} resetSignal={resetSignal} lastRun={lastRun} />}
            {route === "observability" && <ObservabilityPage resetSignal={resetSignal} />}
            {route === "welcome" && <WelcomePage />}
            {route === "airline" && <AirlinePage />}
            {route === DIAGRAM_ROUTE && <DiagramRoute resetSignal={resetSignal} lastRun={lastRun} />}
          </>
        )}
      </main>
      <ModeModal mode={modeInfo?.mode ?? null} lines={MODE_LINES} storageKey="aidemo-mode" />
    </div>
  );
}

// The guided-walk runner stays on Use Cases; that page owns its scenario list and obligations.

// The Guide page: the diagram view plus the talk track, under one h1.
function GuidePage({ story, resetSignal, lastRun }) {
  return (
    <>
      <h1>Guide</h1>
      <DiagramTab resetSignal={resetSignal} run={lastRun} />
      <TalkTrack talk={story.talkTrack} />
    </>
  );
}

// The stage-1 diagram tab keeps its own view under #/diagram so nothing is lost; the Guide page renders it too.
function DiagramRoute({ resetSignal, lastRun }) {
  return (
    <>
      <h1>Diagram</h1>
      <DiagramTab resetSignal={resetSignal} run={lastRun} />
    </>
  );
}
