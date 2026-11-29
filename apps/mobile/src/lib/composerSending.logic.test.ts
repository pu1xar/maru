import { test } from "node:test";
import assert from "node:assert/strict";
import { sendWaits, sendingAfter, sendingAfterList } from "./composerSending.logic.ts";

test("a send waits only when this server does not run the session yet", () => {
  assert.equal(sendWaits({ owner: "ui" }), false);
  assert.equal(sendWaits({ owner: "none" }), true);
  assert.equal(sendWaits({ owner: "terminal" }), true);
  assert.equal(sendWaits(null), false);
});

test("the wait ends on the session's own result or error, and on a new connection", () => {
  assert.equal(sendingAfter("claude:a:1", { type: "command.result", threadId: "claude:a:1" }), null);
  assert.equal(sendingAfter("claude:a:1", { type: "command.error", threadId: "claude:a:1" }), null);
  assert.equal(sendingAfter("claude:a:1", { type: "hello" }), null);
  // Another session's answer, or any other message, leaves it.
  assert.equal(sendingAfter("claude:a:1", { type: "command.result", threadId: "claude:a:2" }), "claude:a:1");
  assert.equal(sendingAfter("claude:a:1", { type: "command.error" }), "claude:a:1");
  assert.equal(sendingAfter("claude:a:1", { type: "session.pending", threadId: "claude:a:1" }), "claude:a:1");
  assert.equal(sendingAfter(null, { type: "hello" }), null);
});

test("the wait ends once the list shows this server's run", () => {
  assert.equal(sendingAfterList("claude:a:1", { owner: "ui" }), null);
  assert.equal(sendingAfterList("claude:a:1", { owner: "none" }), "claude:a:1");
  assert.equal(sendingAfterList("claude:a:1", undefined), "claude:a:1");
  assert.equal(sendingAfterList(null, { owner: "ui" }), null);
});
