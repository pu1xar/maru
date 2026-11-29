import { test } from "node:test";
import assert from "node:assert/strict";
import { sessionHostAlertText, sessionHostNotice } from "./sessionHostNotice.logic.ts";

const host = (state: "up" | "down" | "draining", error: string | null = null, waitingFor: string[] = []) => ({ state, error, waitingFor });

test("hidden while up, unknown or offline", () => {
  assert.equal(sessionHostNotice(null, "open"), null);
  assert.equal(sessionHostNotice(host("up"), "open"), null);
  assert.equal(sessionHostNotice(host("down"), "offline"), null);
  assert.equal(sessionHostNotice(host("down"), "connecting"), null);
});

test("down names the error, with a fallback", () => {
  const n = sessionHostNotice(host("down", "ECONNREFUSED"), "open")!;
  assert.deepEqual(n.lines, ["ECONNREFUSED"]);
  assert.deepEqual(sessionHostNotice(host("down"), "open")!.lines, ["Unknown connection error"]);
});

test("draining lists what it waits on", () => {
  const n = sessionHostNotice(host("draining", null, ["a", "b"]), "open")!;
  assert.equal(sessionHostAlertText(n), `${n.detail}\nWaiting on\na\nb`);
  const none = sessionHostNotice(host("draining"), "open")!;
  assert.deepEqual(none.lines, ["Nothing waiting"]);
  assert.equal(none.linesHeading, null);
});
