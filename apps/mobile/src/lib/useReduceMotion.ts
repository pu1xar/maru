// Whether the phone asks for less motion (Settings, Accessibility, Remove animations), live: the
// value is read once and follows `reduceMotionChanged`. The web's rule for it is
// `prefers-reduced-motion: reduce` in index.css: the live shimmer, the terminal's blink and its
// verb shimmer stop, and the label stays in its plain color.
import { useSyncExternalStore } from "react";
import { AccessibilityInfo } from "react-native";
import { createMotionStore } from "./reduceMotion.logic.ts";

const store = createMotionStore({
  read: () => AccessibilityInfo.isReduceMotionEnabled(),
  watch: (onChange) => {
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", onChange);
    return () => subscription.remove();
  },
});

export function useReduceMotion(): boolean {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
