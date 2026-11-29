import { test } from "node:test";
import assert from "node:assert/strict";
import { counted, isAre } from "./plural.ts";

test("a count takes the singular only at one", () => {
  assert.equal(counted(0, "item"), "0 items");
  assert.equal(counted(1, "item"), "1 item");
  assert.equal(counted(2, "session"), "2 sessions");
});

test("is and are follow the count", () => {
  assert.equal(isAre(1), "is");
  assert.equal(isAre(0), "are");
  assert.equal(isAre(3), "are");
});
