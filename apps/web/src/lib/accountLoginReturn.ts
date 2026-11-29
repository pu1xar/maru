// The way back from an account's sign-in terminal (DESIGN.md 6y). Signing in opens the terminal
// screen, where the person finishes the CLI's own flow; this remembers which account that was, so
// the terminal screen can offer "Back to Accounts" (and the Accounts page reads the status again
// when it shows). It lives for the page's life only.
import { useSyncExternalStore } from "react";

let pending: { accountId: string } | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const l of [...listeners]) l();
}

export function rememberAccountLogin(accountId: string): void {
  pending = { accountId };
  emit();
}

export function forgetAccountLogin(): void {
  if (pending === null) return;
  pending = null;
  emit();
}

/** The account whose sign-in terminal is open, or null. */
export function useAccountLoginReturn(): { accountId: string } | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => pending,
    () => null,
  );
}
