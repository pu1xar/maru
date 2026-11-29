// The Codex model list kept per account (web lib/modelOptionsCache.ts), so the composer's model button
// can say "GPT-6-Astra" (the daemon's displayName) before the picker is ever opened. The daemon's
// list belongs to the account, so one read serves every session of that account. The button asks
// once per account when the first Codex composer shows; each picker open reads the list again and
// stores the fresher answer here. Claude's list needs a listing CLI when its session is not
// running, so the Claude button reads no list.
import type { ModelOption } from "@maru/shared";
import { useEffect, useSyncExternalStore } from "react";
import type { Pairing } from "./api.ts";
import { fetchSessionModels } from "./composerPickerApi.ts";
import { accountScope } from "../../../web/src/lib/modelOptionsCache.logic.ts";

export function createModelOptionsStore(read: (key: string) => Promise<readonly ModelOption[]>) {
  const byAccount = new Map<string, readonly ModelOption[]>();
  const asked = new Set<string>();
  const listeners = new Set<() => void>();
  const store = (key: string, options: readonly ModelOption[]) => {
    byAccount.set(accountScope(key), options);
    for (const l of [...listeners]) l();
  };
  return {
    store,
    stored: (key: string): readonly ModelOption[] | null => byAccount.get(accountScope(key)) ?? null,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** Reads the list once per account (a failure is tried again the next time a composer asks). */
    ensure(key: string): Promise<void> {
      const scope = accountScope(key);
      if (byAccount.has(scope) || asked.has(scope)) return Promise.resolve();
      asked.add(scope);
      return read(key).then(
        (options) => store(key, options),
        () => void asked.delete(scope),
      );
    },
  };
}

let current: { pairing: Pairing; store: ReturnType<typeof createModelOptionsStore> } | null = null;

function storeFor(pairing: Pairing) {
  if (current?.pairing !== pairing) {
    current = { pairing, store: createModelOptionsStore(async (key) => (await fetchSessionModels(pairing, key)).options) };
  }
  return current.store;
}

/** Keeps a picker's fresher answer for the buttons. */
export function storeModelOptions(pairing: Pairing, key: string, options: readonly ModelOption[]): void {
  storeFor(pairing).store(key, options);
}

/** The account's Codex model list for a button's label, or null until it is read (and for Claude). */
export function useCodexModelOptions(pairing: Pairing, key: string, provider: string): readonly ModelOption[] | null {
  const store = storeFor(pairing);
  useEffect(() => {
    if (provider === "codex" && key) void store.ensure(key);
  }, [store, key, provider]);
  return useSyncExternalStore(
    store.subscribe,
    () => (provider === "codex" ? store.stored(key) : null),
    () => null,
  );
}
