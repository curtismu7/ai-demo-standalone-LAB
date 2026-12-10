// P1 UI foundation: the shell bar, the Real-or-mock modal, and hash routing.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const calls = [];
const modeResponses = [];
vi.mock("../api", () => ({
  assistantBrainInfo: vi.fn(async () => ({ ok: true, body: { available: false } })),
  assistantTurn: vi.fn(),
  assistantBrainTurn: vi.fn(),
  chatMeta: vi.fn(async () => ({ agent: { configured: true, model: "stubbed-no-model" } })),
  chatTurn: vi.fn(),
  getJson: vi.fn(async (url) => { calls.push(url); return { banner: "SIMULATED", intro: "i", scenarios: [{ id: "uc1", title: "UC1", user: "demoUser", actor: "demo-agent", tool: "get_balance", expected: "PERMIT", lesson: "l" }], talkTrack: [{ id: "say-first", title: "Say first", say: "s" }] }; }),
  getRuns: vi.fn(async () => { calls.push("/api/runs"); return { workspace: "w-test", runs: [] }; }),
  resetWorkspace: vi.fn(async () => true),
  setMode: vi.fn(async (source) => modeResponses.shift() || { ok: false, status: 409, body: { error: "real_not_configured", detail: "Real mode needs a live policy engine configuration." } }),
  getInfo: vi.fn(async () => ({ mode: "mock", realAvailable: false })),
}));
vi.mock("../components/PolicyGate", () => ({ default: () => <section data-testid="gate">gate</section> }));
vi.mock("../components/DiagramTab", () => ({ default: () => <section data-testid="diagram">diagram</section> }));
vi.mock("../components/TalkTrack", () => ({ default: ({ talk }) => <section data-testid="talk">{talk.map((t) => t.title).join(",")}</section> }));
vi.mock("../return-link/ReturnLink.jsx", () => ({ default: () => null }));
vi.mock("../pages/UseCasesPage", () => ({ default: ({ onRunHere }) => <section data-testid="use-cases-page"><h1>Use cases</h1><button type="button" onClick={() => onRunHere("UC1")}>Run UC1 here</button></section> }));
import App from "../App";
import { getInfo, assistantTurn, chatTurn, resetWorkspace, setMode } from "../api";

afterEach(() => { cleanup(); calls.length = 0; modeResponses.length = 0; vi.clearAllMocks(); window.location.hash = ""; sessionStorage.clear(); });

describe("ShellBar", () => {
  it("renders the nav pills with hash-route hrefs", async () => {
    window.location.hash = "";
    render(<App />);
    await screen.findByTestId("chat-panel");
    for (const [id, href] of [["dashboard", "#/dashboard"], ["use-cases", "#/use-cases"], ["observability", "#/observability"], ["guide", "#/guide"], ["welcome", "#/welcome"]]) {
      const link = screen.getByTestId(`nav-${id}`);
      expect(link.getAttribute("href")).toBe(href);
    }
  });

  it("shows the brand with the native Mock selection", async () => {
    render(<App />);
    expect(screen.getByTestId("mode-mock")).toHaveTextContent("Mock");
    expect(screen.getByText("AI Demo")).toHaveClass("shell-brand__name");
    expect(screen.getByTestId("shell-bar")).toHaveClass("shell-bar--std", "shell-bar--nav");
    await screen.findByTestId("chat-panel");
  });

  it("Real is reserved while unconfigured: the shared button is disabled with an explanatory tooltip", async () => {
    render(<App />);
    await waitFor(() => expect(screen.getByTestId("mode-seg")).toBeInTheDocument());
    expect(screen.getByTestId("mode-mock")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("mode-real")).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByTestId("mode-real")).toHaveAttribute("title", "Real mode is not configured for this lab");
  });

  it("Mock is the default selection from the server's answer", async () => {
    render(<App />);
    expect(screen.getByTestId("mode-mock")).toHaveTextContent("Mock");
    expect(screen.getByText("AI Demo")).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId("mode-mock")).toHaveAttribute("aria-pressed", "true"));
    await screen.findByTestId("chat-panel");
  });

  it("the shared View menu sets the document theme", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByTestId("view-menu"));
    await user.click(screen.getByTestId("view-theme-dark"));
    expect(document.documentElement.dataset.theme).toBe("dark");
    await user.click(screen.getByTestId("view-theme-light"));
    expect(document.documentElement.dataset.theme).toBe("light");
  });
});

describe("Real-or-mock modal", () => {
  it("opens on a MOCK modal that carries the simulated wording, with no old banner, and Got it closes it for the session", async () => {
    const { unmount } = render(<App />);
    const modal = await screen.findByTestId("mode-modal");
    expect(modal.dataset.mode).toBe("mock");
    expect(modal.textContent).toContain("MOCK");
    expect(modal.textContent).toContain("simulated");
    expect(modal.textContent).toContain("bookings, tokens and decisions");
    expect(modal.textContent).toContain("Nothing calls a real airline, identity provider, gateway or tenant, except the optional Sign in once the owner has configured a real login.");
    expect(modal.textContent).toContain("Every value is a labelled demo value.");
    expect(screen.queryByTestId("sim-banner")).toBeNull();
    expect(document.querySelector(".banner")).toBeNull();
    fireEvent.click(screen.getByTestId("mode-modal-ok"));
    expect(screen.queryByTestId("mode-modal")).toBeNull();
    unmount();
    render(<App />);
    await waitFor(() => expect(getInfo).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByTestId("mode-modal")).toBeNull();
  });

  it("no modal when /api/info fails: the mode is not known, so neither word is shown", async () => {
    getInfo.mockImplementationOnce(async () => { throw new Error("down"); });
    render(<App />);
    await waitFor(() => expect(getInfo).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByTestId("mode-modal")).toBeNull();
  });
});

describe("Real-or-mock modal in Real", () => {
  it("shows no modal until /api/info answers (no MOCK flash), then REAL (the Real exchange is live, the rest stays simulated)", async () => {
    let release;
    getInfo.mockImplementationOnce(() => new Promise((r) => { release = () => r({ mode: "real", realAvailable: true }); }));
    render(<App />);
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(screen.queryByTestId("mode-modal")).toBeNull();
    await act(async () => { release(); });
    await waitFor(() => expect(screen.getByTestId("mode-modal").dataset.mode).toBe("real"));
    const modal = screen.getByTestId("mode-modal");
    expect(modal.textContent).toContain("REAL");
    expect(modal.textContent).toContain("Real PingOne exchange");
    expect(modal.textContent).toContain("optional Sign in");
    expect(modal.textContent).toMatch(/policy engine, the directory, the OTP, the bookings, the run logs and the assistant stay simulated/);
  });

  it("switching Mock to Real in the same session shows the REAL modal", async () => {
    const user = userEvent.setup();
    getInfo.mockImplementationOnce(async () => ({ mode: "mock", realAvailable: true }));
    modeResponses.push({ ok: true, status: 200, body: { source: "real" } });
    render(<App />);
    fireEvent.click(await screen.findByTestId("mode-modal-ok"));
    await waitFor(() => expect(screen.getByTestId("mode-real")).toHaveAttribute("aria-disabled", "false"));
    await user.click(screen.getByTestId("mode-real"));
    await waitFor(() => expect(screen.getByTestId("mode-modal").dataset.mode).toBe("real"));
  });

  it("a refused switch (the server answers 409) leaves the page on MOCK and shows no new modal", async () => {
    const user = userEvent.setup();
    getInfo.mockImplementationOnce(async () => ({ mode: "mock", realAvailable: true }));
    render(<App />);
    fireEvent.click(await screen.findByTestId("mode-modal-ok"));
    await waitFor(() => expect(screen.getByTestId("mode-real")).toHaveAttribute("aria-disabled", "false"));
    await user.click(screen.getByTestId("mode-real"));
    await waitFor(() => expect(screen.getByTestId("mode-mock")).toHaveAttribute("aria-pressed", "true"));
    expect(screen.queryByTestId("mode-modal")).toBeNull();
  });
});

describe("review integration: mode and Reset own the dashboard session", () => {
  it("switches both directions without a route/remount, uses the exact new send API, and ignores the old-mode answer", async () => {
    const user = userEvent.setup();
    let answerReal;
    const realPending = new Promise((resolve) => { answerReal = resolve; });
    assistantTurn.mockResolvedValue({ ok: true, body: { run: null, reply: { text: "Mock replied" } } });
    chatTurn.mockReturnValue(realPending);
    getInfo.mockImplementationOnce(async () => ({ mode: "mock", source: "mock", realAvailable: true }));
    modeResponses.push({ ok: true, status: 200, body: { source: "real", realAvailable: true } }, { ok: true, status: 200, body: { source: "mock", realAvailable: true } });
    render(<App />);
    await user.click(await screen.findByTestId("mode-modal-ok"));
    await waitFor(() => expect(screen.getByTestId("mode-real")).toHaveAttribute("aria-disabled", "false"));
    await user.type(screen.getByTestId("chat-input"), "mock turn");
    await user.click(screen.getByTestId("chat-send"));
    await screen.findByText("Mock replied");
    expect(assistantTurn).toHaveBeenCalledWith("mock turn");
    await user.click(screen.getByTestId("mode-real"));
    await waitFor(() => expect(screen.getByTestId("chat-mode-chip")).toHaveTextContent("REAL AGENT"));
    expect(screen.queryByText("Mock replied")).toBeNull();
    await user.click(screen.getByTestId("mode-modal-ok"));
    await waitFor(() => expect(screen.getByTestId("chat-note")).toHaveTextContent("REAL chat is optional"));
    await user.type(screen.getByTestId("chat-input"), "real pending");
    await user.click(screen.getByTestId("chat-send"));
    expect(chatTurn).toHaveBeenCalledWith({ message: "real pending", history: [] });
    await user.click(screen.getByTestId("mode-mock"));
    await waitFor(() => expect(screen.getByTestId("chat-mode-chip")).toHaveTextContent("SIMULATED"));
    expect(assistantTurn).toHaveBeenCalledTimes(1);
    await act(async () => answerReal({ ok: true, body: { reply: "stale Real answer", steps: [] } }));
    expect(screen.queryByText("stale Real answer")).toBeNull();
    await user.type(screen.getByTestId("chat-input"), "new mock turn");
    await user.click(screen.getByTestId("chat-send"));
    await screen.findByText("Mock replied");
    expect(assistantTurn).toHaveBeenLastCalledWith("new mock turn");
    expect(chatTurn).toHaveBeenCalledTimes(1);
  });

  it("header Reset clears every dashboard section, blocks sends while pending, and rejects a late old turn", async () => {
    const user = userEvent.setup();
    let answerTurn; let answerReset; let resetCalls = 0;
    assistantTurn.mockImplementation(() => new Promise((resolve) => { answerTurn = resolve; }));
    resetWorkspace.mockImplementation(() => { resetCalls += 1; return new Promise((resolve) => { answerReset = resolve; }); });
    render(<App />);
    await user.click(await screen.findByTestId("mode-modal-ok"));
    await user.type(screen.getByTestId("chat-input"), "turn before reset");
    await user.click(screen.getByTestId("chat-send"));
    await screen.findByTestId("chat-busy");
    await user.click(screen.getByRole("button", { name: "Reset the lab" }));
    await user.click(screen.getByRole("button", { name: "Reset the lab" }));
    expect(screen.getByTestId("chat-input")).toBeDisabled();
    await act(async () => answerTurn({ ok: true, body: { run: { decision: "PERMIT", reason: "stale run" }, reply: { text: "stale after reset" } } }));
    expect(screen.queryByText("stale after reset")).toBeNull();
    await act(async () => answerReset(true));
    await waitFor(() => expect(screen.getByTestId("chat-input")).toBeEnabled());
    expect(resetCalls).toBe(1);
    expect(screen.getByTestId("chat-log")).not.toHaveTextContent("turn before reset");
    expect(screen.getByTestId("evidence-section")).toHaveTextContent("Decision and reason show here after a run.");
    expect(screen.queryByTestId("evidence-decision")).toBeNull();
    expect(screen.getByTestId("ro-empty")).toBeInTheDocument();
    expect(screen.getByText("Reset: your workspace's directory flips and runs are back to defaults.", { exact: false })).toBeInTheDocument();
  });

  it("a failed header Reset keeps the completed dashboard and honestly says it was not cleared", async () => {
    const user = userEvent.setup();
    resetWorkspace.mockResolvedValueOnce(false);
    assistantTurn.mockResolvedValueOnce({ ok: true, body: { run: { decision: "PERMIT", reason: "retained run" }, obs: null, reply: { text: "keep this reply" } } });
    render(<App />);
    await user.click(await screen.findByTestId("mode-modal-ok"));
    await user.type(screen.getByTestId("chat-input"), "keep this turn");
    await user.click(screen.getByTestId("chat-send"));
    await screen.findByText("keep this reply");
    await user.click(screen.getByRole("button", { name: "Reset the lab" }));
    await waitFor(() => expect(screen.getByTestId("reset-message")).toHaveTextContent(/failed.*not cleared/i));
    expect(screen.getByText("keep this reply")).toBeInTheDocument();
    expect(screen.getByTestId("evidence-decision")).toHaveTextContent("PERMIT");
  });
});

describe("hash routing", () => {
  it("defaults to #/dashboard (the P2 one-page layout)", async () => {
    window.location.hash = "";
    render(<App />);
    await waitFor(() => expect(screen.getByTestId("dashboard-page")).toBeTruthy());
  });

  it("#/use-cases shows the use-cases page", async () => {
    window.location.hash = "#/use-cases";
    render(<App />);
    await waitFor(() => expect(screen.getByTestId("use-cases-page")).toBeTruthy());
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Use cases");
  });

  it("Runs here remounts the shared chat and carries the UC1 draft without sending", async () => {
    window.location.hash = "#/dashboard";
    render(<App />);
    await waitFor(() => expect(screen.getByTestId("chat-input")).toBeInTheDocument());
    await userEvent.click(screen.getByTestId("nav-use-cases"));
    await userEvent.click(screen.getByRole("button", { name: "Run UC1 here" }));
    await waitFor(() => expect(screen.getByTestId("chat-input")).toHaveValue("Check my balance"));
    expect(screen.getByTestId("product-cards-empty")).toBeInTheDocument();
  });

  it("#/guide shows the guide (diagram + talk track) under one h1", async () => {
    window.location.hash = "#/guide";
    render(<App />);
    await waitFor(() => expect(screen.getByTestId("talk")).toBeTruthy());
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Guide");
  });

  it("#/welcome shows the welcome page", async () => {
    window.location.hash = "#/welcome";
    render(<App />);
    await waitFor(() => expect(screen.getByTestId("welcome-page")).toBeTruthy());
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Welcome");
  });

  it("#/observability shows the audit-trail page and reads /api/runs", async () => {
    window.location.hash = "#/observability";
    render(<App />);
    await waitFor(() => expect(screen.getByTestId("observability-page")).toBeTruthy());
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Observability");
    await waitFor(() => expect(calls.some((u) => String(u).startsWith("/api/runs"))).toBe(true));
  });

  it("a scenario hash (#/scenario-uc9) opens the use-cases page with that scenario requested", async () => {
    window.location.hash = "#/scenario-uc9";
    render(<App />);
    await waitFor(() => expect(screen.getByTestId("use-cases-page")).toBeTruthy());
  });

  it("each page has exactly one h1", async () => {
    for (const route of ["#/use-cases", "#/observability", "#/guide", "#/welcome", ""]) {
      window.location.hash = route;
      const { unmount } = render(<App />);
      await waitFor(() => expect(document.querySelector("main").children.length > 0).toBe(true));
      // P2: the dashboard route gained its own one-page h1 ("Customer dashboard"), so every route now has exactly one
      expect(document.querySelectorAll("main h1")).toHaveLength(1);
      unmount();
    }
  });
});
