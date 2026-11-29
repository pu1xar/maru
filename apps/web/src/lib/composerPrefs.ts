// The composer's two settings of this browser (Settings, Chat): which key sends and what a message
// does while a Claude turn runs. localStorage under `maru_composer_*` as the other display
// preferences keep theirs (displayPrefs.ts, viewMode.ts); a value equal to its default is removed.
// The rule that reads them is lib/composerKeys.logic.ts.
import { useSyncExternalStore } from "react";

import {
  DEFAULT_COMPOSER_PREFS,
  SEND_SHORTCUT_KEY,
  WHILE_RUNNING_KEY,
  normalizeSendShortcut,
  normalizeWhileRunning,
  type ComposerPrefs,
} from "./composerKeys.logic.ts";

export * from "./composerKeys.logic.ts";

/** Whether the keys are named the Mac way (⌘, ⇧); the pure rules take it as an argument (the app bundles them without a DOM). */
export const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

function read(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? null : JSON.parse(raw);
  } catch {
    // Storage blocked or a value that is not JSON: the default applies.
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage blocked: the change holds for this page only.
  }
}

const listeners = new Set<() => void>();
let prefs: ComposerPrefs | null = null;

function notify(): void {
  for (const l of [...listeners]) l();
}

function readPrefs(): ComposerPrefs {
  return { sendShortcut: normalizeSendShortcut(read(SEND_SHORTCUT_KEY)), whileRunning: normalizeWhileRunning(read(WHILE_RUNNING_KEY)) };
}

function onStorage(event: StorageEvent): void {
  // Another tab of this browser changed a setting.
  if (event.key === null || event.key === SEND_SHORTCUT_KEY || event.key === WHILE_RUNNING_KEY) {
    prefs = readPrefs();
    notify();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

function snapshot(): ComposerPrefs {
  prefs ??= readPrefs();
  return prefs;
}

export function useComposerPrefs(): ComposerPrefs {
  return useSyncExternalStore(subscribe, snapshot);
}

export function setComposerPrefs(change: Partial<ComposerPrefs>): void {
  const next = { ...snapshot(), ...change };
  prefs = next;
  write(SEND_SHORTCUT_KEY, next.sendShortcut === DEFAULT_COMPOSER_PREFS.sendShortcut ? null : next.sendShortcut);
  write(WHILE_RUNNING_KEY, next.whileRunning === DEFAULT_COMPOSER_PREFS.whileRunning ? null : next.whileRunning);
  notify();
}
