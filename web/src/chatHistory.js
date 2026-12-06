// Match the pinned ChatPanel's built-in history mapping when a lab supplies onSend.
// The submitter belongs to neither the previous turn nor this new message.
export function mapChatHistory(messages) {
  return (Array.isArray(messages) ? messages : [])
    .filter((message) => !message.error)
    .slice(-40)
    .map((message) => ({ role: message.who === "you" ? "user" : "assistant", text: message.text }));
}
