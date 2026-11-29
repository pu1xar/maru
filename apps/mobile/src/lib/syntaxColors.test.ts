import { test } from "node:test";
import assert from "node:assert/strict";
import { SYNTAX_ROLES } from "../../../web/src/lib/syntaxTokens.ts";
import { syntaxStyles } from "./syntaxColors.ts";

/** WCAG relative luminance of `#rrggbb`. */
function luminance(hex: string): number {
  const channel = (i: number) => {
    const v = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

test("every role has a style in both schemes", () => {
  for (const light of [true, false]) {
    const styles = syntaxStyles(light);
    for (const role of SYNTAX_ROLES) assert.ok(Object.keys(styles[role]).length > 0, role);
  }
});

test("colors keep 4.5:1 on the surfaces they were tuned on (light grey, near-black)", () => {
  for (const role of SYNTAX_ROLES) {
    const light = syntaxStyles(true)[role].color;
    const dark = syntaxStyles(false)[role].color;
    if (light?.length === 7) assert.ok(contrast(light, "#f0f0f0") >= 4.5, `light ${role}`);
    if (dark?.length === 7) assert.ok(contrast(dark, "#1b1b1f") >= 4.5, `dark ${role}`);
  }
});

