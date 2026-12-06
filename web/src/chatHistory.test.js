import { describe, expect, it } from "vitest";
import { mapChatHistory } from "./chatHistory.js";

describe("mapChatHistory", () => {
  it("uses the pinned panel's error filter, newest 40 and role/text mapping", () => {
    const messages = [
      { who: "agent", text: "discard this error", error: true },
      ...Array.from({ length: 41 }, (_, i) => ({ who: i % 2 ? "agent" : "you", text: `message-${i}` })),
    ];
    const history = mapChatHistory(messages);
    expect(history).toHaveLength(40);
    expect(history[0]).toEqual({ role: "assistant", text: "message-1" });
    expect(history.at(-1)).toEqual({ role: "user", text: "message-40" });
    expect(history).not.toContainEqual(expect.objectContaining({ text: "discard this error" }));
    expect(mapChatHistory(null)).toEqual([]);
  });
});
