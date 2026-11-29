import { test } from "node:test";
import assert from "node:assert/strict";
import { toolIconTint } from "./timelineView.ts";

test("in the light theme each channel is 60% (the web's brightness-60), alpha kept", () => {
  assert.equal(toolIconTint("#646464", true), "rgb(60, 60, 60)");
  assert.equal(toolIconTint("rgba(200, 100, 0, 0.4)", true), "rgba(120, 60, 0, 0.4)");
  assert.equal(toolIconTint("not a color", true), "not a color");
});
