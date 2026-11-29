import { test } from "node:test";
import assert from "node:assert/strict";
import { describeDesktopUpdate } from "./desktopBridge.ts";

test("desktop update line: the percentage while downloading", () => {
  const v = "0.1.90";
  assert.equal(describeDesktopUpdate({ status: "downloading", version: "0.1.95", received: 33, total: 100 }, v), "Downloading maru 0.1.95 33%");
  assert.equal(describeDesktopUpdate({ status: "downloading", version: "0.1.95", received: 0, total: 0 }, v), "Downloading maru 0.1.95 0%");
});
