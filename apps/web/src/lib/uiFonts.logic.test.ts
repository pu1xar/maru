import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeChatFont, normalizeUiFont } from "./uiFonts.logic.ts";

test("a stored Noto Sans KR choice reads as the default", () => {
  assert.equal(normalizeUiFont("noto-kr"), "system");
  assert.equal(normalizeChatFont("noto-kr"), "ui");
  assert.equal(normalizeUiFont("plex-kr"), "plex-kr");
  assert.equal(normalizeChatFont("ui"), "ui");
});
