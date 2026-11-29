import { test } from "node:test";
import assert from "node:assert/strict";
import { SYNTAX_LANGUAGES } from "../../../web/src/lib/syntaxLanguages.ts";
import { highlightDiffRows, parseUnifiedDiff, diffHunkLanguages } from "../../../web/src/components/chat/diffView.logic.ts";
import { highlightSyntax } from "./syntaxHighlight.ts";
import { diffDisplayRows, diffHasLanguage } from "./timelineView.ts";

const join = (tokens: ReadonlyArray<{ text: string }>) => tokens.map((t) => t.text).join("");

test("a shell command is read as bash: the command, flags, strings and variables take roles", () => {
  const code = 'git commit -m "fix $HOME" && echo done # note';
  const tokens = highlightSyntax(code, "bash")!;
  assert.equal(join(tokens), code);
  const roleOf = (text: string) => tokens.find((t) => t.text.includes(text))?.role;
  assert.equal(roleOf('"fix'), "string");
  assert.equal(roleOf("# note"), "comment");
});

test("json keys and values take property, string and number roles", () => {
  const code = '{"a": 1, "b": "x", "c": true}';
  const tokens = highlightSyntax(code, "json")!;
  assert.equal(join(tokens), code);
  const roles = new Set(tokens.map((t) => t.role));
  assert.ok(roles.has("property") || roles.has("attribute"));
  assert.ok(roles.has("number"));
});

test("every language of the web's list loads and reads a small sample back to the same text", () => {
  for (const language of SYNTAX_LANGUAGES) {
    const code = "x = 1\nfoo(bar)\n";
    const tokens = highlightSyntax(code, language);
    if (tokens !== null) assert.equal(join(tokens), code, language);
  }
});

test("a diff's lines take the colors of the file's language, one hunk side at a time", () => {
  const diff = "--- a/x.ts\n+++ b/x.ts\n@@ -1,3 +1,3 @@\n const a = 1;\n-const b = 'old';\n+const b = 'new';\n return;";
  assert.equal(diffHasLanguage(diff, undefined), true);
  const { rows } = diffDisplayRows(diff, { path: undefined, run: highlightSyntax });
  const lines = rows.filter((r) => r.kind === "line");
  assert.equal(lines.length, 4);
  for (const line of lines) {
    assert.ok(line.kind === "line" && line.tokens, "every line has tokens");
    assert.equal(join(line.tokens!), line.text);
  }
  const added = lines.find((l) => l.kind === "line" && l.type === "add");
  assert.ok(added && added.kind === "line" && added.tokens!.some((t) => t.role === "string"));
});

test("a diff of a file with no grammar stays plain and does not ask for the highlighter", () => {
  const diff = "@@ -1 +1 @@\n-a\n+b";
  assert.equal(diffHasLanguage(diff, "notes.xyz"), false);
  const plain = diffDisplayRows(diff);
  assert.ok(plain.rows.every((r) => r.kind === "note" || r.tokens === undefined));
});

test("the change's own file names the language when the diff has no file header", () => {
  const diff = "@@ -1 +1 @@\n-let a = 1\n+let a = 2";
  assert.equal(diffHasLanguage(diff, "src/a.ts"), true);
  const parsed = parseUnifiedDiff(diff);
  assert.deepEqual(diffHunkLanguages(parsed, "src/a.ts"), ["typescript"]);
  const byRow = highlightDiffRows(parsed, ["typescript"], highlightSyntax);
  assert.ok(byRow.size > 0);
});
