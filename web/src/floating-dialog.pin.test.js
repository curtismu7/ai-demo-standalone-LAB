// The vendored shared/floating-dialog and shared/evidence files match their .sha256 pins, which name the AI-DEMO-Standalone commit.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

describe("vendored floating-dialog", () => {
  it("matches every file in floating-dialog.sha256 byte for byte", () => {
    const dir = path.join(process.cwd(), "src", "floating-dialog");
    const text = fs.readFileSync(path.join(dir, "floating-dialog.sha256"), "utf8");
    expect(text.split("\n")[0]).toMatch(/^# sha256 of the files apps copy unchanged into web\/src\/floating-dialog\//);
    const pins = text.split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split(/\s+/));
    const files = ["FloatingDialog.jsx", "floating-dialog.css", "floating-dialog.test.jsx", "geometry.js", "useFloatingPanel.js"];
    expect(pins.map(([, f]) => f).sort()).toEqual([...files].sort());
    expect(fs.readdirSync(dir).filter((f) => !["floating-dialog.sha256", "README.md"].includes(f)).sort()).toEqual([...files].sort());
    for (const [h, f] of pins) expect(createHash("sha256").update(fs.readFileSync(path.join(dir, f))).digest("hex"), f).toBe(h);
  });

  it("evidence/ matches evidence.sha256 byte for byte (the ActorCard there is a FloatingDialog)", () => {
    const dir = path.join(process.cwd(), "src", "evidence");
    const text = fs.readFileSync(path.join(dir, "evidence.sha256"), "utf8");
    expect(text.split("\n")[0]).toMatch(/^# sha256 of the files apps copy unchanged into web\/src\/evidence\//);
    const pins = text.split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split(/\s+/));
    expect(pins.map(([, f]) => f).sort()).toEqual(fs.readdirSync(dir).filter((f) => !["evidence.sha256", "README.md"].includes(f)).sort());
    for (const [h, f] of pins) expect(createHash("sha256").update(fs.readFileSync(path.join(dir, f))).digest("hex"), f).toBe(h);
    expect(fs.readFileSync(path.join(dir, "ActorCard.jsx"), "utf8")).toContain('from "../floating-dialog/FloatingDialog"');
  });
});
