import { test } from "node:test";
import assert from "node:assert/strict";
import { CLAUDE_MARK_COLOR, grayscaleOf } from "./providerMark.ts";

test("grayscaleOf is CSS grayscale(1) on a hex color", () => {
  // 0.2126 * 217 + 0.7152 * 119 + 0.0722 * 87 = 137.6
  assert.equal(grayscaleOf(CLAUDE_MARK_COLOR), "#8a8a8a");
  assert.equal(grayscaleOf("#ffffff"), "#ffffff");
  assert.equal(grayscaleOf("#000000"), "#000000");
  assert.equal(grayscaleOf("#808080"), "#808080");
  assert.equal(grayscaleOf("rgba(1, 2, 3, 0.5)"), "rgba(1, 2, 3, 0.5)");
});
