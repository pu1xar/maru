// The right panel's state rules as pure functions (DESIGN.md 6e): which file tabs are open, which
// tab shows and what each action does to them. React-free, so the web's panel (rightPanel.ts keeps
// it per session in localStorage) and the Android app's Files panel (lib/filesPanel.ts, in memory)
// run the same rules.
import type { FileLookup } from "@maru/shared";

import { normalizeFilePath } from "./components/files/fileTree.ts";

export interface FileTarget {
  /** Absolute path (or `~/...`); a folder path has no trailing slash. */
  path: string;
  line?: number;
  endLine?: number;
  /** For a relative link: where to look when `path` is missing. */
  lookup?: FileLookup;
  /** What the path turned out to be once read; the tab's icon follows it. */
  kind?: FileTargetKind;
}

export type FileTargetKind = "file" | "directory";

export interface PanelState {
  open: boolean;
  tabs: FileTarget[];
  /** The path of the file tab that shows, EXPLORER_TAB or AGENTS_TAB; null shows the explorer. */
  active: string | null;
  /** The file tab shown last. The explorer marks its row while the explorer itself shows. */
  lastFile?: string | null;
}

/** The fixed first tab: the session folder's file tree. It shows when nothing else was chosen. */
export const EXPLORER_TAB = "@files";

/** The fixed second tab: the session's subagents and workflows. */
export const AGENTS_TAB = "@agents";

/**
 * Opening a path that is already a tab shows it and moves its highlighted lines. The tab keeps
 * the kind it was read as unless the new target says otherwise. Paths are normalized first, so a
 * chat link's `/proj/./a.ts` and the explorer's `/proj/a.ts` are one tab.
 */
export function openTab(state: PanelState, opened: FileTarget): PanelState {
  const target = { ...opened, path: normalizeFilePath(opened.path) };
  const exists = state.tabs.some((t) => t.path === target.path);
  const tabs = exists
    ? state.tabs.map((t) => (t.path !== target.path ? t : target.kind || !t.kind ? target : { ...target, kind: t.kind }))
    : [...state.tabs, target];
  return { open: true, tabs, active: target.path, lastFile: target.path };
}

/** Shows a tab: a file tab's path, EXPLORER_TAB or AGENTS_TAB. A file tab becomes the last file. */
export function activateTab(state: PanelState, active: string): PanelState {
  const isFile = state.tabs.some((t) => t.path === active);
  if (state.active === active && (!isFile || state.lastFile === active)) return state;
  return isFile ? { ...state, active, lastFile: active } : { ...state, active };
}

/** What the panel shows: the explorer, the agents tab, or a file tab. */
export function shownPanelTab(state: PanelState): "explorer" | "agents" | FileTarget {
  if (state.active === AGENTS_TAB) return "agents";
  return state.tabs.find((t) => t.path === state.active) ?? "explorer";
}

/** Whether the panel is open on the explorer (the Files tab), the state the header's Files button shows as pressed. */
export function filesShown(state: PanelState): boolean {
  return state.open && shownPanelTab(state) === "explorer";
}

/** The header's Files button: closes the panel while the Files tab shows, otherwise opens it on that tab. */
export function toggleFilesTab(state: PanelState): PanelState {
  return filesShown(state) ? { ...state, open: false } : { ...state, open: true, active: EXPLORER_TAB };
}

/** The file tab the explorer marks: the shown one, else the one shown last. */
export function currentFileTab(state: PanelState): FileTarget | null {
  return (
    state.tabs.find((t) => t.path === state.active) ??
    (state.lastFile ? state.tabs.find((t) => t.path === state.lastFile) : undefined) ??
    null
  );
}

/** Records what a tab's path is, once read. Unchanged state when it already says so. */
export function setTabKind(state: PanelState, path: string, kind: FileTargetKind): PanelState {
  if (!state.tabs.some((t) => t.path === path && t.kind !== kind)) return state;
  return { ...state, tabs: state.tabs.map((t) => (t.path === path ? { ...t, kind } : t)) };
}

/**
 * Closing the shown tab shows its right neighbor, else its left one, else the agents tab: T3's
 * closeSurface over the whole strip, where the agents tab sits left of the file tabs. A caller
 * without an agents tab names the tab to fall back to.
 */
export function closeTab(state: PanelState, path: string, fallback: string = AGENTS_TAB): PanelState {
  const i = state.tabs.findIndex((t) => t.path === path);
  if (i < 0) return state;
  const tabs = state.tabs.filter((t) => t.path !== path);
  const active =
    state.active !== path ? state.active : (tabs[i]?.path ?? tabs[i - 1]?.path ?? fallback);
  const lastFile =
    state.lastFile !== path ? (state.lastFile ?? null) : tabs.some((t) => t.path === active) ? active : null;
  return { open: state.open, tabs, active, lastFile };
}
