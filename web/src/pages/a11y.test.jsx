// P7 hardening: the accessibility pass as tests.
// - the Direct dashboard run panel announces through an aria-live region; errors are role=alert
// - every control has an accessible name (chips, tiles, the transcript region, the composer)
// - the outcome chip is always the word + the colour class, never colour alone
// - the Quick Config dialog returns focus to the "Demo controls" opener on close (Esc too)
// - the jump tiles scroll conditionally on prefers-reduced-motion
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StepTiles } from "./DashboardPage";
import DashboardPage from "./DashboardPage";
import ChatPanel from "../chat-agent/ChatPanel.jsx";

vi.mock("../api", () => ({
  assistantBrainInfo: vi.fn(async () => ({ ok: true, body: { available: false } })),
  assistantTurn: vi.fn(async () => ({ ok: true, body: { reply: { by: "agent", text: "done" }, run: null } })),
  getInfo: vi.fn(async () => ({ mode: "mock", realAvailable: false })),
  chatTurn: vi.fn(),
  chatMeta: vi.fn(async () => ({ agent: { configured: false } })),
  realExchange: vi.fn(),
}));

const RUN = { decision: "PERMIT", code: "PERMIT", reason: "allowed", ucId: "UC1", scenarioId: "uc1" };

beforeEach(() => { window.localStorage.clear(); });
afterEach(() => { cleanup(); window.localStorage.clear(); });

describe("shared chat a11y", () => {
  it("the result announces the outcome and reason through the common evidence path", async () => {
    const user = userEvent.setup();
    render(<DashboardPage story={{ scenarios: [] }} />);
    await waitFor(() => expect(screen.getByTestId("chat-note").textContent).toContain("existing scenario executor"));
    const api = await import("../api");
    api.assistantTurn.mockResolvedValue({ ok: true, body: { run: RUN, reply: { text: "allowed" } } });
    await user.type(screen.getByLabelText("Message the agent"), "run");
    await user.click(screen.getByTestId("chat-send"));
    expect(await screen.findByTestId("evidence-decision")).toHaveTextContent("PERMIT");
    expect(screen.getByTestId("evidence-reason")).toHaveTextContent("allowed");
    expect(screen.getByTestId("now-announce").getAttribute("role")).toBe("status");
    const proxy = screen.getByRole("button", { name: "Scroll chat transcript" });
    await user.click(proxy);
    expect(proxy).toHaveFocus();
    await waitFor(() => expect(screen.getByTestId("chat-note").textContent).toContain("existing scenario executor"));
  });
  it("a failure is rendered in the shared chat log", async () => {
    const user = userEvent.setup();
    render(<ChatPanel onSend={async () => ({ text: "the engine refused", error: true })} />);
    await user.type(screen.getByLabelText("Message the agent"), "run");
    await user.click(screen.getByTestId("chat-send"));
    expect((await screen.findByTestId("chat-msg-agent")).className).toContain("chat-agent__error");
    expect(screen.getByTestId("chat-log").textContent).toContain("the engine refused");
  });
  it("every starter has an accessible name", () => {
    render(<ChatPanel starters={Array.from({ length: 29 }, (_, i) => `Run scenario ${i + 1}`)} meta={{ agent: { configured: false } }} />);
    const buttons = screen.getAllByTestId("chat-starter");
    expect(buttons.length).toBeGreaterThanOrEqual(29);
    for (const b of buttons) expect((b.getAttribute("aria-label") || b.textContent).trim().length).toBeGreaterThan(0);
  });
  it("the composer input is labelled", () => {
    render(<ChatPanel meta={{ agent: { configured: false } }} />);
    expect(screen.getByLabelText("Message the agent")).toBeTruthy();
  });
});

describe("StepTiles a11y (P7)", () => {
  it("each tile is a link with a text name and aria-current marks the active one", () => {
    render(<StepTiles active="evidence" idPrefix="t" />);
    const tiles = screen.getAllByRole("link");
    expect(tiles).toHaveLength(5);
    for (const t of tiles) expect(t.textContent.trim().length).toBeGreaterThan(0);
    expect(screen.getByTestId("step-evidence").getAttribute("aria-current")).toBe("step");
  });
  it("clicking a tile scrolls with behavior smooth when reduced motion is NOT preferred", () => {
    const target = document.createElement("div");
    target.id = "t-signin";
    document.body.appendChild(target);
    const calls = [];
    target.scrollIntoView = (opts) => calls.push(opts);
    window.matchMedia = vi.fn((q) => ({ matches: false, media: q }));
    render(<StepTiles active={null} idPrefix="t" />);
    fireEvent.click(screen.getByTestId("step-signin"));
    expect(calls).toEqual([{ behavior: "smooth", block: "start" }]);
    target.remove();
  });
  it("honours prefers-reduced-motion: reduce scrolls with behavior auto", () => {
    const target = document.createElement("div");
    target.id = "t-plan";
    document.body.appendChild(target);
    const calls = [];
    target.scrollIntoView = (opts) => calls.push(opts);
    window.matchMedia = vi.fn((q) => ({ matches: q.includes("prefers-reduced-motion"), media: q }));
    render(<StepTiles active={null} idPrefix="t" />);
    fireEvent.click(screen.getByTestId("step-plan"));
    expect(calls).toEqual([{ behavior: "auto", block: "start" }]);
    target.remove();
    delete window.matchMedia;
  });
});

describe("Quick Config focus return (P7)", () => {
  it("closing the dialog returns focus to the Demo controls opener (Esc and Close)", async () => {
    const user = userEvent.setup();
    render(<DashboardPage story={{ scenarios: [], talkTrack: [] }} />);
    await waitFor(() => expect(screen.getByTestId("chat-note").textContent).toContain("existing scenario executor"));
    const opener = screen.getByTestId("qc-open");
    await user.click(opener);
    const dialog = await screen.findByRole("dialog", { name: "Demo controls" });
    expect(dialog).toBeTruthy();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(document.activeElement?.getAttribute("data-testid")).toBe("qc-open"));
  });
  it("reopening after a close keeps the opener wired (open, close by footer button, focus back)", async () => {
    const user = userEvent.setup();
    render(<DashboardPage story={{ scenarios: [], talkTrack: [] }} />);
    await waitFor(() => expect(screen.getByTestId("chat-note").textContent).toContain("existing scenario executor"));
    const opener = screen.getByTestId("qc-open");
    await user.click(opener);
    await screen.findByRole("dialog", { name: "Demo controls" });
    const close = screen.getAllByRole("button", { name: "Close" }).pop();
    await user.click(close);
    await waitFor(() => expect(document.activeElement?.getAttribute("data-testid")).toBe("qc-open"));
    await user.click(opener);
    expect(await screen.findByRole("dialog", { name: "Demo controls" })).toBeTruthy();
  });
});
