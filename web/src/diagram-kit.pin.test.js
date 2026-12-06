// The vendored diagram kit (web/src/diagram-kit) must stay byte for byte what diagram-kit.sha256 pins.
// The conversion record names the AI-DEMO-Standalone source commit; re-vendor rather than editing these files.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "diagram-kit");

describe("vendored diagram-kit", () => {
  it("matches diagram-kit.sha256 byte for byte", () => {
    const text = fs.readFileSync(path.join(dir, "diagram-kit.sha256"), "utf8");
    expect(text.split("\n")[0]).toMatch(/^# sha256 of the files apps copy unchanged into web\/src\/diagram-kit\//);
    const pins = text.split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split(/\s+/));
    expect(pins.map(([, f]) => f).sort()).toEqual(["DiagramKit.jsx", "DiagramKit.test.jsx", "diagram-kit.css", "diagramKit.js", "diagramKit.test.js"]);
    for (const [h, f] of pins) expect(createHash("sha256").update(fs.readFileSync(path.join(dir, f))).digest("hex"), f).toBe(h);
    expect(fs.readdirSync(dir).filter((f) => !f.startsWith(".") && !["diagram-kit.sha256", "README.md", "animation", "controls"].includes(f)).sort()).toEqual([...pins.map(([, f]) => f)].sort());
  });
});
