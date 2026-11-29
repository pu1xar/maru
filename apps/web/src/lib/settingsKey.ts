// The Settings shortcut (DESIGN.md 6g): ⌘, on a Mac and Ctrl+, elsewhere, the key every Mac app
// and VS Code give to Settings. `code` is read, not `key`, like the terminal and pane keys (a Korean
// input source changes `key`).
//
// No other key of the page uses a comma (paneKeys.ts, shellKeys.ts). The desktop app owns the key
// through its menu's "Settings..." accelerator (apps/desktop/src/menu.ts), which takes it before
// the page sees it, so the page leaves it to the menu when the bridge is there (it would push a
// second history entry). In a browser the page takes it; a browser that keeps ⌘, for its own
// preferences (Chrome, Firefox on a Mac) never delivers it to the page.
import { useEffect } from "react";

import { desktopBridge } from "./desktopBridge.ts";
import { openSettings } from "./settingsRoute.ts";
import type { KeyLike } from "./paneKeys.ts";

export function isSettingsKey(event: KeyLike, isMac: boolean): boolean {
  if (event.repeat || event.isComposing || event.code !== "Comma" || event.altKey || event.shiftKey) return false;
  return isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
}

const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

/** Opens Settings on its last tab from any screen. */
export function useSettingsKey(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      // AltGr is reported as Ctrl+Alt on Windows: a character typed with it is not a shortcut.
      if (!IS_MAC && event.getModifierState("AltGraph")) return;
      if (!isSettingsKey(event, IS_MAC)) return;
      if (desktopBridge()) return;
      event.preventDefault();
      event.stopPropagation();
      openSettings();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);
}
