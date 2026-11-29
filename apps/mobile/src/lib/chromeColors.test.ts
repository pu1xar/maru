import { test } from "node:test";
import assert from "node:assert/strict";
import { themeColors } from "../../../../packages/shared/src/themeColors.ts";
import { chromeColorsFrom, contrast, darkChrome, destructiveFillFor, flatColor, lightChrome, readableOn, scaleAlpha } from "./chromeColors.ts";

test("scaleAlpha multiplies the opacity of a rgba and gives a #rrggbb that opacity", () => {
  assert.equal(scaleAlpha("rgba(255, 255, 255, 0.11)", 0.32), "rgba(255, 255, 255, 0.0352)");
  assert.equal(scaleAlpha("#000000", 0.6), "rgba(0, 0, 0, 0.6)");
});

test("a changed source color reaches the chrome colors", () => {
  assert.equal(chromeColorsFrom({ ...themeColors.dark, accent: "#123456" }, true).accent, "#123456");
});

test("a destructive button's white text reaches 4.5:1 in both themes (the dark error fill alone is 3.5:1)", () => {
  assert.ok(contrast(themeColors.dark.error, "#ffffff") < 4.5);
  assert.ok(contrast(darkChrome.destructiveFill, "#ffffff") >= 4.5);
  assert.ok(contrast(lightChrome.destructiveFill, "#ffffff") >= 4.5);
});

test("a checkbox outline and a switch's off track reach 3:1 on the canvas and on the field fill", () => {
  for (const [chrome, colors] of [[lightChrome, themeColors.light], [darkChrome, themeColors.dark]] as const) {
    assert.ok(contrast(chrome.controlBorder, colors.background) >= 3, chrome.controlBorder);
    assert.ok(contrast(chrome.controlBorder, chrome.inputFill, colors.background) >= 3, chrome.controlBorder);
  }
});

test("the mark on a custom color is the one that reads better on it", () => {
  assert.equal(readableOn("#ffffff"), "#18181b");
  assert.equal(readableOn("#f1f1f3"), "#18181b");
  assert.equal(readableOn("#0f0f0f"), "#ffffff");
  assert.equal(readableOn("#3568b2"), "#ffffff");
  // A color with alpha is read over the canvas it sits on.
  assert.equal(readableOn("rgba(255, 255, 255, 0.5)", "#000000"), "#18181b");
});

test("flatColor lays an alpha color over its surface", () => {
  assert.equal(flatColor("rgba(255, 255, 255, 0.5)", "#000000"), "#808080");
  assert.equal(flatColor("#123456", "#ffffff"), "#123456");
});

test("derived colors follow a retuned token", () => {
  assert.ok(contrast(destructiveFillFor("#ff0000"), "#ffffff") >= 4.5);
  assert.equal(destructiveFillFor("#7a0000"), "#7a0000");
});
