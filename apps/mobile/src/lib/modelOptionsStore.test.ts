import { test } from "node:test";
import assert from "node:assert/strict";
import type { ModelOption, SessionCommand } from "@maru/shared";
import { createCommandsStore } from "./sessionCommandsStore.ts";
import { createModelOptionsStore } from "./modelOptionsStore.ts";

const option = (label: string): ModelOption => ({ value: "x", resolved: null, label, description: "", efforts: [], defaultEffort: null, isDefault: false });

test("the model list is read once per account and kept for every session of it", async () => {
  let reads = 0;
  const s = createModelOptionsStore(async () => {
    reads += 1;
    return [option("GPT-6-Astra")];
  });
  assert.equal(s.stored("codex:main:a"), null);
  await s.ensure("codex:main:a");
  await s.ensure("codex:main:b");
  assert.equal(reads, 1);
  assert.equal(s.stored("codex:main:zzz")?.[0]?.label, "GPT-6-Astra");
  // Another account has its own list.
  assert.equal(s.stored("codex:other:a"), null);
});

test("a failed read is tried again, and a picker's answer replaces the list and tells the listeners", async () => {
  let fail = true;
  const s = createModelOptionsStore(async () => {
    if (fail) throw new Error("down");
    return [option("A")];
  });
  let heard = 0;
  s.subscribe(() => (heard += 1));
  await s.ensure("codex:main:a");
  assert.equal(s.stored("codex:main:a"), null);
  fail = false;
  await s.ensure("codex:main:a");
  assert.equal(s.stored("codex:main:a")?.[0]?.label, "A");
  s.store("codex:main:a", [option("B")]);
  assert.equal(s.stored("codex:main:a")?.[0]?.label, "B");
  assert.equal(heard, 2);
});

test("the command list keeps the last list while it is read again, and across a failure", async () => {
  const names = (list: readonly SessionCommand[] | null) => list?.map((c) => c.name);
  const mk = (name: string) => ({ name, sigil: "/", description: "", argumentHint: "", aliases: [], source: "builtin" }) as SessionCommand;
  let next: Promise<SessionCommand[]> = Promise.resolve([mk("a")]);
  const s = createCommandsStore(() => next);
  assert.deepEqual(s.state("k"), { commands: null, loading: false, error: null });
  await s.load("k");
  assert.deepEqual(names(s.state("k").commands), ["a"]);
  let release: (v: SessionCommand[]) => void = () => {};
  next = new Promise((r) => (release = r));
  const running = s.load("k");
  // Joined, not started twice; the list read last shows meanwhile.
  assert.equal(s.load("k"), running);
  assert.equal(s.state("k").loading, true);
  assert.deepEqual(names(s.state("k").commands), ["a"]);
  release([mk("b")]);
  await running;
  assert.deepEqual(names(s.state("k").commands), ["b"]);
  next = Promise.reject(new Error("HTTP 503"));
  await s.load("k");
  assert.equal(s.state("k").error, "HTTP 503");
  assert.deepEqual(names(s.state("k").commands), ["b"]);
});
