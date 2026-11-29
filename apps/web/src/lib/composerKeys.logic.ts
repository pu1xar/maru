// The composer's two settings (Settings, Chat) and the rule that turns a key into an action
// (DESIGN.md 7). The chat input and the terminal mode's input both ask composerKeyAction, and the
// Android app reads WhileRunning for its send button (lib/composerPrefs.ts there).
import { composerEnter, type ComposerKey } from "./composerText.ts";

/** Which key sends: Enter (Shift+Enter adds a line), or Cmd+Enter / Ctrl+Enter (Enter adds a line). */
export type SendShortcut = "enter" | "mod-enter";

/** What a message sent into a running Claude turn does: wait in the queue, or go now (the Send now action). */
export type WhileRunning = "queue" | "send-now";

export interface ComposerPrefs {
  sendShortcut: SendShortcut;
  whileRunning: WhileRunning;
}

export const DEFAULT_COMPOSER_PREFS: ComposerPrefs = { sendShortcut: "enter", whileRunning: "queue" };

export const SEND_SHORTCUTS: readonly SendShortcut[] = ["enter", "mod-enter"];
export const WHILE_RUNNING_CHOICES: readonly WhileRunning[] = ["queue", "send-now"];

export const SEND_SHORTCUT_KEY = "maru_composer_send_shortcut";
export const WHILE_RUNNING_KEY = "maru_composer_while_running";

export function normalizeSendShortcut(value: unknown): SendShortcut {
  return value === "mod-enter" ? "mod-enter" : "enter";
}

export function normalizeWhileRunning(value: unknown): WhileRunning {
  return value === "send-now" ? "send-now" : "queue";
}

/**
 * What a key does in a composer once its pickers and menus have passed on it:
 * - "ignore": not Enter, or Enter that only commits an IME syllable; the caller leaves the key alone
 * - "newline": the textarea adds the line itself, so the caller leaves the key alone
 * - "send": send the message (no Claude turn is running, or the session is Codex's)
 * - "queue": send it into the running Claude turn, where it waits for the model
 * - "send-now": send it into the running Claude turn and have it run now (thread.send with `now`)
 *
 * `claudeTurn` is canSendNow(): a Claude session this server runs while its turn runs. Codex puts a
 * sent message into the running turn at once, so a Codex session (and an idle one) only "send"s.
 *
 * Keys, with S the send key of the setting:
 * - Enter setting: plain Enter sends outside a code block not closed yet; Cmd or Ctrl with Enter
 *   sends anywhere; Shift or Alt with Enter adds a line.
 * - Cmd+Enter setting: Cmd or Ctrl with Enter sends; Enter, Shift+Enter and Alt+Enter add a line.
 * - Cmd or Ctrl with Shift and Enter (either setting) sends the other way while a Claude turn runs:
 *   Send now when the setting is Queue, Queue when it is Send now. With no turn to wait for it is a send.
 */
export function composerKeyAction(input: {
  event: ComposerKey;
  text: string;
  caret: number;
  prefs: ComposerPrefs;
  claudeTurn: boolean;
}): "ignore" | "newline" | "send" | "queue" | "send-now" {
  const { event, prefs } = input;
  if (event.key !== "Enter" || event.isComposing) return "ignore";
  const mod = event.metaKey || event.ctrlKey;
  if (event.altKey) return "newline";
  const opposite = mod && event.shiftKey;
  if (!opposite) {
    const base = prefs.sendShortcut === "enter" ? composerEnter(event, input.text, input.caret) : mod ? "send" : "newline";
    if (base !== "send") return base === "none" ? "ignore" : base;
  }
  return sendButtonAction(prefs.whileRunning, input.claudeTurn, opposite);
}

/**
 * What the send button does: a click (a tap) follows the While a turn is running setting, the
 * other way is `other` (the web's Cmd+Shift+Enter, the phone's long press). With no Claude turn
 * running there is one way to send.
 */
export function sendButtonAction(whileRunning: WhileRunning, claudeTurn: boolean, other = false): "send" | "queue" | "send-now" {
  if (!claudeTurn) return "send";
  return (whileRunning === "send-now") !== other ? "send-now" : "queue";
}

/** The label of the setting's send key, for the hint under the input. */
export function sendKeyLabel(shortcut: SendShortcut, mac: boolean): string {
  if (shortcut === "enter") return "Enter";
  return mac ? "⌘Enter" : "Ctrl+Enter";
}

/** The label of the other-way key: the send key with Shift. */
export function oppositeKeyLabel(mac: boolean): string {
  return mac ? "⌘⇧Enter" : "Ctrl+Shift+Enter";
}

/**
 * The hint under the input while the caret is inside a code block: Enter adds a line there under
 * the Enter setting. Under the Cmd+Enter setting Enter always adds a line, so there is nothing to say.
 */
export function fenceEnterHint(shortcut: SendShortcut, mac: boolean): string | null {
  if (shortcut !== "enter") return null;
  return `Inside a code block: Enter for a new line, ${mac ? "⌘Enter" : "Ctrl+Enter"} to send`;
}

/**
 * The send button's tooltip while a Claude turn runs: what a click does and which key does the
 * other thing.
 */
export function runningSendTitle(whileRunning: WhileRunning, mac: boolean): string {
  const other = oppositeKeyLabel(mac);
  return whileRunning === "send-now" ? `Send now (${other} to queue)` : `Queue (${other} to send now)`;
}
