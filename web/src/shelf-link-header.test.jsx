// The header's Shelf link back to the Demo Shelf (owner, 2026-12-03): the vendored <ShelfLink/> sits in the TopMenu and asks this lab's
// GET /api/shelf (server/src/shelfLink.js, from SHELF_URL). The vendored copy matches ShelfLink.sha256: change it in AI-DEMO-Standalone
// shared/shelf-link, re-vendor, re-pin; never edit it here.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

vi.mock("./api", () => ({
  assistantBrainInfo: vi.fn(async () => ({ ok: true, body: { available: false } })),
  getJson: vi.fn(async () => ({ banner: "SIMULATED", intro: "i", scenarios: [], talkTrack: [] })),
  getRuns: vi.fn(async () => ({ workspace: "w-test", runs: [] })),
  resetWorkspace: vi.fn(async () => true),
  setMode: vi.fn(async () => ({ ok: false, status: 409, body: {} })),
  getInfo: vi.fn(async () => ({ mode: "mock", realAvailable: false })),
}));
vi.mock("./components/PolicyGate", () => ({ default: () => <section data-testid="gate">gate</section> }));
vi.mock("./components/DiagramTab", () => ({ default: () => null }));
vi.mock("./components/TalkTrack", () => ({ default: () => null }));
vi.mock("./return-link/ReturnLink.jsx", () => ({ default: () => null }));
vi.mock("./pages/UseCasesPage", () => ({ default: () => <section>use cases</section> }));
import App from "./App";

const real = globalThis.fetch;
afterEach(() => { cleanup(); globalThis.fetch = real; window.location.hash = ""; sessionStorage.clear(); });

function withShelf(payload) {
  const calls = [];
  globalThis.fetch = vi.fn((url) => {
    calls.push(url);
    if (url === "/api/shelf") return Promise.resolve(new Response(JSON.stringify(payload)));
    return Promise.resolve(new Response("{}", { status: 404 }));
  });
  return calls;
}

describe("Shelf link in the header", () => {
  it("shows once in the top menu and opens the Demo Shelf from GET /api/shelf in a new tab", async () => {
    withShelf({ shelfUrl: "https://shelf.example:8443/demo-shelf" });
    render(<App />);
    const bar = within(await screen.findByTestId("top-menu"));
    const link = await bar.findByRole("link", { name: "Shelf" });
    expect(link).toHaveAttribute("href", "https://shelf.example:8443/demo-shelf");
    expect(link).toHaveAttribute("target", "_blank");
    expect(within(document.querySelector("header")).getAllByRole("link", { name: "Shelf" })).toHaveLength(1);
  });

  it("without a shelf URL there is no link, never a broken one", async () => {
    const calls = withShelf({ shelfUrl: null });
    render(<App />);
    await screen.findByTestId("top-menu");
    await waitFor(() => expect(calls).toContain("/api/shelf"));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole("link", { name: "Shelf" })).toBeNull();
  });

  it("the vendored ShelfLink.jsx matches ShelfLink.sha256, which names the shared commit", () => {
    const dir = path.join(process.cwd(), "src", "components");
    const pin = fs.readFileSync(path.join(dir, "ShelfLink.sha256"), "utf8");
    expect(pin.split("\n")[0]).toMatch(/^# vendored byte for byte from curtismu7\/AI-DEMO-Standalone shared\/shelf-link at [0-9a-f]{7,40}/);
    const lines = pin.split("\n").filter((l) => /^[0-9a-f]{64}\s/.test(l)).map((l) => l.split(/\s+/));
    expect(lines.map(([, f]) => f)).toEqual(["ShelfLink.jsx"]);
    expect(createHash("sha256").update(fs.readFileSync(path.join(dir, "ShelfLink.jsx"))).digest("hex")).toBe(lines[0][0]);
  });
});
