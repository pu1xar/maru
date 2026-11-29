import assert from "node:assert/strict";
import { test } from "node:test";
import { fileGlyph, lightDark } from "./treeIcon.logic.ts";

test("light-dark values split into the theme's own color, a plain color is both", () => {
  assert.equal(lightDark("light-dark(#1a85d4, #69b1ff)", true), "#1a85d4");
  assert.equal(lightDark("light-dark(#1a85d4, #69b1ff)", false), "#69b1ff");
  assert.equal(lightDark("#123456", false), "#123456");
});

test("a file's glyph follows its kind", () => {
  assert.equal(fileGlyph("index.ts", true).glyph, "code");
  assert.equal(fileGlyph("README.md", true).glyph, "text");
  assert.equal(fileGlyph("a.json", true).glyph, "json");
  assert.equal(fileGlyph("photo.png", true).glyph, "image");
  assert.equal(fileGlyph("run.sh", true).glyph, "terminal");
  assert.equal(fileGlyph("data.zip", true).glyph, "archive");
  assert.equal(fileGlyph("notes", true).glyph, "file");
});

test("every color the glyphs take is a color a theme can draw", () => {
  for (const name of ["a.ts", "a.py", "Dockerfile", "a.yml", "a.svg", "a.csv", "a.sql", "a.unknown", "a.png", "a.go", "package.json"]) {
    for (const light of [true, false]) assert.match(fileGlyph(name, light).color, /^#[0-9a-f]{6}$/i, name);
  }
});
