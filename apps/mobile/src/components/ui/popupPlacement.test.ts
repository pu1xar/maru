import { test } from "node:test";
import assert from "node:assert/strict";
import { popupPlacement } from "./popupPlacement.ts";

const screen = { windowHeight: 900, insetTop: 24, insetBottom: 16 };

test("a trigger near the top opens down", () => {
  const p = popupPlacement({ ...screen, trigger: { y: 100, h: 48 }, options: 6 });
  assert.equal(p.side, "down");
  if (p.side === "down") assert.equal(p.top, 152);
});

test("a trigger near the bottom opens up with the room above it", () => {
  const p = popupPlacement({ ...screen, trigger: { y: 780, h: 48 }, options: 14 });
  assert.equal(p.side, "up");
  if (p.side === "up") {
    assert.equal(p.bottom, 124);
    assert.equal(p.maxHeight, 320);
  }
});

test("the list is cut to the room on its side and scrolls inside", () => {
  const p = popupPlacement({ ...screen, trigger: { y: 560, h: 48 }, options: 14 });
  // 900 - 16 - 8 - 612 = 264 below, 560 - 12 - 24 = 524 above: more room above.
  assert.equal(p.side, "up");
  const q = popupPlacement({ ...screen, trigger: { y: 60, h: 48 }, options: 14 });
  assert.equal(q.side, "down");
  assert.equal(q.maxHeight, 320);
  const r = popupPlacement({ ...screen, trigger: { y: 400, h: 48 }, options: 14 });
  assert.equal(r.side, "down");
});

test("a short list that fits below stays below even when there is more room above", () => {
  const p = popupPlacement({ ...screen, trigger: { y: 600, h: 48 }, options: 3 });
  assert.equal(p.side, "down");
  assert.equal(p.maxHeight, 224);
});
