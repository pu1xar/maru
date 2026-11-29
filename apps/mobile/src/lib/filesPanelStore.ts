// The Files panel's state, one per session (DESIGN.md 6e): which file tabs are open, which tab shows (the
// file tree by default) and whether the panel is open. The rules are the web's (rightPanel.logic.ts,
// the same functions the web's panel runs); the app keeps the state in memory for the run, so going
// to another session and back brings its files back, as the web's per-session tabs do. The tree's
// open folders are kept per root the same way. React-free, so node tests run it.
import {
  EXPLORER_TAB,
  activateTab,
  closeTab,
  openTab,
  setTabKind,
  toggleFilesTab,
  type FileTarget,
  type FileTargetKind,
  type PanelState,
} from "../../../web/src/rightPanel.logic.ts";

export const EMPTY_PANEL: PanelState = { open: false, tabs: [], active: null };

/** Closing the shown file tab shows its neighbor, else the file tree (there is no Activity tab in the app). */
export function closeFileTab(state: PanelState, path: string): PanelState {
  return closeTab(state, path, EXPLORER_TAB);
}

export class FilesPanelStore {
  private states = new Map<string, PanelState>();
  private expansions = new Map<string, readonly string[]>();
  private listeners = new Set<() => void>();

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  get(sessionKey: string | null): PanelState {
    return (sessionKey !== null ? this.states.get(sessionKey) : undefined) ?? EMPTY_PANEL;
  }

  private update(sessionKey: string, next: (prev: PanelState) => PanelState): void {
    const prev = this.get(sessionKey);
    const state = next(prev);
    if (state === prev) return;
    if (state.tabs.length === 0 && !state.open) this.states.delete(sessionKey);
    else this.states.set(sessionKey, state);
    for (const l of [...this.listeners]) l();
  }

  openFile(sessionKey: string, target: FileTarget): void {
    this.update(sessionKey, (prev) => openTab(prev, target));
  }
  closeFile(sessionKey: string, path: string): void {
    this.update(sessionKey, (prev) => closeFileTab(prev, path));
  }
  activate(sessionKey: string, path: string): void {
    this.update(sessionKey, (prev) => activateTab(prev, path));
  }
  toggleFiles(sessionKey: string): void {
    this.update(sessionKey, toggleFilesTab);
  }
  setOpen(sessionKey: string, open: boolean): void {
    this.update(sessionKey, (prev) => (prev.open === open ? prev : { ...prev, open }));
  }
  setKind(sessionKey: string, path: string, kind: FileTargetKind): void {
    this.update(sessionKey, (prev) => setTabKind(prev, path, kind));
  }

  /** A session moved to another account (its key carries the account): its tabs go to the new key unless that has its own. */
  move(from: string, to: string): void {
    const state = this.states.get(from);
    if (!state) return;
    this.states.delete(from);
    if (!this.states.has(to)) this.states.set(to, state);
    for (const l of [...this.listeners]) l();
  }

  /** The folders of `root` that were open when the tree last closed (tree paths, "a/b"). */
  expandedFor(root: string): readonly string[] {
    return this.expansions.get(root) ?? [];
  }
  keepExpanded(root: string, paths: readonly string[]): void {
    if (paths.length === 0) this.expansions.delete(root);
    else this.expansions.set(root, [...paths]);
  }
}

export const filesPanel = new FilesPanelStore();
