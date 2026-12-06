import { describe, expect, test } from "vitest";
import { render, screen } from "@testing-library/react";
import ChainMap from "./ChainMap.jsx";

describe("chain-map accessible names", () => {
  test("the visible number, step label and state supply the accessible name (WCAG 2.5.3)", async () => {
    render(<ChainMap steps={[{ n: 1, id: "signin", label: "Sign-in", state: "ok", hopN: 1 }]} />);
    const button = screen.getByTestId("chain-step-signin");
    expect(button).not.toHaveAttribute("aria-label");
    expect(button.querySelector(".cm-n")).not.toHaveAttribute("aria-hidden");
    expect(button).toHaveTextContent("1Sign-indone");
    const axe = (await import("axe-core")).default;
    const result = await axe.run(screen.getByTestId("chain-map"), { runOnly: { type: "rule", values: ["label-content-name-mismatch"] } });
    expect(result.violations.map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target) }))).toEqual([]);
  });
});
