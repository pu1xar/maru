// The text of the Claude session host notice (web SessionHostNotice.tsx): shown while the host is
// down or draining and the app has a server connection; null otherwise (the header dot shows an
// offline server).
import type { SessionHostStatus } from "@maru/shared";

export interface SessionHostNoticeView {
  down: boolean;
  /** The pill's one line. */
  title: string;
  /** The sentence under it. */
  detail: string;
  /** What the web's tooltip lists after the detail, one line each. */
  lines: string[];
  /** The heading of those lines when they are a waiting list. */
  linesHeading: string | null;
}

export function sessionHostNotice(host: SessionHostStatus | null, connection: string): SessionHostNoticeView | null {
  if (!host || host.state === "up" || connection !== "open") return null;
  const down = host.state === "down";
  return {
    down,
    title: down ? "Claude session host is down" : "Claude session host restart pending",
    detail: down
      ? "Cannot start or send Claude sessions, waiting to reconnect"
      : "Restarts when running Claude work finishes, no new Claude runs until then",
    lines: down ? [host.error ?? "Unknown connection error"] : host.waitingFor.length ? host.waitingFor : ["Nothing waiting"],
    linesHeading: !down && host.waitingFor.length ? "Waiting on" : null,
  };
}

/** The alert text a press on the pill opens (the web's tooltip). */
export function sessionHostAlertText(view: SessionHostNoticeView): string {
  return [view.detail, ...(view.linesHeading ? [view.linesHeading] : []), ...view.lines].join("\n");
}
