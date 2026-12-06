// Reset replaces the run-log effect: a slower response from the old workspace must not
// restore its rows after the new workspace has answered.
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ObservabilityPage from "./ObservabilityPage.jsx";
import { getRuns } from "../api";

vi.mock("../api", () => ({ getRuns: vi.fn() }));

const deferred = () => {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
};

beforeEach(() => { getRuns.mockReset(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("ObservabilityPage Reset", () => {
  it("ignores a lingering pre-Reset response and shows the replacement empty workspace", async () => {
    const old = deferred();
    const fresh = deferred();
    getRuns.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);
    const { rerender } = render(<ObservabilityPage resetSignal={0} />);
    await waitFor(() => expect(getRuns).toHaveBeenCalledTimes(1));
    rerender(<ObservabilityPage resetSignal={1} />);
    await waitFor(() => expect(getRuns).toHaveBeenCalledTimes(2));
    await act(async () => { fresh.resolve({ runs: [] }); });
    expect(await screen.findByTestId("runs-empty")).toBeTruthy();
    await act(async () => {
      old.resolve({ runs: [{ at: "2026-12-06T00:00:00Z", tool: "pre-reset", decision: "PERMIT", reason: "STALE pre-Reset audit row" }] });
    });
    expect(screen.queryByText("STALE pre-Reset audit row")).toBeNull();
    expect(screen.queryByTestId("runs-table")).toBeNull();
    expect(screen.getByTestId("runs-empty")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
