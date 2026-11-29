// The phone's "While a turn is running" setting (Settings, Chat), kept in expo-secure-store under the
// web's key and JSON form (`maru_composer_while_running`, web lib/composerPrefs.ts). It decides what
// the send button does while a Claude turn runs: a tap follows it, a long press does the other one
// (web: the button's click and Cmd+Shift+Enter). The web's Send shortcut setting has no row here:
// a phone's soft keyboard types a line with Enter and React Native cannot take the key from a
// multiline field.
import * as SecureStore from "expo-secure-store";
import { useSyncExternalStore } from "react";
import {
  DEFAULT_COMPOSER_PREFS,
  WHILE_RUNNING_KEY,
  normalizeWhileRunning,
  type WhileRunning,
} from "../../../web/src/lib/composerKeys.logic.ts";

let current: WhileRunning = DEFAULT_COMPOSER_PREFS.whileRunning;
/** A choice made before the stored value arrived wins over it. */
let touched = false;
const listeners = new Set<() => void>();

function notify(): void {
  for (const l of [...listeners]) l();
}

// Read once when the app starts; until it arrives the default shows, and a key that cannot be read counts as not stored.
SecureStore.getItemAsync(WHILE_RUNNING_KEY).then(
  (raw) => {
    if (touched || raw === null) return;
    try {
      current = normalizeWhileRunning(JSON.parse(raw));
    } catch {
      current = DEFAULT_COMPOSER_PREFS.whileRunning;
    }
    notify();
  },
  () => undefined,
);

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useWhileRunning(): WhileRunning {
  return useSyncExternalStore(subscribe, () => current);
}

/** Sets the choice; a value equal to the default is removed, and a failed write holds for this launch only. */
export function setWhileRunning(value: WhileRunning): void {
  touched = true;
  current = value;
  (value === DEFAULT_COMPOSER_PREFS.whileRunning
    ? SecureStore.deleteItemAsync(WHILE_RUNNING_KEY)
    : SecureStore.setItemAsync(WHILE_RUNNING_KEY, JSON.stringify(value))
  ).catch(() => undefined);
  notify();
}
