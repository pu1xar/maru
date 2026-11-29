import { test } from "node:test";
import assert from "node:assert/strict";
import { Lexer } from "marked";
import { codeFileTarget, documentImages, inlineImages, linkFileTarget, messageFiles } from "./markdownFiles.ts";

const cwd = "/Users/me/repo";
const OUTSIDE = "/private/tmp/claude-501/-Users-me-work-a/3296a420/scratchpad/d-S7.png";

test("an inline code span that is a file under the folder becomes a chip with the file's name", () => {
  const files = messageFiles("see `src/a.ts` and `npm run build`", cwd);
  assert.deepEqual(files.forCode("src/a.ts"), { label: "a.ts", folder: false, path: "/Users/me/repo/src/a.ts", image: null, target: { path: "/Users/me/repo/src/a.ts", lookup: { lookup: "src/a.ts", root: cwd } } });
  assert.equal(files.forCode("npm run build"), null);
});

test("two files that share a name show their folders, and a line shows after the name", () => {
  const files = messageFiles("`src/a/index.ts` and `src/b/index.ts:12`", cwd);
  const a = files.forCode("src/a/index.ts");
  const b = files.forCode("src/b/index.ts:12");
  assert.ok(a && b);
  assert.match(a.label, /^index\.ts, .*a/);
  assert.match(b.label, /^index\.ts, .*b.*L12$/);
});

test("a link to a file is a chip and its words that are the file's own label fold into it; other links are not", () => {
  const files = messageFiles("[a.ts](/Users/me/repo/src/a.ts) [site](https://example.com)", cwd);
  assert.deepEqual(files.forLink("/Users/me/repo/src/a.ts"), { label: "a.ts", folder: false, path: "/Users/me/repo/src/a.ts", image: null, target: { path: "/Users/me/repo/src/a.ts" } });
  assert.equal(files.forLink("https://example.com"), null);
});

test("without a folder an absolute or home path is a chip and a relative one is not", () => {
  const files = messageFiles("`src/a.ts` `/x/y.ts` `~/p/z.ts`", undefined);
  assert.equal(files.forCode("src/a.ts"), null);
  assert.equal(files.forLink("/x/y.ts")?.label, "y.ts");
  assert.equal(files.forCode("~/p/z.ts")?.path, "~/p/z.ts");
});

test("a picture path outside the folder is a chip with a preview, a bitmap only", () => {
  const files = messageFiles(`\`${OUTSIDE}\` \`/tmp/v.svg\` \`/tmp/a.ts\``, cwd);
  assert.equal(files.forCode(OUTSIDE)?.image, OUTSIDE);
  assert.equal(files.forCode("/tmp/v.svg")?.image, null, "React Native's Image draws no SVG");
  assert.equal(files.forCode("/tmp/a.ts")?.image, null);
});

test("bare absolute paths in prose split the text around chips, with a Korean particle after the path", () => {
  const files = messageFiles(`그림은 ${OUTSIDE}를 보세요 그리고 /api/users.json 은 경로`, cwd);
  const parts = files.forText(`그림은 ${OUTSIDE}를 보세요 그리고 /api/users.json 은 경로`);
  assert.ok(parts);
  assert.equal(parts.length, 3);
  assert.deepEqual(parts[0], { text: "그림은 " });
  assert.equal("chip" in parts[1]! && parts[1].chip.image, OUTSIDE);
  assert.deepEqual(parts[2], { text: "를 보세요 그리고 /api/users.json 은 경로" });
  assert.equal(files.forText("경로 없음 /api/users.json"), null);
});

test("inlineImages lists a paragraph's pictures once each, from code, links and bare paths", () => {
  const second = "/private/tmp/x/second.png";
  const text = `a \`${OUTSIDE}\` b [shot](${second}) c ${OUTSIDE} d \`/tmp/a.ts\` e **${second}**`;
  const files = messageFiles(text, cwd);
  const paragraph = Lexer.lex(text, { gfm: true })[0] as { tokens: Parameters<typeof inlineImages>[0] };
  assert.deepEqual(inlineImages(paragraph.tokens, files), [
    { path: OUTSIDE, name: "d-S7.png" },
    { path: second, name: "second.png" },
  ]);
  // A find paints the code as typed, so that span names no picture.
  assert.deepEqual(inlineImages(paragraph.tokens, files, (t) => t.includes("d-S7")).map((i) => i.name), ["second.png"]);
});

test("a path inside a link's words that is not itself a file link is left as prose", () => {
  const text = `[see ${OUTSIDE}](https://example.com/page)`;
  const files = messageFiles(text, cwd);
  const paragraph = Lexer.lex(text, { gfm: true })[0] as { tokens: Parameters<typeof inlineImages>[0] };
  assert.deepEqual(inlineImages(paragraph.tokens, files), []);
});

test("an inline code span that is one path with spaces, Korean and commas is a chip; a command with spaces is not", () => {
  const name = "한글 파일 이름 예시 Track C 2,5,6,7.md";
  const path = `~/projects/notes/summaries/${name}`;
  const files = messageFiles(`see \`${path}\` and \`cat ~/a b.md\``, cwd);
  assert.deepEqual(files.forCode(path), {
    label: name,
    folder: false,
    path: `/Users/me/projects/notes/summaries/${name}`,
    image: null,
    target: { path: `/Users/me/projects/notes/summaries/${name}`, lookup: { lookup: path, root: cwd } },
  });
  assert.equal(files.forCode("cat ~/a b.md"), null);
  assert.equal(files.forCode("~/a b.md | wc -l"), null);
});

test("an authored image previews a relative bitmap under the folder, and a bare relative file link does not", () => {
  const files = messageFiles("![shot](docs/a.png) ![v](v.svg) ![r](https://example.com/r.png) [a.png](docs/a.png)", cwd);
  assert.deepEqual(files.forImage("docs/a.png"), { label: "a.png", folder: false, path: "/Users/me/repo/docs/a.png", image: "/Users/me/repo/docs/a.png", target: { path: "/Users/me/repo/docs/a.png", lookup: { lookup: "docs/a.png", root: cwd } } });
  assert.equal(files.forImage("v.svg")?.image, null, "svg is a chip only on the phone");
  assert.equal(files.forImage("https://example.com/r.png"), null);
  assert.equal(files.forLink("docs/a.png")?.image, null);
  assert.equal(files.forImage("../up/a%20b.png")?.image, "/Users/me/up/a b.png", "dot segments collapse and %20 decodes");
});

test("inlineImages lists the picture of an image token, also inside a link", () => {
  const text = "![a](docs/a.png) and [![b](docs/b.png)](https://example.com)";
  const files = messageFiles(text, cwd);
  const paragraph = Lexer.lex(text, { gfm: true })[0] as { tokens: Parameters<typeof inlineImages>[0] };
  assert.deepEqual(
    inlineImages(paragraph.tokens, files).map((i) => i.path),
    ["/Users/me/repo/docs/a.png", "/Users/me/repo/docs/b.png"],
  );
});

test("the terminal's code spans and links open the same targets the chips do, and a span that is no file opens nothing", () => {
  assert.deepEqual(codeFileTarget("src/a.ts:12", cwd), { path: "/Users/me/repo/src/a.ts", line: 12, lookup: { lookup: "src/a.ts", root: cwd } });
  assert.deepEqual(linkFileTarget("/Users/me/repo/src/b.ts#L3-L9", cwd), { path: "/Users/me/repo/src/b.ts", line: 3, endLine: 9 });
  assert.deepEqual(linkFileTarget("file:///Users/me/repo/docs/", cwd), { path: "/Users/me/repo/docs" });
  assert.equal(codeFileTarget("npm run build", cwd), null);
  assert.equal(linkFileTarget("https://example.com/a.ts", cwd), null);
  assert.equal(codeFileTarget("src/a.ts", undefined)?.lookup, undefined, "no folder, nothing to look in");
});

test("a document draws the pictures of its image tokens itself: documentImages lists them, inlineImages leaves them out", () => {
  const dir = "/Users/me/repo/docs";
  const text = "![shot](img/a.png) and `/tmp/b.png` and [![c](../c%20d.png)](https://example.com) ![r](https://example.com/r.png) ![v](v.svg)";
  const files = messageFiles(text, dir);
  const paragraph = Lexer.lex(text, { gfm: true })[0] as { tokens: Parameters<typeof inlineImages>[0] };
  const docs = documentImages(paragraph.tokens, files);
  assert.deepEqual(docs.map((d) => [d.path, d.name, d.alt]), [
    ["/Users/me/repo/docs/img/a.png", "a.png", "shot"],
    ["/Users/me/repo/c d.png", "c d.png", "c"],
  ]);
  assert.equal(docs[0]!.chip.label, "a.png", "the chip stands in when the picture cannot be read");
  assert.deepEqual(
    inlineImages(paragraph.tokens, files, () => false, false).map((i) => i.path),
    ["/tmp/b.png"],
    "a path in code still gets its chip preview",
  );
});

test("a chip's target is what the web's file link opens: the path, the line range, a folder without its slash, the lookup of a relative link", () => {
  const files = messageFiles("`src/a.ts:12` [r](/Users/me/repo/src/b.ts#L3-L9) `/Users/me/repo/docs/` `~/n.md` [x](lib/c.ts)", cwd);
  assert.deepEqual(files.forCode("src/a.ts:12")?.target, { path: "/Users/me/repo/src/a.ts", line: 12, lookup: { lookup: "src/a.ts", root: cwd } });
  assert.deepEqual(files.forLink("/Users/me/repo/src/b.ts#L3-L9")?.target, { path: "/Users/me/repo/src/b.ts", line: 3, endLine: 9 });
  assert.deepEqual(files.forCode("/Users/me/repo/docs/")?.target, { path: "/Users/me/repo/docs" });
  assert.equal(files.forCode("/Users/me/repo/docs/")?.folder, true);
  assert.deepEqual(files.forCode("~/n.md")?.target, { path: "/Users/me/n.md", lookup: { lookup: "~/n.md", root: cwd } });
  assert.deepEqual(files.forLink("lib/c.ts")?.target, { path: "/Users/me/repo/lib/c.ts", lookup: { lookup: "lib/c.ts", root: cwd } });
});
