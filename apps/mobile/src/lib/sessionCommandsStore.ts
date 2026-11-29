// The `/` menu's commands per session (web lib/sessionCommands.ts): each opening of the menu asks the
// server again, which answers from its own cache unless the sources changed; the list read last
// stays on screen meanwhile. The store takes its fetch function, so a node test drives it.
import type { SessionCommand } from "@maru/shared";
import { useEffect, useSyncExternalStore } from "react";
import type { Pairing } from "./api.ts";
import { fetchSessionCommands } from "./composerPickerApi.ts";

export interface SessionCommandsState {
  commands: readonly SessionCommand[] | null;
  loading: boolean;
  error: string | null;
}

const IDLE: SessionCommandsState = { commands: null, loading: false, error: null };

export function createCommandsStore(read: (key: string) => Promise<readonly SessionCommand[]>) {
  const byKey = new Map<string, SessionCommandsState>();
  const inFlight = new Map<string, Promise<void>>();
  const listeners = new Set<() => void>();
  const set = (key: string, next: SessionCommandsState) => {
    byKey.set(key, next);
    for (const l of [...listeners]) l();
  };
  return {
    state: (key: string): SessionCommandsState => byKey.get(key) ?? IDLE,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** Reads the list; a read already on its way is joined. A failure keeps the list read before. */
    load(key: string): Promise<void> {
      const running = inFlight.get(key);
      if (running) return running;
      set(key, { ...(byKey.get(key) ?? IDLE), loading: true });
      const p = (async () => {
        try {
          set(key, { commands: await read(key), loading: false, error: null });
        } catch (err) {
          set(key, { commands: (byKey.get(key) ?? IDLE).commands, loading: false, error: err instanceof Error ? err.message : String(err) });
        } finally {
          inFlight.delete(key);
        }
      })();
      inFlight.set(key, p);
      return p;
    },
  };
}

let current: { pairing: Pairing; store: ReturnType<typeof createCommandsStore> } | null = null;

/** The store of the pairing in use (a new pairing starts with no lists). */
function storeFor(pairing: Pairing) {
  if (current?.pairing !== pairing) {
    current = { pairing, store: createCommandsStore(async (key) => (await fetchSessionCommands(pairing, key)).commands) };
  }
  return current.store;
}

/** The session's commands; `open` turning true (the menu opened) reads them again. */
export function useSessionCommands(pairing: Pairing, key: string, open: boolean): SessionCommandsState {
  const store = storeFor(pairing);
  useEffect(() => {
    if (open && key) void store.load(key);
  }, [store, key, open]);
  return useSyncExternalStore(store.subscribe, () => store.state(key));
}
