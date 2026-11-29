// The scope of the Codex model list (modelOptionsCache.ts): the daemon's list belongs to the account,
// so every session of one account shares it. Pure, so the app reads it too.

/** `codex:<account>:<id>` -> `codex:<account>`; the list's scope. */
export function accountScope(key: string): string {
  return key.split(":").slice(0, 2).join(":");
}
