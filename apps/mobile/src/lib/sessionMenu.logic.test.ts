import assert from "node:assert/strict";
import { test } from "node:test";
import type { AccountInfo, DeletePreviewItem, Project, SessionSummary } from "@maru/shared";
import {
  candidateFacts,
  deletePreviewText,
  groupChoices,
  sessionMenuState,
} from "./sessionMenu.logic.ts";

const session = (over: Partial<SessionSummary> = {}): SessionSummary =>
  ({ key: "claude:claude-a:s1", provider: "claude", account: "claude-a", id: "s1", cwd: "/w", status: "closed", updatedAt: 0, projectId: null, pinPosition: null, archivedAt: null, ...over }) as SessionSummary;
const project = (id: string, sortOrder: number): Project => ({ id, name: id, sortOrder, createdAt: sortOrder }) as Project;
const account = (id: string, provider: "claude" | "codex"): AccountInfo => ({ id, provider }) as AccountInfo;

test("the session menu's state: pin, archive, current Group, other accounts of the provider, Claude-only folder change", () => {
  const projects = [project("p1", 0)];
  const accounts = [account("claude-a", "claude"), account("claude-b", "claude"), account("codex-a", "codex")];
  const plain = sessionMenuState(session(), projects, accounts);
  assert.deepEqual({ ...plain, otherAccounts: plain.otherAccounts.map((a) => a.id) }, { archived: false, pinned: false, currentGroup: null, otherAccounts: ["claude-b"], canRehome: true });
  const pinned = sessionMenuState(session({ pinPosition: 0, projectId: "p1" }), projects, accounts);
  assert.equal(pinned.pinned, true);
  assert.equal(pinned.currentGroup, "p1");
  assert.equal(sessionMenuState(session({ archivedAt: 5 }), projects, accounts).archived, true);
  // A Group the list does not know counts as Unsorted.
  assert.equal(sessionMenuState(session({ projectId: "gone" }), projects, accounts).currentGroup, null);
  const codex = sessionMenuState(session({ provider: "codex", account: "codex-a" }), projects, accounts);
  assert.equal(codex.canRehome, false);
  assert.deepEqual(codex.otherAccounts, []);
});

test("the Groups to move to are in display order", () => {
  assert.deepEqual(groupChoices([project("b", 2), project("a", 1)]).map((p) => p.id), ["a", "b"]);
});

const item = (over: Partial<DeletePreviewItem>): DeletePreviewItem => ({ provider: "claude", account: "claude-a", id: "s1", sizeBytes: null, outcome: null, threads: 1, problem: null, ...over });

test("the delete line says where it goes from the server's preview, and why when it cannot", () => {
  assert.equal(deletePreviewText(null, null), "Checking where it goes");
  assert.match(deletePreviewText(item({ outcome: "trash", sizeBytes: 3 * 1048576 }), null), /^Moves to Trash, /);
  assert.match(deletePreviewText(item({ outcome: "purge", sizeBytes: 100 }), null), /^Permanently deleted right away, .*This cannot be undone$/);
  assert.match(deletePreviewText(null, "offline"), /^Could not check where it goes: offline\. Over .* goes to Trash, otherwise it is permanently deleted right away$/);
  assert.equal(deletePreviewText(item({ problem: "locked" }), null), "locked");
});

test("the candidates' lines", () => {
  const now = 10 * 60_000;
  assert.match(candidateFacts(session({ updatedAt: 0 }), now), /, claude-a$/);
  assert.match(candidateFacts(session({ updatedAt: 0, status: "running" }), now), /, claude-a, Running$/);
});
