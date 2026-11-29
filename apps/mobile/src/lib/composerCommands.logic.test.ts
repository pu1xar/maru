import { test } from "node:test";
import assert from "node:assert/strict";
import type { SessionCommand } from "@maru/shared";
import { argumentGuide, commandTap, completeOption, menuIsLoading, nameMatchLength, oneLine, searchSlashCommands, slashQuery, unsupportedReason } from "./composerCommands.logic.ts";

function cmd(name: string, more: Partial<SessionCommand> = {}): SessionCommand {
  return { name, sigil: "/", description: `${name} does it`, argumentHint: "", aliases: [], source: "builtin", ...more };
}

test("a tap on a command maru handles goes through the intercept, any other puts its name in", () => {
  assert.deepEqual(commandTap(cmd("model", { handling: { kind: "picker", picker: "model" } })), { kind: "intercept", text: "/model" });
  assert.deepEqual(commandTap(cmd("theme", { handling: { kind: "unsupported", reason: "Not supported in maru" } })), { kind: "intercept", text: "/theme" });
  assert.deepEqual(commandTap(cmd("compact")), { kind: "text", text: "/compact " });
  assert.deepEqual(commandTap(cmd("humanize-korean:humanize", { argumentHint: "<text>", source: "custom" })), { kind: "text", text: "/humanize-korean:humanize " });
  // A Codex skill keeps its sigil and is never intercepted.
  assert.deepEqual(commandTap(cmd("caveman", { sigil: "$" })), { kind: "text", text: "$caveman " });
});

test("only an unsupported command is dimmed, with its reason", () => {
  assert.equal(unsupportedReason(cmd("theme", { handling: { kind: "unsupported", reason: "Not supported in maru: a terminal setting" } })), "Not supported in maru: a terminal setting");
  assert.equal(unsupportedReason(cmd("model", { handling: { kind: "picker", picker: "model" } })), null);
  assert.equal(unsupportedReason(cmd("compact")), null);
});

test("the menu follows a lone /word and ranks names before descriptions", () => {
  assert.equal(slashQuery("/mod"), "mod");
  assert.equal(slashQuery("/"), "");
  assert.equal(slashQuery("/model x"), null);
  assert.equal(slashQuery("hello"), null);
  const list = [cmd("compact"), cmd("model"), cmd("modes", { description: "other" })];
  assert.deepEqual(searchSlashCommands(list, "mod").map((c) => c.name), ["model", "modes"]);
  assert.equal(searchSlashCommands(list, "").length, 3);
});

test("the menu is loading only while the list is missing and nothing failed", () => {
  assert.equal(menuIsLoading({ commands: null, loading: false, error: null }), true);
  assert.equal(menuIsLoading({ commands: [], loading: false, error: null }), false);
  assert.equal(menuIsLoading({ commands: null, loading: false, error: "x" }), false);
});

test("the terminal menu bolds the prefix the query matches and keeps a description on one line", () => {
  assert.equal(nameMatchLength("compact", "com"), 3);
  assert.equal(nameMatchLength("compact", "COM"), 3);
  assert.equal(nameMatchLength("compact", "pac"), 0);
  assert.equal(nameMatchLength("compact", ""), 0);
  assert.equal(oneLine("Clear the\n  conversation\thistory "), "Clear the conversation history");
});

test("the argument guide offers the matching option and completes it", () => {
  const color = cmd("color", { argumentHint: "[red|blue|green]" });
  const guide = argumentGuide([color], "/color b", 8);
  assert.ok(guide);
  assert.deepEqual(guide.options, ["blue"]);
  assert.equal(guide.active, 0);
  assert.deepEqual(completeOption("/color b", guide.replace, "blue"), { text: "/color blue ", caret: 12 });
});
