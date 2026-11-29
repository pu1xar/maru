import assert from "node:assert/strict";
import { test } from "node:test";
import { closedX, closesOnRelease, closingClaim, closingX, openingSide, openingX, opensOnRelease } from "./sideSwipe.logic.ts";

const both = { left: true, right: true };

test("a swipe to the right opens the left panel, a swipe to the left the right one", () => {
  assert.equal(openingSide({ dx: 40, dy: 5 }, 100, both), "left");
  assert.equal(openingSide({ dx: -40, dy: 5 }, 100, both), "right");
});

test("an opening swipe is horizontal by twice the vertical, past the slop, and not after a long press", () => {
  assert.equal(openingSide({ dx: 16, dy: 0 }, 0, both), null, "at the slop");
  assert.equal(openingSide({ dx: 17, dy: 0 }, 0, both), "left");
  assert.equal(openingSide({ dx: 40, dy: 20 }, 0, both), null, "exactly twice is not more than twice");
  assert.equal(openingSide({ dx: 41, dy: 20 }, 0, both), "left");
  assert.equal(openingSide({ dx: -41, dy: 20 }, 0, both), "right");
  assert.equal(openingSide({ dx: 60, dy: 0 }, 349, both), "left");
  assert.equal(openingSide({ dx: 60, dy: 0 }, 350, both), null, "a drag after a long press is a selection");
  assert.equal(openingSide({ dx: -60, dy: 0 }, 350, both), null);
});

test("a side that cannot open (no session open, a panel already open) claims no swipe", () => {
  assert.equal(openingSide({ dx: -60, dy: 0 }, 0, { left: true, right: false }), null);
  assert.equal(openingSide({ dx: 60, dy: 0 }, 0, { left: true, right: false }), "left");
  assert.equal(openingSide({ dx: 60, dy: 0 }, 0, { left: false, right: true }), null);
});

test("the panel rests off its own edge and follows the finger without passing its resting place", () => {
  assert.equal(closedX("left", 300), -300);
  assert.equal(closedX("right", 300), 300);
  assert.equal(openingX("left", 300, 100), -200);
  assert.equal(openingX("right", 300, -100), 200);
  assert.equal(openingX("left", 300, 500), 0);
  assert.equal(openingX("right", 300, -500), 0);
  assert.equal(openingX("left", 300, -50), -300, "a drag back never pulls it past closed");
  assert.equal(openingX("right", 300, 50), 300);
});

test("a third of the width or a fling opens, on each side", () => {
  assert.equal(opensOnRelease("left", 300, { dx: 101, vx: 0 }), true);
  assert.equal(opensOnRelease("left", 300, { dx: 100, vx: 0 }), false);
  assert.equal(opensOnRelease("left", 300, { dx: 20, vx: 0.6 }), true);
  assert.equal(opensOnRelease("left", 300, { dx: 20, vx: -0.9 }), false);
  assert.equal(opensOnRelease("right", 300, { dx: -101, vx: 0 }), true);
  assert.equal(opensOnRelease("right", 300, { dx: -100, vx: 0 }), false);
  assert.equal(opensOnRelease("right", 300, { dx: -20, vx: -0.6 }), true);
  assert.equal(opensOnRelease("right", 300, { dx: -20, vx: 0.9 }), false);
});

test("a swipe back toward the panel's own edge closes it by the same thresholds", () => {
  assert.equal(closingClaim("left", { dx: -13, dy: 0 }), true);
  assert.equal(closingClaim("left", { dx: -12, dy: 0 }), false);
  assert.equal(closingClaim("left", { dx: 20, dy: 0 }), false, "away from the edge");
  assert.equal(closingClaim("right", { dx: 13, dy: 0 }), true);
  assert.equal(closingClaim("right", { dx: -20, dy: 0 }), false);
  assert.equal(closingClaim("right", { dx: 30, dy: 21 }), false, "not horizontal enough");
  assert.equal(closingX("left", -80), -80);
  assert.equal(closingX("left", 80), 0);
  assert.equal(closingX("right", 80), 80);
  assert.equal(closingX("right", -80), 0);
  assert.equal(closesOnRelease("left", 300, { dx: -101, vx: 0 }), true);
  assert.equal(closesOnRelease("left", 300, { dx: -50, vx: -0.6 }), true);
  assert.equal(closesOnRelease("left", 300, { dx: -50, vx: 0 }), false);
  assert.equal(closesOnRelease("right", 300, { dx: 101, vx: 0 }), true);
  assert.equal(closesOnRelease("right", 300, { dx: 50, vx: 0.6 }), true);
  assert.equal(closesOnRelease("right", 300, { dx: 50, vx: 0 }), false);
});

