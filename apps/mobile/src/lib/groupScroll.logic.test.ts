import { test } from "node:test";
import assert from "node:assert/strict";
import { shouldFollowWorkGroupAppend } from "../../../web/src/components/chat/MessagesTimeline.logic.ts";
import {
  COMPACT_ENTRY_HEIGHT,
  GROUP_BOX_MAX,
  forgetGroupScrolls,
  groupBoxMaxHeight,
  groupFades,
  groupOverflows,
  openedExtraHeight,
  recalledGroupScroll,
  rememberGroupScroll,
} from "./groupScroll.logic.ts";

test("the box is 18rem tall, or half a short window, plus the room opened rows take", () => {
  assert.equal(groupBoxMaxHeight(900, 0), GROUP_BOX_MAX);
  assert.equal(groupBoxMaxHeight(500, 0), 250);
  assert.equal(groupBoxMaxHeight(900, 120), GROUP_BOX_MAX + 120);
});

test("an opened row adds its height beyond a closed row's; closed rows add nothing", () => {
  assert.equal(openedExtraHeight([COMPACT_ENTRY_HEIGHT, COMPACT_ENTRY_HEIGHT]), 0);
  assert.equal(openedExtraHeight([24, 224, 24, 74]), 250);
  assert.equal(openedExtraHeight([10]), 0);
});

test("a fade shows on each edge that has more than 1 left", () => {
  assert.deepEqual(groupFades(0, 600, 288), { top: false, bottom: true });
  assert.deepEqual(groupFades(100, 600, 288), { top: true, bottom: true });
  assert.deepEqual(groupFades(312, 600, 288), { top: true, bottom: false });
  assert.deepEqual(groupFades(0, 288, 288), { top: false, bottom: false });
  assert.deepEqual(groupFades(1, 289, 288), { top: false, bottom: false });
});

test("the box scrolls only when its content is taller", () => {
  assert.equal(groupOverflows(288, 288), false);
  assert.equal(groupOverflows(289, 288), false);
  assert.equal(groupOverflows(300, 288), true);
});

test("the place a reader left is remembered per group and forgotten at the top", () => {
  forgetGroupScrolls();
  assert.equal(recalledGroupScroll("g1"), 0);
  rememberGroupScroll("g1", 140.4);
  assert.equal(recalledGroupScroll("g1"), 140);
  rememberGroupScroll("g1", 0);
  assert.equal(recalledGroupScroll("g1"), 0);
});

test("only the newest 200 places are kept", () => {
  forgetGroupScrolls();
  for (let i = 0; i < 205; i++) rememberGroupScroll(`g${i}`, 50);
  assert.equal(recalledGroupScroll("g0"), 0);
  assert.equal(recalledGroupScroll("g204"), 50);
});

test("a group follows an appended entry only from the end (the web's rule)", () => {
  const a = [{ id: "1" }, { id: "2" }];
  const b = [...a, { id: "3" }];
  assert.equal(shouldFollowWorkGroupAppend(a, b, 0), true);
  assert.equal(shouldFollowWorkGroupAppend(a, b, 40), false);
  assert.equal(shouldFollowWorkGroupAppend(a, a, 0), false);
});
