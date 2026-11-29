import { test } from "node:test";
import assert from "node:assert/strict";
import { foregroundAfter, NO_FOREGROUND } from "./foregroundCalls.logic.ts";

test("a list sets the session's calls and keeps the first-heard time of a call still there", () => {
  const a = foregroundAfter(NO_FOREGROUND, { type: "session.foreground", key: "s1", toolUseIds: ["t1"] }, 100);
  assert.deepEqual([...a.get("s1")!], [["t1", 100]]);
  const b = foregroundAfter(a, { type: "session.foreground", key: "s1", toolUseIds: ["t1", "t2"] }, 500);
  assert.deepEqual([...b.get("s1")!], [["t1", 100], ["t2", 500]]);
});

test("an empty list drops the session, and an empty list for an unknown session changes nothing", () => {
  const a = foregroundAfter(NO_FOREGROUND, { type: "session.foreground", key: "s1", toolUseIds: ["t1"] }, 1);
  const b = foregroundAfter(a, { type: "session.foreground", key: "s1", toolUseIds: [] }, 2);
  assert.equal(b.size, 0);
  assert.equal(foregroundAfter(b, { type: "session.foreground", key: "s9", toolUseIds: [] }, 3), b);
});

test("hello forgets everything", () => {
  const a = foregroundAfter(NO_FOREGROUND, { type: "session.foreground", key: "s1", toolUseIds: ["t1"] }, 1);
  assert.equal(foregroundAfter(a, { type: "hello" }, 2).size, 0);
  assert.equal(foregroundAfter(NO_FOREGROUND, { type: "hello" }, 2), NO_FOREGROUND);
});

test("other sessions are left alone", () => {
  let a = foregroundAfter(NO_FOREGROUND, { type: "session.foreground", key: "s1", toolUseIds: ["t1"] }, 1);
  a = foregroundAfter(a, { type: "session.foreground", key: "s2", toolUseIds: ["u1"] }, 2);
  a = foregroundAfter(a, { type: "session.foreground", key: "s1", toolUseIds: [] }, 3);
  assert.deepEqual([...a.keys()], ["s2"]);
});
