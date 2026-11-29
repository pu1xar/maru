// The send in flight (web ThreadComposer `sending`): a message sent to a session this server does not
// run yet (a closed one, or one the terminal held) takes a moment to start it, and the send button
// shows a spinner (the terminal mode, "sending…") until the run takes the message. It ends when the
// session's index entry turns to this server's run (owner "ui"), when the server answers the
// session's command with a result or an error, or when the connection starts over. Pure.
import type { SessionSummary } from "@maru/shared";

/** Whether a send to this session waits for its run to start (the web's `setSending(!ownRun)`). */
export function sendWaits(session: Pick<SessionSummary, "owner"> | null): boolean {
  return session !== null && session.owner !== "ui";
}

/** The key the composer waits on after a server message: the same one, or null when the message ends the wait. */
export function sendingAfter(sendingKey: string | null, msg: { type: string; threadId?: string }): string | null {
  if (sendingKey === null) return null;
  if (msg.type === "hello") return null;
  if ((msg.type === "command.result" || msg.type === "command.error") && msg.threadId === sendingKey) return null;
  return sendingKey;
}

/** The key the composer waits on after the session list changed: null once the session's run is this server's. */
export function sendingAfterList(sendingKey: string | null, session: Pick<SessionSummary, "owner"> | undefined): string | null {
  return sendingKey !== null && session?.owner === "ui" ? null : sendingKey;
}
