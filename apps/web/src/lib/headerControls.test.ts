import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  HEADER_BOX_CLASS,
  HEADER_CONTROL_GAP_PX,
  HEADER_CONTROL_PX,
  HEADER_GROUP_CLASS,
  HEADER_ICON_CLASS,
  HEADER_ICON_PX,
} from "./headerControls.logic.ts";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
const step = (px: number) => px / 4;

test("the Tailwind classes spell the pixel constants", () => {
  assert.ok(HEADER_BOX_CLASS.split(" ").includes(`size-${step(HEADER_CONTROL_PX)}`));
  assert.equal(HEADER_ICON_CLASS, `size-${step(HEADER_ICON_PX)}`);
  assert.ok(HEADER_GROUP_CLASS.split(" ").includes(`gap-${step(HEADER_CONTROL_GAP_PX)}`));
});

test("the chrome sizes of Button and Toggle are the same box", () => {
  const box = `h-${step(HEADER_CONTROL_PX)} min-w-${step(HEADER_CONTROL_PX)}`;
  const icon = `[&_svg:not([class*='size-'])]:${HEADER_ICON_CLASS}`;
  for (const file of ["../components/ui/button.tsx", "../components/ui/toggle.tsx"]) {
    const line = read(file).split("\n").find((l) => l.includes("chrome:"));
    assert.ok(line, `${file} has a chrome size`);
    assert.ok(line.includes(box), `${file} chrome box`);
    assert.ok(line.includes(icon), `${file} chrome glyph`);
  }
});

// Every header icon of a conversation takes the chrome size and the shared group; a size of its own
// (icon-xs, xs, sm) brings back a box that differs from its neighbours.
test("the conversation header's icons use the chrome size", () => {
  const files = [
    "../components/ThreadView.tsx",
    "../components/SessionDetail.tsx",
    "../components/split/SessionPane.tsx",
    "../components/split/PaneControls.tsx",
    "../components/files/RightPanel.tsx",
    "../LeanApp.tsx",
  ];
  for (const file of files) {
    const src = read(file);
    assert.ok(src.includes('size="chrome"'), `${file} uses the chrome size`);
    // ThreadView and SessionDetail also hold buttons of their empty and error states.
    if (!/ThreadView|SessionDetail/.test(file)) assert.ok(!/size="(icon-xs|xs|sm)"/.test(src), `${file} has no other button size`);
  }
  for (const file of ["../components/ThreadView.tsx", "../components/split/PaneControls.tsx", "../LeanApp.tsx", "../components/files/RightPanel.tsx"]) {
    assert.ok(read(file).includes("HEADER_GROUP_CLASS"), `${file} uses the shared group`);
  }
});

test("the Android header reads the same constants", () => {
  for (const file of ["../../../mobile/src/components/ScreenHeader.tsx", "../../../mobile/src/components/terminal/ViewModeToggle.tsx"]) {
    const src = read(file);
    assert.ok(src.includes("headerControls.logic"), `${file} imports the shared constants`);
    assert.ok(src.includes("HEADER_CONTROL_PX") && src.includes("HEADER_ICON_PX"), `${file} sizes from them`);
  }
});
