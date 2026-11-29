// The foreground calls the server announced (`session.foreground`, DESIGN.md 4.5), as the web's
// lib/backgroundTasks.ts keeps them: per session, tool_use id to when this app first heard it was in
// the foreground (ms). React-free so useMaru and the tests share it.
export type ForegroundCalls = ReadonlyMap<string, ReadonlyMap<string, number>>;

export type ForegroundMsg = { type: "hello" } | { type: "session.foreground"; key: string; toolUseIds: readonly string[] };

export const NO_FOREGROUND: ForegroundCalls = new Map();

/** The calls after one message; the same map when the message changes nothing. */
export function foregroundAfter(prev: ForegroundCalls, msg: ForegroundMsg, now: number): ForegroundCalls {
  // A new connection resends what is still in the foreground; anything else ended.
  if (msg.type === "hello") return prev.size === 0 ? prev : NO_FOREGROUND;
  const next = new Map(prev);
  if (msg.toolUseIds.length === 0) {
    if (!next.delete(msg.key)) return prev;
    return next;
  }
  const before = prev.get(msg.key);
  next.set(msg.key, new Map(msg.toolUseIds.map((id) => [id, before?.get(id) ?? now])));
  return next;
}
