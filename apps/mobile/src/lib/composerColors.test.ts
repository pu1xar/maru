import { test } from "node:test";
import assert from "node:assert/strict";
import { scaleAlpha } from "./composerColors.ts";

test("scaleAlpha multiplies the alpha of a hex or an rgba color", () => {
  assert.equal(scaleAlpha("#ebebed", 0.6), "rgba(235, 235, 237, 0.6)");
  assert.equal(scaleAlpha("rgba(15, 15, 15, 0.8)", 0.6), "rgba(15, 15, 15, 0.48)");
});

