import assert from "node:assert/strict";
import test from "node:test";
import { isPasteSized, PASTE_CHARS } from "./composerPaste.ts";

test("typing a character or a line break is not a paste", () => {
  assert.equal(isPasteSized("abc", "abcd"), false);
  assert.equal(isPasteSized("abc", "abc\n"), false);
  assert.equal(isPasteSized("", ""), false);
});

test("a block of characters or several lines at once is a paste", () => {
  assert.equal(isPasteSized("", "x".repeat(PASTE_CHARS)), true);
  assert.equal(isPasteSized("", "x".repeat(PASTE_CHARS - 1)), false);
  assert.equal(isPasteSized("a", "a\nb\nc"), true);
});

test("deleting is not a paste", () => {
  assert.equal(isPasteSized("x".repeat(200), ""), false);
});
