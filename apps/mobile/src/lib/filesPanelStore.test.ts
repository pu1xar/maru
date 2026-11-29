import assert from "node:assert/strict";
import { test } from "node:test";
import { EXPLORER_TAB, shownPanelTab } from "../../../web/src/rightPanel.logic.ts";
import { FilesPanelStore, closeFileTab, EMPTY_PANEL } from "./filesPanelStore.ts";

test("opening a file opens the panel on a tab for it, normalized so a chat link and the tree are one tab", () => {
  const s = new FilesPanelStore();
  assert.deepEqual(s.get("a"), EMPTY_PANEL);
  s.openFile("a", { path: "/proj/./src/a.ts", line: 3 });
  s.openFile("a", { path: "/proj/src/a.ts", kind: "file" });
  const state = s.get("a");
  assert.equal(state.open, true);
  assert.equal(state.tabs.length, 1);
  assert.equal(state.active, "/proj/src/a.ts");
  assert.equal(state.tabs[0]!.kind, "file");
});

test("each session keeps its own panel", () => {
  const s = new FilesPanelStore();
  s.openFile("a", { path: "/x/1.md" });
  s.openFile("b", { path: "/y/2.md" });
  assert.equal(s.get("a").tabs[0]!.path, "/x/1.md");
  assert.equal(s.get("b").tabs[0]!.path, "/y/2.md");
  assert.deepEqual(s.get(null), EMPTY_PANEL);
  assert.deepEqual(s.get("c"), EMPTY_PANEL);
});

test("the Files button opens on the tree and closes while the tree shows; the tabs stay", () => {
  const s = new FilesPanelStore();
  s.toggleFiles("a");
  assert.equal(s.get("a").open, true);
  assert.equal(shownPanelTab(s.get("a")), "explorer");
  s.toggleFiles("a");
  assert.equal(s.get("a").open, false);
  s.openFile("a", { path: "/x/1.md" });
  s.setOpen("a", false);
  s.toggleFiles("a");
  assert.equal(s.get("a").active, EXPLORER_TAB, "a file showing is left for the tree");
  assert.equal(s.get("a").tabs.length, 1);
});

test("closing the shown tab shows its neighbor, else the tree, never the web's Activity tab", () => {
  let state = EMPTY_PANEL;
  const s = new FilesPanelStore();
  s.openFile("a", { path: "/x/1.md" });
  s.openFile("a", { path: "/x/2.md" });
  s.closeFile("a", "/x/2.md");
  assert.equal(s.get("a").active, "/x/1.md");
  s.closeFile("a", "/x/1.md");
  assert.equal(s.get("a").active, EXPLORER_TAB);
  assert.equal(shownPanelTab(s.get("a")), "explorer");
  state = closeFileTab(s.get("a"), "/not/open");
  assert.equal(state, s.get("a"), "closing a tab that is not open changes nothing");
});

test("a store with no tabs and a closed panel forgets the session, and a listener hears only real changes", () => {
  const s = new FilesPanelStore();
  let heard = 0;
  const off = s.subscribe(() => heard++);
  s.setOpen("a", false);
  assert.equal(heard, 0);
  s.setOpen("a", true);
  s.setOpen("a", true);
  assert.equal(heard, 1);
  s.setOpen("a", false);
  assert.equal(heard, 2);
  assert.equal(s.get("a"), EMPTY_PANEL);
  off();
  s.setOpen("a", true);
  assert.equal(heard, 2);
});

test("a session moved to another account takes its panel along unless the new key has its own", () => {
  const s = new FilesPanelStore();
  s.openFile("old", { path: "/x/1.md" });
  s.move("old", "new");
  assert.equal(s.get("new").tabs[0]!.path, "/x/1.md");
  assert.deepEqual(s.get("old"), EMPTY_PANEL);
  s.openFile("old2", { path: "/x/2.md" });
  s.move("old2", "new");
  assert.equal(s.get("new").tabs[0]!.path, "/x/1.md");
});

test("the tree's open folders are kept per root", () => {
  const s = new FilesPanelStore();
  assert.deepEqual(s.expandedFor("/proj"), []);
  s.keepExpanded("/proj", ["src", "src/lib"]);
  assert.deepEqual(s.expandedFor("/proj"), ["src", "src/lib"]);
  assert.deepEqual(s.expandedFor("/other"), []);
  s.keepExpanded("/proj", []);
  assert.deepEqual(s.expandedFor("/proj"), []);
});
