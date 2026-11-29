import { test } from "node:test";
import assert from "node:assert/strict";
import { iconLineInset, slopTo } from "./metrics.ts";

test("slopTo brings a control up to the touch target and no further", () => {
  assert.deepEqual(slopTo(18), { top: 15, bottom: 15, left: 15, right: 15 });
  assert.deepEqual(slopTo(36, 28), { top: 10, bottom: 10, left: 6, right: 6 });
  assert.deepEqual(slopTo(60, 48), { top: 0, bottom: 0, left: 0, right: 0 });
});

test("iconLineInset centers an icon on the first line of its text", () => {
  assert.equal(iconLineInset({ lineHeight: 22 }, 16), 3);
  assert.equal(iconLineInset({ lineHeight: 20 }, 14), 3);
  assert.equal(iconLineInset({ lineHeight: 16 }, 12), 2);
  assert.equal(iconLineInset({ lineHeight: 18 }, 14), 2);
});
