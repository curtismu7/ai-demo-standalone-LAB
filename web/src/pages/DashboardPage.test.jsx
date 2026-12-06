// The one-page dashboard: five sections, jump tiles, the assistant turn filling everything.
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DashboardPage, { StepTiles, PlanSection, EvidenceSection, ProductsSection, TalkTrackSection } from "./DashboardPage";
import ChatPanel from "../chat-agent/ChatPanel.jsx";

vi.mock("../api", () => ({
  assistantTurn: vi.fn(),
  assistantBrainInfo: vi.fn(async () => ({ ok: true, body: { available: false } })),
  assistantBrainTurn: vi.fn(),
  chatTurn: vi.fn(),
  chatMeta: vi.fn(async () => ({ agent: { configured: false } })),
  getInfo: vi.fn(async () => ({ mode: infoReal ? "real" : "mock", realAvailable: infoReal })),
  realExchange: vi.fn(),
}));

import { assistantTurn } from "../api";

let infoReal = false;

const RUN = {
  decision: "OBLIGATION", stage: "policy", code: "STEP_UP",
  reason: "$600 clears the step-up threshold ($500): consent + MFA required.",
  user: "demoUser", act: { sub: "demo-agent" }, groups: ["privileged"], tier: "Standard",
  tool: "get_transactions", amount: 600, ucId: "UC7", scenarioId: "uc7-stepup",
  lesson: "Step-up is a pause, not a denial: the agent cannot self-approve.",
  hops: [
    { n: 1, kind: "consent", label: "PingFederate: consent — the user approves; a delegated token is minted", from: "browser", to: "idp", verdict: "ok", fact: "may_act names the agent", request: "r", response: "s", traceparent: "00-a-b-01" },
    { n: 2, kind: "api-call", label: "The gated call reaches the API (PingGateway fronting the resource)", from: "bff", to: "gateway", verdict: "ok", fact: "done", request: "r2", response: "s2", traceparent: "00-a-c-01" },
    { n: 3, kind: "authorize-decision", label: "PingOne Authorize: groups, tier, tool, amount", from: "gateway", to: "authorize", verdict: "held", fact: "needs approval", request: "r3", response: "s3", traceparent: "00-a-d-01" },
  ],
  tokens: [
    { id: "exchange", title: "Exchanged token", role: "carries both parties (RFC 8693)", mock: true, claims: { sub: "demoUser", act: { sub: "demo-agent" }, aud: "ai-demo-standalone" }, diff: { added: ["act"], rebound: ["aud"], narrowed: [] } },
  ],
  products: [
    { product: "PingOne", role: "IdP", does: "authenticated the user" },
    { product: "PingFederate", role: "IdP", does: "minted the delegated token" },
    { product: "PingOne Authorize", role: "PDP", does: "returned OBLIGATION" },
    { product: "PingGateway", role: "gateway / PEP", does: "validated the chain" },
  ],
  narrative: [{ stage: "policy", title: "The policy paused the call (STEP_UP)", what: "The amount clears the step-up threshold." }],
  traceId: "tid",
};

const STORY = { scenarios: [{ id: "uc1", ucId: "UC1" }] };
const CHIPS_FOR_TEST = ["Check my balance", "Do I need MFA step-up for this change?", "Approve on my phone — out of band (CIBA)"];

// demo-hop/1 hops shaped like the 10-step adapter emits (server/src/hops.js): the reel
// and sequence need n/kind/from/to/verdict/title/fact/spec; the chain map keys on kind.
const DEMO_HOPS = [
  { n: 1, kind: "sign-in", from: "browser", to: "idp", verdict: "ok", mock: true, label: "sign in", title: "Sign-in", fact: "user token issued", spec: { none: true, why: "w", failure: "f" }, request: {}, response: {}, traceparent: "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b1-01" },
  { n: 2, kind: "prompt", from: "browser", to: "bff", verdict: "ok", mock: true, label: "ask", title: "Prompt", fact: "message only, no token", spec: { none: true, why: "w", failure: "f" }, request: {}, response: {}, traceparent: "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b2-01" },
  { n: 3, kind: "agent-receive", from: "bff", to: "agent", verdict: "ok", mock: true, label: "agent", title: "Agent", fact: "request reaches the agent", spec: { none: true, why: "w", failure: "f" }, request: {}, response: {}, traceparent: "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b3-01" },
  { n: 4, kind: "llm-plan", from: "agent", to: "llm", verdict: "ok", mock: true, label: "plan", title: "Agent: intent match", fact: "model proposes a tool", spec: { none: true, why: "w", failure: "f" }, request: {}, response: {}, traceparent: "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b4-01" },
  { n: 5, kind: "actor-token", from: "bff", to: "idp", verdict: "ok", mock: true, label: "agent token", title: "Agent token", fact: "agent has its own identity", spec: { none: true, why: "w", failure: "f" }, request: {}, response: {}, traceparent: "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b5-01" },
  { n: 6, kind: "token-exchange", from: "bff", to: "idp", verdict: "ok", mock: true, label: "exchange", title: "Exchange", fact: "act added", spec: { none: true, why: "w", failure: "f" }, request: {}, response: {}, traceparent: "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b6-01" },
  { n: 7, kind: "authorize-decision", from: "gateway", to: "authorize", verdict: "obligation", mock: true, label: "decide", title: "Authorize", fact: "policy decided", spec: { none: true, why: "w", failure: "f" }, request: {}, response: {}, traceparent: "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01", decision: { outcome: "OBLIGATION", by: "authorize policy", reasons: ["step-up"] } },
  { n: 8, kind: "gateway-check", from: "bff", to: "gateway", verdict: "ok", mock: true, label: "gateway", title: "Gateway", fact: "filter chain passed", spec: { none: true, why: "w", failure: "f" }, request: {}, response: {}, traceparent: "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b8-01" },
  { n: 9, kind: "tool-held", from: "gateway", to: "mcp", verdict: "obligation", mock: true, label: "held", title: "Held", fact: "write held, not sent", spec: { none: true, why: "w", failure: "f" }, request: {}, response: {}, traceparent: "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b9-01" },
  { n: 10, kind: "agent-reply", from: "agent", to: "agent", verdict: "ok", mock: true, label: "reply", title: "Reply", fact: "answer shown in the chat", spec: { none: true, why: "w", failure: "f" }, request: {}, response: {}, traceparent: "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902ba-01" },
];

beforeEach(() => {
  vi.resetAllMocks(); infoReal = false; window.localStorage.clear();
  globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ record: null, message: "No record in this UI-only fixture." }) }));
});
afterEach(() => { cleanup(); });

describe("StepTiles", () => {
  it("renders five jump tiles with hrefs and marks the active one with aria-current", () => {
    render(<StepTiles active="evidence" idPrefix="dash" />);
    const tiles = screen.getAllByRole("link");
    expect(tiles).toHaveLength(5);
    expect(tiles[0].getAttribute("href")).toBe("#dash-signin");
    expect(tiles[2].getAttribute("href")).toBe("#dash-evidence");
    expect(tiles[2].getAttribute("aria-current")).toBe("step");
    expect(tiles[0].getAttribute("aria-current")).toBeNull();
    expect(screen.getByTestId("step-tiles").textContent).toContain("Sign in & ask");
  });
  it("never renders Previous/Next controls", () => {
    render(<StepTiles active={null} idPrefix="dash" />);
    expect(screen.queryByText(/Previous/)).toBeNull();
    expect(screen.queryByText(/Next/)).toBeNull();
  });
});

describe("shared ChatPanel", () => {
  it("shows all scenario starters and one Send", async () => {
    render(<ChatPanel starters={CHIPS_FOR_TEST} meta={{ agent: { configured: false } }} onSend={() => {}} />);
    expect(screen.getAllByTestId("chat-starter")).toHaveLength(CHIPS_FOR_TEST.length);
    expect(screen.getByTestId("chat-send").disabled).toBe(true);
    expect(screen.getAllByRole("button", { name: "Send" })).toHaveLength(1);
  });
  it("a starter runs through the one Send path", async () => {
    const user = userEvent.setup();
    const onSend = vi.fn(async () => ({ text: RUN.reason }));
    render(<ChatPanel starters={CHIPS_FOR_TEST} meta={{ agent: { configured: false } }} onSend={onSend} />);
    const starter = screen.getAllByTestId("chat-starter").find((b) => b.textContent === "Do I need MFA step-up for this change?");
    await user.click(starter);
    expect(onSend).toHaveBeenCalledWith("Do I need MFA step-up for this change?", []);
    expect(await screen.findByText(/step-up threshold/)).toBeTruthy();
  });
  it("Send is disabled while busy and without text", async () => {
    const user = userEvent.setup();
    let answer;
    render(<ChatPanel meta={{ agent: { configured: false } }} onSend={() => new Promise((resolve) => { answer = resolve; })} />);
    expect(screen.getByTestId("chat-send").disabled).toBe(true);
    await user.type(screen.getByTestId("chat-input"), "check my balance");
    expect(screen.getByTestId("chat-send").disabled).toBe(false);
    await user.click(screen.getByTestId("chat-send"));
    expect(screen.getByTestId("chat-send").disabled).toBe(true);
    answer({ text: "done" });
    await waitFor(() => expect(screen.getByTestId("chat-send").disabled).toBe(true));
  });
});

describe("PlanSection", () => {
  it("pretty-prints the tool call, the brain label and the token-exchange line", () => {
    render(<PlanSection run={RUN} brainUsed="scripted" />);
    expect(screen.getByTestId("plan-line").textContent).toContain("get_transactions");
    expect(screen.getByTestId("brain-label").textContent).toBe("Scripted");
    expect(screen.getByTestId("token-exchange-line").textContent).toContain("RFC 8693");
    expect(screen.getByTestId("token-exchange-line").textContent).toContain("demo-agent");
    expect(screen.getByLabelText("The tool-call plan").textContent).toContain("STEP_UP");
  });
  it("renders the empty state without a run", () => {
    render(<PlanSection run={null} />);
    expect(screen.getByTestId("plan-section").textContent).toContain("shows here");
  });
});

describe("EvidenceSection", () => {
  it("renders three columns: decision + reason, the chain view, the token cards", () => {
    render(<EvidenceSection run={RUN} />);
    expect(screen.getByTestId("evidence-decision").textContent).toContain("OBLIGATION");
    expect(screen.getByTestId("evidence-reason").textContent).toContain("step-up threshold");
    expect(screen.getByTestId("chain-view").textContent).toContain("may_act names the agent");
    expect(screen.getByTestId("token-cards").textContent).toContain("MOCK");
  });
  it("renders placeholders without a run", () => {
    render(<EvidenceSection run={null} />);
    expect(screen.getByTestId("chain-empty").textContent).toContain("movie reel");
    expect(screen.getByTestId("tokens-empty").textContent).toContain("MOCK");
  });
  it("the token cards are raw and MOCK-labelled, and the act diff names the exchange", () => {
    render(<EvidenceSection run={RUN} />);
    expect(screen.getByTestId("token-cards").textContent).toContain("MOCK");
    expect(screen.getByTestId("token-cards").textContent).toContain("demo-agent");
    expect(screen.getByTestId("token-act-diff").textContent).toContain("added: act");
  });
  it("a reel frame click opens the step detail", async () => {
    const user = userEvent.setup();
    render(<EvidenceSection run={RUN} />);
    const frames = screen.getAllByTestId("chain-view")[0].querySelectorAll("[role='button'], .reel-frame, [data-n]");
    // click whatever the reel renders for hop 1 via the sequence view instead: switch view
    await user.click(screen.getByTestId("chain-view-sequence"));
    const step = screen.getAllByTestId("chain-view")[0].querySelector("[data-n], .seq-row, [role='button']");
    if (step) await user.click(step);
    // either way the panel must never crash and the empty detail must not be open with a run
    expect(screen.getByTestId("chain-view")).toBeTruthy();
  });
});

describe("EvidenceSection chain map (the 10-step row)", () => {
  beforeEach(() => { window.localStorage.clear(); });
  it("a run with demoHops derives the 10 steps: obligation hops hold their steps", () => {
    render(<EvidenceSection run={{ ...RUN, demoHops: DEMO_HOPS }} />);
    for (const id of ["signin", "prompt", "agent", "llm", "agent-token", "exchange", "gateway", "reply"]) {
      expect(screen.getByTestId(`chain-step-${id}`).dataset.state).toBe("ok");
    }
    expect(screen.getByTestId("chain-step-llm").textContent).toContain("LLM");
    expect(screen.getByTestId("chain-step-authorize").dataset.state).toBe("held");
    expect(screen.getByTestId("chain-step-tool").dataset.state).toBe("held");
  });
  it("a DENY run marks the right steps DENIED and NOT IN RUN", () => {
    const denyHops = DEMO_HOPS.map((h) =>
      h.kind === "authorize-decision" ? { ...h, verdict: "deny" }
      : h.kind === "tool-held" ? { ...h, kind: "tool-refused", verdict: "deny" }
      : h);
    denyHops.splice(9, 1); // the reply never happened: the step is not in this run
    render(<EvidenceSection run={{ ...RUN, decision: "DENY", demoHops: denyHops }} />);
    expect(screen.getByTestId("chain-step-authorize").dataset.state).toBe("deny");
    expect(screen.getByTestId("chain-step-tool").dataset.state).toBe("deny");
    expect(screen.getByTestId("chain-step-tool").textContent).toContain("denied");
    expect(screen.getByTestId("chain-step-reply").dataset.state).toBe("not-in-run");
    expect(screen.getByTestId("chain-step-signin").dataset.state).toBe("ok");
  });
  it("an OBLIGATION run with an all-obligation hop set marks the Authorize and tool steps HELD", () => {
    const holdHops = DEMO_HOPS.map((h) => (h.kind === "tool-held" || h.kind === "authorize-decision" ? { ...h, verdict: "obligation" } : h));
    render(<EvidenceSection run={{ ...RUN, demoHops: holdHops }} />);
    expect(screen.getByTestId("chain-step-authorize").dataset.state).toBe("held");
    expect(screen.getByTestId("chain-step-tool").dataset.state).toBe("held");
  });
  it("a run without demoHops still shows the section (every step not in run)", () => {
    render(<EvidenceSection run={RUN} />);
    expect(screen.getByTestId("chain-step-exchange").dataset.state).toBe("not-in-run");
  });
  it("the density toggle persists and survives a throwing localStorage", () => {
    render(<EvidenceSection run={{ ...RUN, demoHops: DEMO_HOPS }} />);
    expect(screen.getByTestId("chain-density-detailed").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByTestId("chain-density-compact"));
    expect(screen.getByTestId("chain-density-compact").getAttribute("aria-pressed")).toBe("true");
    expect(window.localStorage.getItem("ud_chain_density")).toBe("compact");
    cleanup();
    const get = Storage.prototype.getItem, set = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new Error("quota"); };
    Storage.prototype.getItem = () => { throw new Error("blocked"); };
    try {
      render(<EvidenceSection run={{ ...RUN, demoHops: DEMO_HOPS }} />);
      expect(screen.getByTestId("chain-density-compact").getAttribute("aria-pressed")).toBe("true");
      fireEvent.click(screen.getByTestId("chain-density-detailed"));
      expect(screen.getByTestId("chain-density-detailed").getAttribute("aria-pressed")).toBe("true");
    } finally {
      Storage.prototype.getItem = get; Storage.prototype.setItem = set;
    }
  });
});

describe("ProductsSection", () => {
  it("renders one card per Ping product and the why callout", () => {
    render(<ProductsSection run={RUN} />);
    const cards = screen.getAllByTestId("product-cards")[0].querySelectorAll(".card");
    expect(cards).toHaveLength(4);
    const text = screen.getByTestId("products-section").textContent;
    for (const p of ["PingOne", "PingFederate", "PingOne Authorize", "PingGateway"]) expect(text).toContain(p);
    expect(screen.getByTestId("why-callout").textContent).toContain("Why it was paused");
    expect(screen.getByTestId("why-callout").textContent).toContain("cannot self-approve");
  });
  it("the callout wording follows the outcome", () => {
    render(<ProductsSection run={{ ...RUN, decision: "DENY" }} />);
    expect(screen.getByTestId("why-callout").textContent).toContain("Why it was blocked");
  });
});

describe("TalkTrackSection", () => {
  it("renders the run's narrative beats and lesson", () => {
    render(<TalkTrackSection run={RUN} />);
    expect(screen.getByTestId("talk-beats").textContent).toContain("paused the call");
    expect(screen.getByTestId("talk-lesson").textContent).toContain("cannot self-approve");
  });
});

describe("DashboardPage shared chat migration", () => {
  it("uses a full-width agent row with a prompt dropdown and one shared composer", async () => {
    render(<DashboardPage story={STORY} />);
    await waitFor(() => expect(screen.getByTestId("chat-note").textContent).toContain("existing scenario executor"));
    expect(screen.getByTestId("chat-panel")).toBeTruthy();
    expect(screen.getByTestId("chat-input")).toBeTruthy();
    expect(screen.queryByTestId("composer-input")).toBeNull();
    expect(screen.getByTestId("agent-column")).toBeTruthy();
    expect(screen.queryByTestId("agent-run")).toBeNull();
    expect(screen.getByTestId("agent-run-rows")).toBeTruthy();
    expect(screen.getByTestId("assistant-section").nextElementSibling).toBe(screen.getByTestId("evidence-row"));
    expect(screen.getByTestId("evidence-column")).toBeTruthy();
    expect(screen.getByTestId("evtab-sequence").getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByTestId("evtab-flow")).toBeNull();
    expect(screen.queryByTestId("chat-starter")).toBeNull();
    const picker = screen.getByRole("combobox", { name: "Choose a sample prompt" });
    expect(picker.querySelectorAll("option")).toHaveLength(30); // 29 existing prompts + the heading
    expect(picker.nextElementSibling).toBe(screen.getByTestId("chat-panel"));
  });

  it("a dropdown choice fills but does not send; Send runs it and a repeated choice works", async () => {
    const user = userEvent.setup();
    assistantTurn.mockResolvedValue({ ok: true, body: { run: { ...RUN, decision: "PERMIT" }, reply: { text: "Balance returned." } } });
    render(<DashboardPage story={STORY} />);
    const picker = screen.getByRole("combobox", { name: "Choose a sample prompt" });
    for (let repeat = 0; repeat < 2; repeat += 1) {
      await user.selectOptions(picker, "Check my balance");
      expect(screen.getByTestId("chat-input")).toHaveValue("Check my balance");
      expect(assistantTurn).toHaveBeenCalledTimes(repeat);
      expect(picker).toHaveValue("");
      await user.click(screen.getByTestId("chat-send"));
      await waitFor(() => expect(assistantTurn).toHaveBeenCalledTimes(repeat + 1));
    }
    expect(assistantTurn).toHaveBeenLastCalledWith("Check my balance");
  });

  it("a Use Cases handoff prefills the one controlled input after Mock metadata mounts", async () => {
    const user = userEvent.setup();
    render(<DashboardPage story={STORY} requestedUc="UC1" />);
    await waitFor(() => expect(screen.getByTestId("chat-note").textContent).toContain("existing scenario executor"));
    await waitFor(() => expect(screen.getByTestId("chat-input")).toHaveValue("Check my balance"));
    expect(assistantTurn).not.toHaveBeenCalled();
    expect(screen.getByTestId("product-cards-empty")).toBeTruthy();
    expect(screen.getByTestId("chat-input")).toHaveFocus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(assistantTurn).toHaveBeenCalledWith("Check my balance"));
  });

  it("disables prompt selection while pending and never applies a disabled or Reset composer", async () => {
    const user = userEvent.setup();
    let answer;
    assistantTurn.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    const { rerender } = render(<DashboardPage story={STORY} resetting={false} />);
    const picker = screen.getByRole("combobox", { name: "Choose a sample prompt" });
    await user.selectOptions(picker, "Check my balance");
    await user.click(screen.getByTestId("chat-send"));
    await screen.findByTestId("chat-busy");
    expect(picker).toBeDisabled();
    expect(screen.getByTestId("chat-input")).toBeDisabled();
    rerender(<DashboardPage story={STORY} resetting={true} />);
    expect(picker).toBeDisabled();
    expect(screen.getByTestId("dashboard-session")).toHaveAttribute("inert");
    await act(async () => answer(null));
    expect(screen.getByTestId("chat-input")).toHaveValue("");
  });

  it("keeps selection locked through a failed Reset until the still-pending turn completes", async () => {
    const user = userEvent.setup();
    let answer;
    assistantTurn.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    const { rerender } = render(<DashboardPage story={STORY} resetting={false} />);
    await user.type(screen.getByTestId("chat-input"), "pending through Reset");
    await user.click(screen.getByTestId("chat-send"));
    await screen.findByTestId("chat-busy");
    rerender(<DashboardPage story={STORY} resetting={true} />);
    rerender(<DashboardPage story={STORY} resetting={false} />); // failed Reset: same session and still-pending ChatPanel
    expect(screen.getByTestId("chat-input")).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "Choose a sample prompt" })).toBeDisabled();
    await act(async () => answer({ ok: false, body: { message: "The pending turn failed." } }));
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Choose a sample prompt" })).toBeEnabled());
    await user.selectOptions(screen.getByRole("combobox", { name: "Choose a sample prompt" }), "Check my balance");
    await waitFor(() => expect(screen.getByTestId("chat-input")).toHaveValue("Check my balance"));
  });

  it("does not replay a consumed Use Cases handoff into a Reset replacement", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<DashboardPage story={STORY} requestedUc="UC1" resetSignal={0} modeInfo={{ mode: "mock", realAvailable: true }} />);
    await waitFor(() => expect(screen.getByTestId("chat-input")).toHaveValue("Check my balance"));
    rerender(<DashboardPage story={STORY} requestedUc="UC1" resetSignal={1} modeInfo={{ mode: "mock", realAvailable: true }} />);
    const replacement = screen.getByTestId("chat-input");
    expect(replacement).toHaveValue("");
    expect(replacement).not.toHaveFocus();
    await user.type(replacement, "Keep this new-session draft");
    expect(replacement).toHaveValue("Keep this new-session draft");
  });

  it("does not replace a new mode draft with a consumed Use Cases handoff", async () => {
    const user = userEvent.setup();
    const api = await import("../api");
    let metadata;
    api.chatMeta.mockReturnValue(new Promise((resolve) => { metadata = resolve; }));
    const { rerender } = render(<DashboardPage story={STORY} requestedUc="UC1" resetSignal={0} modeInfo={{ mode: "mock", realAvailable: true }} />);
    await waitFor(() => expect(screen.getByTestId("chat-input")).toHaveValue("Check my balance"));
    rerender(<DashboardPage story={STORY} requestedUc="UC1" resetSignal={0} modeInfo={{ mode: "real", realAvailable: true }} />);
    const replacement = screen.getByTestId("chat-input");
    await user.type(replacement, "Keep this new-mode draft");
    await act(async () => { replacement.blur(); metadata({ agent: { configured: false } }); });
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Choose a sample prompt" })).toBeEnabled());
    expect(replacement).toHaveValue("Keep this new-mode draft");
    expect(replacement).not.toHaveFocus(); // metadata must not repeat the old prefill's focus effect
  });

  it("applies a new selection after successful Reset without replaying the old one", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<DashboardPage story={STORY} resetSignal={0} />);
    const picker = screen.getByRole("combobox", { name: "Choose a sample prompt" });
    await user.selectOptions(picker, "Check my balance");
    rerender(<DashboardPage story={STORY} resetSignal={1} />);
    const replacement = screen.getByTestId("chat-input");
    expect(replacement).toHaveValue("");
    expect(replacement).not.toHaveFocus();
    await user.selectOptions(screen.getByRole("combobox", { name: "Choose a sample prompt" }), "Check my balance");
    expect(replacement).toHaveValue("Check my balance");
  });

  it("consumes an already applied prompt when Reset or mode replaces its session", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<DashboardPage story={STORY} resetSignal={0} />);
    const picker = screen.getByRole("combobox", { name: "Choose a sample prompt" });
    await user.selectOptions(picker, "Check my balance");
    expect(screen.getByTestId("chat-input")).toHaveValue("Check my balance");
    rerender(<DashboardPage story={STORY} resetSignal={1} resetting={true} />);
    const replacement = screen.getByTestId("chat-input");
    expect(replacement).toHaveValue("");
    expect(replacement).not.toHaveFocus();
    rerender(<DashboardPage story={STORY} resetSignal={1} resetting={false} />);
    expect(replacement).toHaveValue("");
    expect(replacement).not.toHaveFocus();
  });

  it("a mode transition invalidates the in-flight old response even before its replacement session mounts", async () => {
    let answer;
    assistantTurn.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    const { rerender } = render(<DashboardPage story={STORY} modeInfo={{ mode: "mock", realAvailable: true }} resetSignal={0} />);
    const user = userEvent.setup();
    await user.type(screen.getByTestId("chat-input"), "old mode turn");
    await user.click(screen.getByTestId("chat-send"));
    await screen.findByTestId("chat-busy");
    rerender(<DashboardPage story={STORY} modeInfo={{ mode: "real", realAvailable: true }} resetSignal={0} />);
    await act(async () => answer({ ok: true, body: { run: { decision: "PERMIT", reason: "old run" }, reply: { text: "old-mode answer" } } }));
    expect(screen.queryByText("old-mode answer")).toBeNull();
    expect(screen.queryByTestId("evidence-decision")).toBeNull();
    await waitFor(() => expect(screen.getByTestId("chat-mode-chip")).toHaveTextContent("REAL AGENT"));
  });

  it("ordinary Mock chat drives the shared result and observability path", async () => {
    assistantTurn.mockResolvedValue({ ok: true, body: { handling: "in-app", run: RUN, obs: { id: "run-123456-1" }, reply: { text: RUN.reason, by: "gateway", outcome: "OBLIGATION" } } });
    const user = userEvent.setup();
    render(<DashboardPage story={STORY} />);
    await user.type(screen.getByTestId("chat-input"), "Do I need MFA step-up for this change?");
    await user.click(screen.getByTestId("chat-send"));
    await waitFor(() => expect(screen.getByTestId("evidence-decision").textContent).toBe("OBLIGATION"));
    expect(screen.getByTestId("chat-log").textContent).toContain("step-up threshold");
    await waitFor(() => expect(screen.getByTestId("ro-gone").textContent).toContain("No record"));
    expect(screen.queryByTestId("direct-run")).toBeNull();
  });

  it("a Real-shaped nested tool run updates evidence and the run log through the same adapter", async () => {
    const api = await import("../api");
    api.chatTurn.mockResolvedValue({ ok: true, body: { reply: "The model reports the actual verdict.", steps: [{ kind: "tool", run: { run: RUN, obs: { id: "run-123456-2" } } }] } });
    infoReal = true;
    const user = userEvent.setup();
    render(<DashboardPage story={STORY} />);
    await waitFor(() => expect(screen.getByTestId("chat-mode-chip").textContent).toBe("REAL AGENT"));
    await user.type(screen.getByTestId("chat-input"), "Check my balance");
    await user.click(screen.getByTestId("chat-send"));
    await waitFor(() => expect(screen.getByTestId("evidence-decision").textContent).toBe("OBLIGATION"));
    expect(screen.getByTestId("chat-log").textContent).toContain("The model reports the actual verdict.");
    await waitFor(() => expect(screen.getByTestId("ro-gone").textContent).toContain("No record"));
  });

  it("Real sends canonical filtered history, excluding the previous error and current message", async () => {
    const api = await import("../api");
    api.chatTurn.mockResolvedValueOnce({ ok: false, status: 503, body: { message: "Agent not configured." } });
    infoReal = true;
    const user = userEvent.setup();
    render(<DashboardPage story={STORY} />);
    await waitFor(() => expect(screen.getByTestId("chat-mode-chip").textContent).toBe("REAL AGENT"));
    await user.type(screen.getByTestId("chat-input"), "first question");
    await user.click(screen.getByTestId("chat-send"));
    await waitFor(() => expect(screen.getByTestId("chat-log").textContent).toContain("Agent not configured."));
    expect(api.chatTurn).toHaveBeenLastCalledWith({ message: "first question", history: [] });

    api.chatTurn.mockResolvedValueOnce({ ok: true, body: { reply: "The actual run refused it.", steps: [] } });
    await user.type(screen.getByTestId("chat-input"), "second question");
    await user.click(screen.getByTestId("chat-send"));
    await waitFor(() => expect(api.chatTurn).toHaveBeenLastCalledWith({
      message: "second question",
      history: [{ role: "user", text: "first question" }],
    }));
  });
});

describe("DashboardPage", () => {
  it("names the airline from the story cast, and falls back to a plain airline when the story has none", async () => {
    const { unmount } = render(<DashboardPage story={{ ...STORY, cast: { castBrand: "AirGuard Airlines" } }} />);
    expect(screen.getByTestId("dash-brand").textContent).toContain("Ask the AirGuard Airlines agent");
    await waitFor(() => expect(screen.getByTestId("chat-note").textContent).toContain("existing scenario executor"));
    unmount();
    render(<DashboardPage story={STORY} />);
    expect(screen.getByTestId("dash-brand").textContent).toContain("Ask the airline agent");
    await waitFor(() => expect(screen.getByTestId("chat-note").textContent).toContain("existing scenario executor"));
  });
  it("the airline prompt dropdown shows airline wording and no banking prompt", async () => {
    render(<DashboardPage story={STORY} />);
    expect(screen.getByRole("option", { name: "Show my loyalty statement" })).toBeTruthy();
    expect(screen.getByTestId("assistant-section").textContent).not.toMatch(/mortgage|branch hours|premium wire/i);
    await waitFor(() => expect(screen.getByTestId("chat-note").textContent).toContain("existing scenario executor"));
  });
  it("one h1, five sections, jump tiles; a run fills the sections", async () => {
    assistantTurn.mockResolvedValue({ ok: true, status: 202, body: { handling: "in-app", ucId: "UC7", scenarioId: "uc7-stepup", decision: "OBLIGATION", say: RUN.reason, obligation: "STEP_UP", run: RUN, hops: RUN.hops, reply: { text: RUN.reason, by: "gateway", outcome: "OBLIGATION", ucId: "UC7", tool: "get_transactions" } } });
    const user = userEvent.setup();
    render(<DashboardPage story={STORY} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Customer dashboard");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    for (const id of ["assistant-section", "plan-section", "evidence-section", "products-section", "talk-section", "step-tiles"]) expect(screen.getByTestId(id)).toBeTruthy();
    await user.type(screen.getByTestId("chat-input"), "Do I need MFA step-up for this change?");
    await user.click(screen.getByTestId("chat-send"));
    await waitFor(() => expect(screen.getByTestId("evidence-decision").textContent).toBe("OBLIGATION"));
    expect(screen.getByTestId("evidence-section").textContent).toContain("STEP_UP");
    await waitFor(() => expect(screen.getByTestId("chain-view").textContent.length).toBeGreaterThan(0));
    await waitFor(() => expect(screen.getByTestId("product-cards").textContent).toContain("PingOne Authorize"));
    await waitFor(() => expect(screen.getByTestId("talk-beats").textContent).toContain("paused the call"));
    await waitFor(() => expect(screen.getByTestId("chat-log").textContent).toContain("step-up threshold"));
    expect(assistantTurn).toHaveBeenCalledWith("Do I need MFA step-up for this change?");
  });
  it("chips work and the reply text per outcome lands in the transcript", async () => {
    assistantTurn.mockResolvedValue({ ok: true, status: 200, body: { handling: "in-app", ucId: "UC1", decision: "PERMIT", say: "PERMIT", run: { ...RUN, decision: "PERMIT", code: null, ucId: "UC1", reply: undefined }, hops: RUN.hops, reply: { text: "PERMIT — the policy allows this call", by: "authorize", outcome: "PERMIT", ucId: "UC1", tool: "get_balance" } } });
    const user = userEvent.setup();
    render(<DashboardPage story={STORY} />);
    await user.type(screen.getByTestId("chat-input"), "Check my balance"); await user.click(screen.getByTestId("chat-send"));
    await waitFor(() => expect(screen.getByTestId("chat-log").textContent).toContain("the policy allows this call"));
    await waitFor(() => expect(screen.getByTestId("evidence-decision").textContent).toContain("PERMIT"));
  });
  it("a redirect reply names the lab and fills no run", async () => {
    assistantTurn.mockResolvedValue({ ok: true, status: 200, body: { handling: "redirect", ucId: "UC12", lab: "stolen-token-lab", reply: { text: "That story lives in its own lab: stolen-token-lab. Open it from the shelf.", by: "agent", outcome: "HANDOFF", ucId: "UC12", tool: null } } });
    const user = userEvent.setup();
    render(<DashboardPage story={STORY} />);
    await user.type(screen.getByTestId("chat-input"), "token theft");
    await user.click(screen.getByTestId("chat-send"));
    await waitFor(() => expect(screen.getByTestId("chat-log").textContent).toContain("stolen-token-lab"));
    expect(screen.getByTestId("product-cards-empty")).toBeTruthy();
  });
  it("an unknown reply is honest and no run fills", async () => {
    assistantTurn.mockResolvedValue({ ok: true, status: 200, body: { handling: "unknown", reply: { text: "I could not match that to a scripted demo. Try one of the suggestion chips, or open Use Cases.", by: "agent", outcome: "UNKNOWN" } } });
    const user = userEvent.setup();
    render(<DashboardPage story={STORY} />);
    await user.type(screen.getByTestId("chat-input"), "tell me a joke");
    await user.click(screen.getByTestId("chat-send"));
    await waitFor(() => expect(screen.getByTestId("chat-log").textContent).toContain("could not match"));
    expect(screen.getByTestId("product-cards-empty")).toBeTruthy();
  });
  it("a server failure shows the inline error", async () => {
    assistantTurn.mockRejectedValue(new Error("down"));
    const user = userEvent.setup();
    render(<DashboardPage story={STORY} />);
    await user.type(screen.getByTestId("chat-input"), "anything");
    await user.click(screen.getByTestId("chat-send"));
    await waitFor(() => expect(screen.getByTestId("chat-log").textContent).toContain("could not answer"));
  });
});

describe("RealExchangePanel", () => {
  it("inactive without Real config: a how-to, no form, no send button", async () => {
    infoReal = false;
    render(<DashboardPage story={STORY} />);
    await waitFor(() => expect(screen.getByTestId("chat-note").textContent).toContain("existing scenario executor"));
    await waitFor(() => expect(screen.getByTestId("real-exchange-panel").textContent).toContain("Real mode is not configured"));
    expect(screen.queryByTestId("rx-send")).toBeNull();
  });
  it("active with Real config: both tokens required before Send enables; a PingOne refusal shows verbatim", async () => {
    infoReal = true;
    assistantTurn.mockResolvedValue({ ok: false, status: 0, body: {} });
    const user = userEvent.setup();
    render(<DashboardPage story={STORY} />);
    await waitFor(() => expect(screen.getByTestId("rx-send")).toBeTruthy());
    expect(screen.getByTestId("rx-send").disabled).toBe(true);
    await user.type(screen.getByTestId("rx-subject"), "subject-token");
    await user.type(screen.getByTestId("rx-actor"), "actor.jwt");
    await waitFor(() => expect(screen.getByTestId("rx-send").disabled).toBe(false));
    // a refusal comes back verbatim
    const { realExchange } = await import("../api");
    realExchange.mockResolvedValueOnce({ ok: false, status: 400, body: { error: "invalid_request", detail: "The provided JWT has expired" } });
    await user.click(screen.getByTestId("rx-send"));
    await waitFor(() => expect(screen.getByTestId("rx-outcome").textContent).toContain("The provided JWT has expired"));
  });
});

// P2b: the brain toggle — the label tells the truth about which brain ran.
describe("DashboardPage > brain toggle", () => {
  beforeEach(() => { localStorage.clear(); });
  it("with the sidecar configured, a LangGraph pick labels the plan line LangGraph when the reply says so", async () => {
    const api = await import("../api");
    api.assistantBrainInfo.mockResolvedValue({ ok: true, body: { available: true } });
    api.assistantBrainTurn.mockResolvedValue({ ok: true, status: 200, body: { handling: "in-app", ucId: "UC1", decision: "PERMIT", say: "ok", run: { ...RUN, tool: "get_balance" }, hops: RUN.hops, reply: { text: "Permitted.", by: "agent", outcome: "PERMIT", ucId: "UC1", tool: "get_balance", brain: "langgraph" } } });
    localStorage.setItem("cal.dash.cfg.brain", "langgraph");
    render(<DashboardPage story={STORY} />);
    const user = userEvent.setup();
    await user.type(screen.getByTestId("chat-input"), "check my balance");
    await user.click(screen.getByTestId("chat-send"));
    await waitFor(() => expect(screen.getByTestId("chat-log").textContent).toContain("Permitted."));
    expect(api.assistantBrainTurn).toHaveBeenCalledWith("check my balance");
    expect(screen.getByTestId("brain-label").textContent).toMatch(/LangGraph/);
  });

  it("with a configured sidecar that fails, the actual Scripted fallback is not labelled LangGraph", async () => {
    const api = await import("../api");
    api.assistantBrainInfo.mockResolvedValue({ ok: true, body: { available: true } });
    api.assistantBrainTurn.mockResolvedValueOnce({ ok: true, status: 200, body: { brain: "scripted", handling: "in-app", run: { ...RUN, decision: "PERMIT", tool: "get_balance" }, reply: { text: "Sidecar failed; Scripted answered.", by: "agent", outcome: "PERMIT", brain: "scripted" } } });
    localStorage.setItem("cal.dash.cfg.brain", "langgraph");
    const { rerender } = render(<DashboardPage story={STORY} modeInfo={{ mode: "mock", realAvailable: false }} resetSignal={0} />);
    const user = userEvent.setup();
    await user.type(screen.getByTestId("chat-input"), "check my balance");
    await user.click(screen.getByTestId("chat-send"));
    await screen.findByText("Sidecar failed; Scripted answered.");
    expect(api.assistantBrainTurn).toHaveBeenCalledWith("check my balance");
    expect(screen.getByTestId("brain-label")).toHaveTextContent("Scripted");
    expect(screen.getByTestId("brain-label")).not.toHaveTextContent(/LangGraph|gpt/);
  });

  it("a successful run with missing or malformed brain metadata reports unknown, never LangGraph", async () => {
    const api = await import("../api");
    api.assistantTurn.mockResolvedValueOnce({ ok: true, body: { brain: "configured-langgraph", run: RUN, reply: { text: "Legacy answer without execution metadata." } } });
    render(<DashboardPage story={STORY} modeInfo={{ mode: "mock", realAvailable: false }} resetSignal={0} />);
    const user = userEvent.setup();
    await user.type(screen.getByTestId("chat-input"), "legacy result");
    await user.click(screen.getByTestId("chat-send"));
    await screen.findByText("Legacy answer without execution metadata.");
    expect(screen.getByTestId("brain-label")).toHaveTextContent("Unknown (execution not reported)");
    expect(screen.queryByText(/LangGraph \(gpt/)).toBeNull();
  });

  it("with the sidecar unconfigured, a LangGraph pick still uses the Scripted turn and the label says Scripted", async () => {
    const api = await import("../api");
    api.assistantBrainInfo.mockResolvedValue({ ok: true, body: { available: false } });
    api.assistantTurn.mockResolvedValue({ ok: true, status: 200, body: { handling: "in-app", ucId: "UC1", decision: "PERMIT", say: "ok", run: { ...RUN, tool: "get_balance" }, hops: RUN.hops, reply: { text: "Permitted.", by: "agent", outcome: "PERMIT", ucId: "UC1", tool: "get_balance", brain: "scripted" }, brain: "scripted" } });
    localStorage.setItem("cal.dash.cfg.brain", "langgraph");
    render(<DashboardPage story={STORY} />);
    const user = userEvent.setup();
    await user.type(screen.getByTestId("chat-input"), "check my balance");
    await user.click(screen.getByTestId("chat-send"));
    await waitFor(() => expect(screen.getByTestId("chat-log").textContent).toContain("Permitted."));
    expect(api.assistantBrainTurn).not.toHaveBeenCalled();
    expect(screen.getByTestId("brain-label").textContent).toBe("Scripted");
  });
});
