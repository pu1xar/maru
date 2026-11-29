// Right panel state for one session (DESIGN.md 6e): which file tabs are open, which tab shows (the
// file explorer by default), and whether the panel is open. Kept per session in localStorage, like
// T3's per-thread tabs (web/rightPanelStore.ts), so coming back to a session brings its files back.
import { createContext, use, useState } from "react";

import {
  AGENTS_TAB,
  activateTab,
  closeTab,
  openTab,
  setTabKind,
  toggleFilesTab,
  type FileTarget,
  type FileTargetKind,
  type PanelState,
} from "./rightPanel.logic.ts";

export * from "./rightPanel.logic.ts";

const EMPTY: PanelState = { open: false, tabs: [], active: null };

function storageKey(sessionKey: string): string {
  return `maru_right_panel:${sessionKey}`;
}

function isPanelState(v: unknown): v is PanelState {
  if (!v || typeof v !== "object") return false;
  const s = v as Partial<PanelState>;
  return (
    typeof s.open === "boolean" &&
    Array.isArray(s.tabs) &&
    s.tabs.every((t) => t && typeof t === "object" && typeof (t as FileTarget).path === "string") &&
    (s.active === null || typeof s.active === "string") &&
    (s.lastFile === undefined || s.lastFile === null || typeof s.lastFile === "string")
  );
}

function load(sessionKey: string): PanelState {
  try {
    const raw = window.localStorage.getItem(storageKey(sessionKey));
    if (!raw) return EMPTY;
    const parsed: unknown = JSON.parse(raw);
    return isPanelState(parsed) ? parsed : EMPTY;
  } catch {
    return EMPTY;
  }
}

function save(sessionKey: string, state: PanelState): void {
  try {
    if (state.tabs.length === 0 && !state.open) window.localStorage.removeItem(storageKey(sessionKey));
    else window.localStorage.setItem(storageKey(sessionKey), JSON.stringify(state));
  } catch {
    // Private windows and full storage keep the panel for this page only.
  }
}

/**
 * A session moved to another account (its key carries the account): its tabs and open state go to
 * the new key, unless that key has its own. Read when the new key's view mounts.
 */
export function moveRightPanel(from: string, to: string): void {
  try {
    const raw = window.localStorage.getItem(storageKey(from));
    if (raw === null) return;
    window.localStorage.removeItem(storageKey(from));
    if (window.localStorage.getItem(storageKey(to)) === null) window.localStorage.setItem(storageKey(to), raw);
  } catch {
    // Storage blocked: the panel state lived in the old view only.
  }
}

export function useRightPanel(sessionKey: string) {
  const [state, setState] = useState(() => load(sessionKey));
  const update = (next: (prev: PanelState) => PanelState) =>
    setState((prev) => {
      const s = next(prev);
      if (s !== prev) save(sessionKey, s);
      return s;
    });
  return {
    state,
    openFile: (target: FileTarget) => update((prev) => openTab(prev, target)),
    closeFile: (path: string) => update((prev) => closeTab(prev, path)),
    activate: (path: string) => update((prev) => activateTab(prev, path)),
    showAgents: () =>
      update((prev) => (prev.open && prev.active === AGENTS_TAB ? prev : { ...prev, open: true, active: AGENTS_TAB })),
    toggleFiles: () => update(toggleFilesTab),
    setOpen: (open: boolean) => update((prev) => (prev.open === open ? prev : { ...prev, open })),
    setKind: (path: string, kind: FileTargetKind) => update((prev) => setTabKind(prev, path, kind)),
  };
}

// Inline layout (DESIGN.md 6e), after T3's hooks/usePreviewPanelInlineSize.ts: the panel is
// 360px up to 70% of the viewport, and the conversation beside it keeps 360px.
export const PANEL_MIN_WIDTH = 360;
export const PANEL_DEFAULT_WIDTH = 540;
const PANEL_MAX_VIEWPORT_FRACTION = 0.7;
export const CONVERSATION_MIN_WIDTH = 360;
/** T3's RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY: from this viewport width the panel can sit inline. */
export const INLINE_MIN_VIEWPORT = 981;

/**
 * The widest the inline panel may be. `rowWidth` is the row the panel shares with the
 * conversation, null before it is measured. Never below the panel's minimum.
 */
export function panelMaxWidth(viewportWidth: number, rowWidth: number | null): number {
  const fractionCap = Math.floor(viewportWidth * PANEL_MAX_VIEWPORT_FRACTION);
  const rowCap = rowWidth === null ? Infinity : Math.floor(rowWidth) - CONVERSATION_MIN_WIDTH;
  return Math.max(PANEL_MIN_WIDTH, Math.min(fractionCap, rowCap));
}

/** Inline when the viewport is wide enough and the row holds both minimums; a sheet otherwise. */
export function panelFitsInline(viewportWidth: number, rowWidth: number | null): boolean {
  return (
    viewportWidth >= INLINE_MIN_VIEWPORT &&
    (rowWidth === null || Math.floor(rowWidth) >= PANEL_MIN_WIDTH + CONVERSATION_MIN_WIDTH)
  );
}

/** The width the panel shows: the chosen width, within the minimum and the current cap. */
export function panelShownWidth(chosen: number, maxWidth: number): number {
  return Math.min(Math.max(chosen, PANEL_MIN_WIDTH), maxWidth);
}

/** How a file chip in the conversation opens its file. null outside a session view. */
export const FileOpenContext = createContext<((target: FileTarget) => void) | null>(null);

export function useFileOpen(): ((target: FileTarget) => void) | null {
  return use(FileOpenContext);
}
