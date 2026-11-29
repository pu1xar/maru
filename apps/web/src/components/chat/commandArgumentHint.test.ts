import { test } from "node:test";
import assert from "node:assert/strict";
import type { SessionCommand } from "@maru/shared";
import { argumentGuide, completeOption, parseArgumentHint } from "./commandArgumentHint.ts";

const HINTS: Record<string, string> = {
  loop: "[interval] [prompt]",
  color: "[red|blue|green|yellow|purple|orange|pink|cyan|default]",
  autocompact: "[auto|<tokens>]",
  advisor: "[fable|opus|sonnet|off]",
  "code-review": "[low|medium|high|xhigh|max|ultra] [--fix] [--comment] [<pr#>|<branch>|<path>] [--max-findings <n>|all]",
  batch: "<instruction>",
  compact: "<optional custom summarization instructions>",
  handoff: "What will the next session be used for?",
  "design:design-system": "[audit | document | extend] <component or system>",
  "humanize-korean:humanize": "[윤문할 텍스트 또는 파일 경로]",
  effort: "<low|medium|high|xhigh|max|auto|ultracode [on|off]>",
  mcp: "[reconnect|enable|disable [<server>|all]]",
  doctor: "[prompt-audit [<path>]]",
  config: "key=value",
  "auto-mode-setup":
    "[--request-id <uuid>] (--wizard posture=… scope=… depth=… --propose | --expect-sha256 <64-hex> --apply-file <path>)",
  fast: "[on|off]",
  clear: "[name]",
  none: "",
};

const commands: SessionCommand[] = Object.entries(HINTS).map(([name, argumentHint]) => ({
  name,
  sigil: "/",
  description: `${name} does it`,
  argumentHint,
  aliases: name === "clear" ? ["reset"] : [],
  source: "builtin",
}));

const texts = (hint: string) => parseArgumentHint(hint).map((p) => p.text);
const choices = (hint: string) => parseArgumentHint(hint).map((p) => p.choices);

test("a hint is cut into its bracket groups, angle groups, bare words and free text", () => {
  assert.deepEqual(texts("[interval] [prompt]"), ["[interval]", "[prompt]"]);
  assert.deepEqual(texts("<instruction>"), ["<instruction>"]);
  assert.deepEqual(texts("[audit | document | extend] <component or system>"), ["[audit | document | extend]", "<component or system>"]);
  assert.deepEqual(texts("[윤문할 텍스트 또는 파일 경로]"), ["[윤문할 텍스트 또는 파일 경로]"]);
  assert.deepEqual(texts("key=value"), ["key=value"]);
  assert.deepEqual(texts("[reconnect|enable|disable [<server>|all]]"), ["[reconnect|enable|disable [<server>|all]]"]);
  assert.deepEqual(texts("[--request-id <uuid>] (--wizard posture=… | --apply-file <path>)"), [
    "[--request-id <uuid>]",
    "(--wizard posture=… | --apply-file <path>)",
  ]);
  assert.deepEqual(texts(""), []);
  assert.deepEqual(texts("[broken"), ["[broken"]);
});

test("a free-text hint, a question or a sentence, is one part", () => {
  assert.deepEqual(texts("What will the next session be used for?"), ["What will the next session be used for?"]);
  assert.deepEqual(texts("What would you like to learn about?"), ["What would you like to learn about?"]);
});

test("literal choices come from the alternatives, never from placeholders", () => {
  assert.deepEqual(choices(HINTS.color as string), [["red", "blue", "green", "yellow", "purple", "orange", "pink", "cyan", "default"]]);
  assert.deepEqual(choices("[auto|<tokens>]"), [["auto"]]);
  assert.deepEqual(choices("[fable|opus|sonnet|off]"), [["fable", "opus", "sonnet", "off"]]);
  assert.deepEqual(choices("[audit | document | extend] <component or system>"), [["audit", "document", "extend"], []]);
  assert.deepEqual(choices("<low|medium|high|xhigh|max|auto|ultracode [on|off]>"), [["low", "medium", "high", "xhigh", "max", "auto", "ultracode"]]);
  assert.deepEqual(choices("[reconnect|enable|disable [<server>|all]]"), [["reconnect", "enable", "disable"]]);
  assert.deepEqual(choices("[prompt-audit [<path>]]"), [["prompt-audit"]]);
  assert.deepEqual(choices("[default|acceptEdits|plan|bypassPermissions]"), [["default", "acceptEdits", "plan", "bypassPermissions"]]);
  // a lone word in brackets names a placeholder
  assert.deepEqual(choices("[interval] [prompt]"), [[], []]);
  assert.deepEqual(choices("[name]"), [[]]);
  assert.deepEqual(choices("<instruction>"), [[]]);
  assert.deepEqual(choices("[윤문할 텍스트 또는 파일 경로]"), [[]]);
  assert.deepEqual(choices("What will the next session be used for?"), [[]]);
});

test("flags are parts of their own, with the value they take", () => {
  const parts = parseArgumentHint(HINTS["code-review"] as string);
  assert.deepEqual(
    parts.map((p) => p.flags.map((f) => f.name)),
    [[], ["--fix"], ["--comment"], [], ["--max-findings"]],
  );
  assert.deepEqual(parts[1]?.flags, [{ name: "--fix", takesValue: false, values: [] }]);
  assert.deepEqual(parts[4]?.flags, [{ name: "--max-findings", takesValue: true, values: ["all"] }]);
  assert.deepEqual(parts[4]?.choices, []);
  const setup = parseArgumentHint(HINTS["auto-mode-setup"] as string);
  assert.deepEqual(setup[0]?.flags, [{ name: "--request-id", takesValue: true, values: [] }]);
  assert.deepEqual(
    setup[1]?.flags.map((f) => [f.name, f.takesValue]),
    [["--wizard", false], ["--propose", false], ["--expect-sha256", true], ["--apply-file", true]],
  );
});

function at(text: string, caret = text.length) {
  return argumentGuide(commands, text, caret);
}

test("there is no guide until the message is a known `/name ` with a hint", () => {
  assert.equal(at("/loop"), null);
  assert.equal(at("/nope "), null);
  assert.equal(at("/none "), null);
  assert.equal(at("hello /loop "), null);
  assert.equal(argumentGuide(null, "/loop ", 6), null);
  assert.equal(at("/reset ")?.command, "/reset");
});

test("the part the caret is in follows the arguments typed", () => {
  assert.equal(at("/loop ")?.active, 0);
  assert.equal(at("/loop 5")?.active, 0);
  assert.equal(at("/loop 5m ")?.active, 1);
  assert.equal(at("/loop 5m run the tests")?.active, 1);
  assert.equal(at("/loop 5m ", 6)?.active, 0, "a caret back in the first word");
  assert.equal(at("/loop ", 3)?.active, null, "a caret still in the command name");
  assert.equal(at("/loop")?.active, undefined);
});

test("flags are matched by name and do not take a positional slot", () => {
  const review = (text: string) => at(`/code-review ${text}`);
  assert.equal(review("")?.active, 0);
  assert.equal(review("high ")?.active, 3);
  assert.equal(review("high --fix ")?.active, 3);
  assert.equal(review("--fix ")?.active, 0, "a flag first leaves the level next");
  assert.equal(review("high --fix 123 ")?.active, 3, "past the last positional part stays on it");
  assert.equal(review("high --max-findings ")?.active, 4, "the value of a flag that takes one");
  assert.equal(review("high --max-findings 5 ")?.active, 3);
  assert.equal(review("high --max-findings=5 ")?.active, 3);
});

test("a free-text hint keeps the caret on its one part however many words follow", () => {
  assert.equal(at("/handoff ")?.active, 0);
  assert.equal(at("/handoff review the diff and write it up")?.active, 0);
});

test("a part that lists literals offers them, filtered by the word typed", () => {
  const g = at("/color ");
  assert.deepEqual(g?.options, ["red", "blue", "green", "yellow", "purple", "orange", "pink", "cyan", "default"]);
  assert.equal(g?.optionKind, "value");
  assert.deepEqual(at("/color p")?.options, ["purple", "pink"]);
  assert.deepEqual(at("/color P")?.options, ["purple", "pink"]);
  assert.deepEqual(at("/color zz")?.options, []);
  assert.deepEqual(at("/color red")?.options, [], "a complete word needs no menu");
  assert.deepEqual(at("/color red ")?.options, [], "nothing after the one argument");
  assert.deepEqual(at("/autocompact ")?.options, ["auto"]);
  assert.deepEqual(at("/advisor ")?.options, ["fable", "opus", "sonnet", "off"]);
  assert.deepEqual(at("/advisor o")?.options, ["opus", "off"]);
  assert.deepEqual(at("/design:design-system ")?.options, ["audit", "document", "extend"]);
  assert.deepEqual(at("/design:design-system audit ")?.options, []);
  assert.deepEqual(at("/loop ")?.options, []);
  assert.deepEqual(at("/handoff ")?.options, []);
  assert.deepEqual(at("/fast ")?.options, ["on", "off"]);
  assert.deepEqual(at("/mcp enable ")?.options, []);
  assert.deepEqual(at("/doctor ")?.options, ["prompt-audit"]);
  assert.deepEqual(at("/effort ")?.options.slice(0, 2), ["low", "medium"]);
});

test("code-review lists its level first, then flags on `--`", () => {
  assert.deepEqual(at("/code-review ")?.options, ["low", "medium", "high", "xhigh", "max", "ultra"]);
  assert.deepEqual(at("/code-review h")?.options, ["high"]);
  assert.deepEqual(at("/code-review high ")?.options, []);
  const g = at("/code-review high --");
  assert.deepEqual(g?.options, ["--fix", "--comment", "--max-findings"]);
  assert.equal(g?.optionKind, "flag");
  assert.equal(g?.active, 1, "the part of the first flag listed");
  assert.deepEqual(at("/code-review high --c")?.options, ["--comment"]);
  assert.equal(at("/code-review high --c")?.active, 2);
  assert.deepEqual(at("/code-review high --fix --")?.options, ["--comment", "--max-findings"], "a flag already typed is not offered again");
  assert.deepEqual(at("/code-review high --fix")?.options, [], "a complete flag needs no menu");
  assert.deepEqual(at("/code-review high --max-findings ")?.options, ["all"]);
  assert.deepEqual(at("/code-review high --max-findings a")?.options, ["all"]);
  assert.deepEqual(at("/code-review high --max-findings 5")?.options, []);
  assert.deepEqual(at("/loop --")?.options, [], "a hint with no flags offers none");
});

test("completing a choice replaces the word under the caret and adds a space", () => {
  const g = at("/color p");
  assert.ok(g);
  assert.deepEqual(completeOption("/color p", g.replace, "purple"), { text: "/color purple ", caret: 14 });
  const mid = at("/color pu later", 9);
  assert.ok(mid);
  assert.deepEqual(completeOption("/color pu later", mid.replace, "purple"), { text: "/color purple later", caret: 14 });
  const empty = at("/color ");
  assert.ok(empty);
  assert.deepEqual(completeOption("/color ", empty.replace, "red"), { text: "/color red ", caret: 11 });
  const flag = at("/code-review high --m");
  assert.ok(flag);
  assert.deepEqual(completeOption("/code-review high --m", flag.replace, "--max-findings"), { text: "/code-review high --max-findings ", caret: 33 });
  // after a completion the next part is the caret's
  assert.equal(at("/code-review high --max-findings ")?.active, 4);
});
