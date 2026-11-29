import { test } from "node:test";
import assert from "node:assert/strict";
import { describeApk, describeRunning, describeServerUpdate, updateBusy } from "./settingsText.ts";

test("the button waits while a check or a download runs", () => {
  assert.equal(updateBusy({ status: "checking" }), true);
  assert.equal(updateBusy({ status: "downloading" }), true);
  assert.equal(updateBusy({ status: "idle" }), false);
  assert.equal(updateBusy({ status: "up-to-date" }), false);
});

test("the server's update reads as the web's Android app section writes it", () => {
  assert.equal(describeServerUpdate(null), "No OTA update");
  const text = describeServerUpdate({ id: "abcdef0123456789", runtimeVersion: "1234567890abcdef", createdAt: "2026-11-15T14:03:00", version: "0.1.9" });
  // "signed" comes before the time, as on the web.
  assert.match(text, /^0\.1\.9, signed .+, id abcdef01, runtime 1234567890ab$/);
});

test("the APK row names the version when there is one and the runtime", () => {
  assert.equal(describeApk("0.1.2", "abcdef0123456789"), "0.1.2, runtime abcdef012345");
  assert.equal(describeApk(null, "abcdef0123456789"), "runtime abcdef012345");
});

test("a part the app does not know is left out instead of shown as a dash", () => {
  assert.equal(describeApk("0.1.2", null), "0.1.2");
  assert.equal(describeApk(null, null), "Version not reported");
  assert.equal(describeApk("0.1.2", ""), "0.1.2");
});

test("the running line says where the JavaScript came from, or nothing", () => {
  assert.equal(describeRunning(true, undefined), "Running the bundle inside the APK");
  assert.equal(describeRunning(false, "0123456789abcdef"), "Running update 01234567");
  assert.equal(describeRunning(false, null), null);
  assert.equal(describeRunning(false, ""), null);
});
