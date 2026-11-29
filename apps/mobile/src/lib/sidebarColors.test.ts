import { test } from "node:test";
import assert from "node:assert/strict";
import { themeColors } from "../../../../packages/shared/src/themeColors.ts";
import { darkSidebar, lightSidebar, sidebarColorsFrom } from "./sidebarColors.ts";

test("a changed source color reaches the drawer colors", () => {
  const changed = sidebarColorsFrom({ ...themeColors.dark, sidebar: "#123456" }, true);
  assert.equal(changed.bg, "#123456");
});

test("every drawer color is one React Native takes", () => {
  for (const colors of [darkSidebar, lightSidebar]) {
    const values = [colors.bg, colors.rowActive, colors.rowActiveRing, colors.rowHover, colors.rowSelected, colors.focusRing, colors.icon, colors.menuText, colors.checkedItem, colors.info, colors.warning, colors.error, colors.errorForeground, colors.pill.bg, colors.pill.fg, colors.track, colors.warningTrack];
    for (const b of Object.values(colors.badge)) values.push(b.bg, b.fg);
    for (const v of values) {
      if (v === null) continue;
      assert.match(v, /^(#[0-9a-f]{6}|rgba\(\d+, ?\d+, ?\d+, ?[\d.]+\))$/);
    }
  }
});
