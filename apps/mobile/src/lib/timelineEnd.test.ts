import assert from "node:assert/strict";
import test from "node:test";
import { distanceFromEnd, END_SLACK, endOffset, followTarget, isAtEnd, nearStart, sizeChanged } from "./timelineEnd.ts";

test("distance from the end is content less viewport less offset, floored at zero", () => {
  assert.equal(distanceFromEnd(0, 1000, 600), 400);
  assert.equal(distanceFromEnd(400, 1000, 600), 0);
  assert.equal(distanceFromEnd(450, 1000, 600), 0);
  assert.equal(distanceFromEnd(0, 300, 600), 0);
});

test("the end has a slack", () => {
  assert.equal(isAtEnd(400, 1000, 600), true);
  assert.equal(isAtEnd(400 - END_SLACK, 1000, 600), true);
  assert.equal(isAtEnd(400 - END_SLACK - 1, 1000, 600), false);
  assert.equal(isAtEnd(0, 500, 600), true);
});

test("a size change below a dp is noise", () => {
  assert.equal(sizeChanged(9771, 9771.4), false);
  assert.equal(sizeChanged(9771.4, 9771), false);
  assert.equal(sizeChanged(9771, 9772), true);
  assert.equal(sizeChanged(600, 480), true);
});

test("the end offset is content less viewport, never negative", () => {
  assert.equal(endOffset(1000, 600), 400);
  assert.equal(endOffset(300, 600), 0);
});

test("the list only ever scrolls down to the end", () => {
  // Rows arrived: the end is below the offset.
  assert.equal(followTarget(400, 1500, 600), 900);
  // Already at the end, or within noise of it: no scroll.
  assert.equal(followTarget(900, 1500, 600), null);
  assert.equal(followTarget(899.5, 1500, 600), null);
  // The content shrank (or a stale offset sits past the end): a scroll there would move the list up.
  assert.equal(followTarget(900, 1400, 600), null);
  // The viewport grew (the keyboard closed): the native view clamps, nothing to send.
  assert.equal(followTarget(900, 1500, 700), null);
  // The viewport shrank (the composer grew): down by the difference.
  assert.equal(followTarget(900, 1500, 480), 1020);
});

test("the previous page is asked for within 40% of a screen from the top", () => {
  assert.equal(nearStart(0, 600), true);
  assert.equal(nearStart(240, 600), true);
  assert.equal(nearStart(241, 600), false);
});
