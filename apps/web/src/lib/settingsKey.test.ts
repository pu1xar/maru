import assert from "node:assert/strict";
import { test } from "node:test";

import { isSettingsKey } from "./settingsKey.ts";
import { matchPaneKey } from "./paneKeys.ts";
import { matchShellKey } from "./shellKeys.ts";

const key = (over: Partial<Record<"code" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey" | "repeat" | "isComposing", boolean | string>>) => ({
  code: "Comma", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...over,
}) as Parameters<typeof isSettingsKey>[0];

test("the Settings key is Cmd+comma on a Mac and Ctrl+comma elsewhere", () => {
  assert.equal(isSettingsKey(key({ metaKey: true }), true), true);
  assert.equal(isSettingsKey(key({ ctrlKey: true }), true), false);
  assert.equal(isSettingsKey(key({ ctrlKey: true }), false), true);
  assert.equal(isSettingsKey(key({ metaKey: true }), false), false);
});

test("extra modifiers, other keys, repeats and IME composition are not the Settings key", () => {
  assert.equal(isSettingsKey(key({ metaKey: true, shiftKey: true }), true), false);
  assert.equal(isSettingsKey(key({ metaKey: true, altKey: true }), true), false);
  assert.equal(isSettingsKey(key({ metaKey: true, code: "Period" }), true), false);
  assert.equal(isSettingsKey(key({ metaKey: true, repeat: true }), true), false);
  assert.equal(isSettingsKey(key({ metaKey: true, isComposing: true }), true), false);
});

test("the pane and shell keys do not take the comma, so the two never both match", () => {
  for (const [mac, mods] of [[true, { metaKey: true }], [false, { ctrlKey: true }]] as const) {
    const e = key(mods);
    assert.equal(matchPaneKey(e, mac), null);
    assert.equal(matchShellKey(e, mac), null);
  }
});
