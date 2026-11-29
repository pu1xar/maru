// The "reduce motion" setting as one shared value (web: `prefers-reduced-motion`, which index.css
// uses to stop the live-tool-shine, the live-activity-focus sweep, the terminal's term-blink and
// term-claude-shimmer). The phone reports it through AccessibilityInfo (its own file,
// lib/useReduceMotion.ts); this keeps the value and its listeners, one source subscription for any
// number of rows, and is React Native-free so a node test drives it with a fake source.

export interface MotionSource {
  /** The setting now. */
  read: () => Promise<boolean>;
  /** Calls `onChange` on every change; returns the stop function. */
  watch: (onChange: (enabled: boolean) => void) => () => void;
}

export interface MotionStore {
  get: () => boolean;
  subscribe: (listener: () => void) => () => void;
}

export function createMotionStore(source: MotionSource): MotionStore {
  let value = false;
  let stop: (() => void) | null = null;
  const listeners = new Set<() => void>();
  const set = (next: boolean) => {
    if (next === value) return;
    value = next;
    for (const listener of listeners) listener();
  };
  return {
    get: () => value,
    subscribe(listener) {
      listeners.add(listener);
      if (stop === null) {
        // A change that arrives before the first read wins over it.
        let changed = false;
        stop = source.watch((next) => {
          changed = true;
          set(next);
        });
        void source.read().then(
          (enabled) => {
            if (!changed) set(enabled);
          },
          () => undefined,
        );
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && stop !== null) {
          stop();
          stop = null;
        }
      };
    },
  };
}
