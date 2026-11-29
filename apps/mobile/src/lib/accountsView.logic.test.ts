import { test } from "node:test";
import assert from "node:assert/strict";
import type { AccountsStatus } from "../../../../packages/shared/src/accounts.ts";
import { restartNote, usageRows } from "./accountsView.logic.ts";

const STATUS: AccountsStatus = {
  accounts: [
    { id: "claude", provider: "claude", dir: "/h/.claude", status: "signed-in", detected: true, pending: null },
    { id: "codex-w", provider: "codex", dir: "/h/.codex-w", status: "not-signed-in", detected: false, pending: "add" },
    { id: "old", provider: "claude", dir: "/h/.claude-old", status: "unknown", detected: false, pending: "remove" },
    { id: "nocli", provider: "codex", dir: "/h/.codex", status: "cli-missing", detected: false, pending: null },
  ],
  configFile: "/h/.config/maru/config.json",
  claudeUsage: false,
  claudeUsageRunning: false,
  codexUsage: false,
  codexUsageRunning: false,
  restartNeeded: true,
  configError: null,
};

test("the usage switches show as two rows with their state and the restart a change waits for", () => {
  const [claude, codex] = usageRows({ ...STATUS, claudeUsage: true, claudeUsageRunning: true, codexUsage: false, codexUsageRunning: true });
  assert.deepEqual([claude!.key, claude!.on, claude!.pending], ["claude", true, false]);
  assert.deepEqual([codex!.key, codex!.on, codex!.pending], ["codex", false, true]);
  assert.match(claude!.termsUrl ?? "", /^https:\/\//);
  assert.equal(codex!.termsUrl, null);
});

test("the restart line shows only when the server says so", () => {
  assert.ok(restartNote(STATUS));
  assert.match(restartNote({ ...STATUS, runMode: "pm2", runName: "maru" })?.description ?? "", /^Run "pm2 restart maru"/);
  assert.equal(restartNote({ ...STATUS, restartNeeded: false }), null);
});
