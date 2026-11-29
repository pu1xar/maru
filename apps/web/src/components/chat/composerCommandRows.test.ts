import { test } from "node:test";
import assert from "node:assert/strict";
import type { SessionCommand } from "@maru/shared";
import { commandRow } from "./composerCommandRows.ts";

const base: SessionCommand = { name: "loop", sigil: "/", description: "Run a prompt on a loop", argumentHint: "[interval] [prompt]", aliases: [], source: "builtin" };

test("a command row keeps its sigil, hint and the reason maru cannot run it", () => {
  assert.deepEqual(commandRow(base), {
    key: "/loop",
    name: "/loop",
    hint: "[interval] [prompt]",
    description: "Run a prompt on a loop",
    skill: false,
    unsupported: null,
  });
  assert.equal(commandRow({ ...base, sigil: "$", name: "deploy" }).skill, true);
  assert.equal(commandRow({ ...base, handling: { kind: "unsupported", reason: "Not supported in maru" } }).unsupported, "Not supported in maru");
});
