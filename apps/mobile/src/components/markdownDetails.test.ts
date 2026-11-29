import { test } from "node:test";
import assert from "node:assert/strict";
import type { Tokens } from "marked";
import { groupDetails, isDirectImageSource, lexMarkdown, remoteImages, tableAsCsv, tableAsMarkdown, type DetailsToken } from "./markdownModel.ts";

const grouped = (text: string) => groupDetails(lexMarkdown(text));
const asDetails = (t: unknown) => t as DetailsToken;
const blocks = (list: { type: string }[]) => list.filter((t) => t.type !== "space");

test("a details block with blank lines becomes one token with its summary and markdown body", () => {
  const tokens = grouped("<details>\n<summary>More</summary>\n\nBody **text**\n\n</details>\n\nAfter");
  assert.deepEqual(blocks(tokens).map((t) => t.type), ["details", "paragraph"]);
  const d = asDetails(tokens[0]);
  assert.equal(d.summary, "More");
  assert.equal(d.open, false);
  assert.deepEqual(blocks(d.tokens).map((t) => t.type), ["paragraph"]);
});

test("the open attribute opens it, and a missing summary stays empty for the caller to name", () => {
  const d = asDetails(grouped("<details open>\n\ntext\n\n</details>")[0]);
  assert.equal(d.open, true);
  assert.equal(d.summary, "");
});

test("a block written in one html token and a nested one both group", () => {
  const one = asDetails(grouped("<details><summary>S</summary>inside</details>")[0]);
  assert.equal(one.type, "details");
  assert.equal(one.summary, "S");
  const nested = asDetails(grouped("<details>\n<summary>A</summary>\n\n<details>\n<summary>B</summary>\n\ninner\n\n</details>\n\nouter\n\n</details>")[0]);
  assert.equal(nested.summary, "A");
  assert.equal(nested.tokens.filter((t) => t.type === "details").length, 1);
  assert.equal(blocks(nested.tokens).filter((t) => t.type === "paragraph").length, 1);
});

test("an unclosed details runs to the end of the message", () => {
  const tokens = grouped("<details>\n<summary>S</summary>\n\none\n\ntwo");
  assert.equal(blocks(tokens).length, 1);
  assert.equal(blocks(asDetails(tokens[0]).tokens).length, 2);
});

test("markdown without details is untouched", () => {
  const tokens = lexMarkdown("# a\n\ntext");
  assert.deepEqual(groupDetails(tokens), tokens);
});

test("only addresses the web loads draw as pictures", () => {
  assert.equal(isDirectImageSource("https://a/b.png"), true);
  assert.equal(isDirectImageSource("//a/b.png"), true);
  assert.equal(isDirectImageSource("data:image/png;base64,AA"), true);
  assert.equal(isDirectImageSource("/home/me/a.png"), false);
  const para = lexMarkdown("![shot](//cdn/x.png) and ![local](./a.png)")[0] as Tokens.Paragraph;
  assert.deepEqual(remoteImages(para.tokens), [{ src: "https://cdn/x.png", alt: "shot" }]);
});

test("a table copies as markdown with its alignment and as CSV with quoted cells", () => {
  const table = lexMarkdown("| Name | Note |\n| :--- | ---: |\n| a | x, y |\n| b | \"q\" |")[0] as Tokens.Table;
  assert.equal(tableAsMarkdown(table), "| Name | Note |\n| --- | ---: |\n| a | x, y |\n| b | \"q\" |");
  assert.equal(tableAsCsv(table), 'Name,Note\na,"x, y"\nb,"""q"""');
});

test("a pipe inside a cell is escaped in the markdown copy", () => {
  const table = lexMarkdown("| a |\n| --- |\n| x \\| y |")[0] as Tokens.Table;
  assert.equal(tableAsMarkdown(table), "| a |\n| --- |\n| x \\| y |");
});
