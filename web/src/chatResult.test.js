import { describe, expect, it } from "vitest";
import { normalizeChatResult } from "./chatResult";

const RUN = { decision: "PERMIT", reason: "The policy allows it.", demoHops: [{ n: 1 }] };

describe("normalizeChatResult", () => {
  it("keeps the legacy Scripted/LangGraph run and its observability head", () => {
    const body = { handling: "in-app", run: RUN, obs: { id: "run-a" }, reply: { text: "Allowed", by: "authorize", outcome: "PERMIT" } };
    expect(normalizeChatResult(body)).toMatchObject({ text: "Allowed", run: RUN, head: { obs: { id: "run-a" } }, outcome: "PERMIT" });
  });
  it("normalizes the shared Real response's nested tool run into the common result path", () => {
    const tool = { run: RUN, obs: { id: "run-real" }, reply: { by: "authorize" } };
    const out = normalizeChatResult({ reply: "Model explanation from the tool output", steps: [{ kind: "tool", args: { message: "balance" }, run: tool }] });
    expect(out.text).toBe("Model explanation from the tool output");
    expect(out.run).toBe(RUN);
    expect(out.head).toBe(tool);
    expect(out.outcome).toBe("PERMIT");
    expect(out.by).toBe("authorize");
  });
  it("uses the latest completed tool run and leaves redirects and errors without fake evidence", () => {
    expect(normalizeChatResult({ reply: "next", steps: [{ kind: "tool", run: { run: { decision: "DENY" } } }, { kind: "tool", run: { run: RUN } }] }).run).toBe(RUN);
    expect(normalizeChatResult({ reply: "No run", steps: [] }).run).toBeNull();
    expect(normalizeChatResult({ message: "bad" }).head).toBeNull();
  });
});
