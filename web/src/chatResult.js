// One adapter for every chat path: Scripted/LangGraph body or shared Real nested tool run.
export function normalizeChatResult(body) {
  const reply = typeof body?.reply === "string" ? body.reply : body?.reply?.text;
  const legacy = body?.turn ?? (typeof body?.reply === "object" ? body : null);
  const stepped = Array.isArray(body?.steps)
    ? [...body.steps].reverse().find((s) => s?.kind === "tool" && s.run)?.run : null;
  const source = legacy?.run ? legacy : stepped?.run ? stepped : legacy ?? stepped ?? {};
  return {
    text: String(reply ?? source?.reply?.text ?? ""),
    by: source?.reply?.by ?? "agent",
    outcome: source?.run?.decision ?? source?.decision ?? source?.reply?.outcome ?? null,
    run: source?.run ?? null,
    head: source?.obs ? source : body?.obs ? body : null,
    handling: source?.handling ?? null,
  };
}
