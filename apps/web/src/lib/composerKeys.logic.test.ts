import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  composerKeyAction,
  DEFAULT_COMPOSER_PREFS,
  normalizeSendShortcut,
  normalizeWhileRunning,
  sendButtonAction,
  type ComposerPrefs,
} from "./composerKeys.logic.ts";
import type { ComposerKey } from "./composerText.ts";

const ENTER: ComposerKey = { key: "Enter", shiftKey: false, altKey: false, metaKey: false, ctrlKey: false, isComposing: false };
const KEYS = {
  Enter: ENTER,
  "Shift+Enter": { ...ENTER, shiftKey: true },
  "Alt+Enter": { ...ENTER, altKey: true },
  "Cmd+Enter": { ...ENTER, metaKey: true },
  "Ctrl+Enter": { ...ENTER, ctrlKey: true },
  "Cmd+Shift+Enter": { ...ENTER, metaKey: true, shiftKey: true },
  "Ctrl+Shift+Enter": { ...ENTER, ctrlKey: true, shiftKey: true },
  "Enter (IME)": { ...ENTER, isComposing: true },
  "Cmd+Enter (IME)": { ...ENTER, metaKey: true, isComposing: true },
  "Cmd+Shift+Enter (IME)": { ...ENTER, metaKey: true, shiftKey: true, isComposing: true },
  a: { ...ENTER, key: "a" },
} satisfies Record<string, ComposerKey>;
type KeyName = keyof typeof KEYS;

type Action = ReturnType<typeof composerKeyAction>;
const PREFS = (sendShortcut: ComposerPrefs["sendShortcut"], whileRunning: ComposerPrefs["whileRunning"]): ComposerPrefs => ({ sendShortcut, whileRunning });

/**
 * One row per key. The four columns are the expected action for: Queue setting with no Claude turn
 * (idle, or a Codex session), Queue with a Claude turn running, Send now with a Claude turn
 * running, Send now with no Claude turn.
 */
type Row = [KeyName, Action, Action, Action, Action];

function check(shortcut: ComposerPrefs["sendShortcut"], text: string, rows: readonly Row[]) {
  for (const [key, idleQ, turnQ, turnNow, idleNow] of rows) {
    const at = (whileRunning: ComposerPrefs["whileRunning"], claudeTurn: boolean) =>
      composerKeyAction({ event: KEYS[key], text, caret: text.length, prefs: PREFS(shortcut, whileRunning), claudeTurn });
    const label = `${shortcut} | ${key} | ${JSON.stringify(text)}`;
    assert.equal(at("queue", false), idleQ, `${label} | Queue, no turn`);
    assert.equal(at("queue", true), turnQ, `${label} | Queue, Claude turn`);
    assert.equal(at("send-now", true), turnNow, `${label} | Send now, Claude turn`);
    assert.equal(at("send-now", false), idleNow, `${label} | Send now, no turn`);
  }
}

const ALL_IGNORED: readonly Row[] = [
  ["Enter (IME)", "ignore", "ignore", "ignore", "ignore"],
  ["Cmd+Enter (IME)", "ignore", "ignore", "ignore", "ignore"],
  ["Cmd+Shift+Enter (IME)", "ignore", "ignore", "ignore", "ignore"],
  ["a", "ignore", "ignore", "ignore", "ignore"],
];

describe("Send shortcut Enter", () => {
  test("text outside a code block", () => {
    check("enter", "hello", [
      ["Enter", "send", "queue", "send-now", "send"],
      ["Shift+Enter", "newline", "newline", "newline", "newline"],
      ["Alt+Enter", "newline", "newline", "newline", "newline"],
      ["Cmd+Enter", "send", "queue", "send-now", "send"],
      ["Ctrl+Enter", "send", "queue", "send-now", "send"],
      ["Cmd+Shift+Enter", "send", "send-now", "queue", "send"],
      ["Ctrl+Shift+Enter", "send", "send-now", "queue", "send"],
      ...ALL_IGNORED,
    ]);
  });

  test("inside a code block not closed yet, Enter adds a line and Cmd or Ctrl with Enter still sends", () => {
    check("enter", "```ts\nconst a = 1;", [
      ["Enter", "newline", "newline", "newline", "newline"],
      ["Shift+Enter", "newline", "newline", "newline", "newline"],
      ["Cmd+Enter", "send", "queue", "send-now", "send"],
      ["Cmd+Shift+Enter", "send", "send-now", "queue", "send"],
      ...ALL_IGNORED,
    ]);
  });

  test("after the closing fence Enter sends again", () => {
    check("enter", "```\ncode\n```", [["Enter", "send", "queue", "send-now", "send"]]);
  });
});

describe("Send shortcut Cmd+Enter", () => {
  // Every text: the code block rule is the Enter setting's, here Enter always adds a line.
  for (const text of ["hello", "```ts\ncode", "```\ncode\n```"]) {
    test(`only Cmd or Ctrl with Enter sends (${JSON.stringify(text)})`, () => {
      check("mod-enter", text, [
        ["Enter", "newline", "newline", "newline", "newline"],
        ["Shift+Enter", "newline", "newline", "newline", "newline"],
        ["Alt+Enter", "newline", "newline", "newline", "newline"],
        ["Cmd+Enter", "send", "queue", "send-now", "send"],
        ["Ctrl+Enter", "send", "queue", "send-now", "send"],
        ["Cmd+Shift+Enter", "send", "send-now", "queue", "send"],
        ["Ctrl+Shift+Enter", "send", "send-now", "queue", "send"],
        ...ALL_IGNORED,
      ]);
    });
  }
});

test("the caret before an open fence reads only the text before it", () => {
  const text = "앞 글\n```\ncode";
  const at = (caret: number) => composerKeyAction({ event: ENTER, text, caret, prefs: DEFAULT_COMPOSER_PREFS, claudeTurn: true });
  assert.equal(at(3), "queue");
  assert.equal(at(text.length), "newline");
});

test("the send button: a click follows the setting, the other way flips it, no Claude turn is a plain send", () => {
  assert.equal(sendButtonAction("queue", true), "queue");
  assert.equal(sendButtonAction("queue", true, true), "send-now");
  assert.equal(sendButtonAction("send-now", true), "send-now");
  assert.equal(sendButtonAction("send-now", true, true), "queue");
  for (const w of ["queue", "send-now"] as const) {
    assert.equal(sendButtonAction(w, false), "send");
    assert.equal(sendButtonAction(w, false, true), "send");
  }
});

test("a stored value that is not a choice reads as the default", () => {
  for (const v of [null, undefined, "", "ctrl-enter", 1, {}]) {
    assert.equal(normalizeSendShortcut(v), "enter");
    assert.equal(normalizeWhileRunning(v), "queue");
  }
  assert.equal(normalizeSendShortcut("mod-enter"), "mod-enter");
  assert.equal(normalizeWhileRunning("send-now"), "send-now");
});
