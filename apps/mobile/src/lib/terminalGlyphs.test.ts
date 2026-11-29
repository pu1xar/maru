import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { drawable, drawableChildren } from "./terminalGlyphs.ts";

test("the footer's right pointing glyph becomes one Android fonts draw", () => {
  assert.equal(drawable("⏵⏵ accept edits on"), "▶▶ accept edits on");
});

test("text without a missing glyph is the same string", () => {
  const text = "⏺ Bash(ls) ⏸ plan mode ⌕ ❟";
  assert.equal(drawable("plain text"), "plain text");
  assert.equal(drawable(text.replace(/⏵/g, "")), text.replace(/⏵/g, ""));
});

test("strings among children are mapped and elements are left alone", () => {
  const out = drawableChildren(["⏵ ", createElement("span"), 3]) as unknown[];
  assert.equal(out[0], "▶ ");
  assert.equal((out[1] as { type: string }).type, "span");
  assert.equal(out[2], 3);
  assert.equal(drawableChildren("⏵"), "▶");
  assert.equal(drawableChildren(null), null);
});
