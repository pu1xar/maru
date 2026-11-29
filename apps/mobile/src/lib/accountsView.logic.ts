// The Accounts tab's rows (the web's settings/AccountsPanel.tsx, read only): each account's id, its
// provider, the status badge and the notes, from the server's `GET /api/accounts/status`.
// React Native-free, by path, so a node test reads it.
import {
  ANTHROPIC_TERMS_URL,
  ACCOUNT_STATUS_LABEL,
  ACCOUNT_STATUS_VARIANT,
  accountPendingNote,
  restartInstruction,
  type AccountsStatus,
} from "../../../../packages/shared/src/accounts.ts";
import type { BadgeVariant } from "./sidebarColors.ts";

export interface AccountView {
  key: string;
  id: string;
  provider: "claude" | "codex";
  dir: string;
  statusLabel: string;
  statusVariant: BadgeVariant;
  detected: boolean;
  /** A change that waits for a restart of the server. */
  note: string | null;
}

export function accountViews(status: AccountsStatus): AccountView[] {
  return status.accounts.map((a) => ({
    key: `${a.provider}:${a.id}`,
    id: a.id,
    provider: a.provider,
    dir: a.dir,
    statusLabel: ACCOUNT_STATUS_LABEL[a.status],
    statusVariant: ACCOUNT_STATUS_VARIANT[a.status],
    detected: a.detected,
    note: accountPendingNote(a.pending),
  }));
}

/** The line under the list: accounts are added and signed in on a computer. */
export const ACCOUNTS_ON_COMPUTER = "Add, remove and sign in to accounts in maru on a computer. This list is read only";

/** The web's restart row: its title, and how to restart the way the server was started. */
export function restartNote(status: AccountsStatus): { title: string; description: string } | null {
  if (!status.restartNeeded) return null;
  return {
    title: "Restart maru to apply these changes",
    description: `${restartInstruction(status.runMode, status.runName)}. The server reads its accounts and usage switches when it starts`,
  };
}

// ---- The rows the web's page has besides the accounts, read only ----

/** The web's words for a config file the server cannot read. */
export const CONFIG_ERROR_TITLE = "The config file cannot be read";
export const CONFIG_ERROR_HINT = "Fix the file to add or remove accounts. The accounts below are the ones the server is running";

/** The empty list's explanation. */
export const NO_ACCOUNTS_DESCRIPTION =
  "Add the Claude or Codex account maru should read sessions from. A folder that holds a signed-in CLI (~/.claude or ~/.codex) is found by itself when it exists";

export interface UsageRowView {
  key: "claude" | "codex";
  /** The section's title and the row's. */
  section: string;
  title: string;
  description: string;
  /** The switch as the server's file has it. */
  on: boolean;
  /** The running server has not applied the file's value yet. */
  pending: boolean;
  /** Anthropic's terms page, for the Claude row. */
  termsUrl: string | null;
}

/** The web's two usage switches as rows: whether the server reads each provider's usage, and the restart a change waits for. */
export function usageRows(status: AccountsStatus): UsageRowView[] {
  return [
    {
      key: "claude",
      section: "Claude usage",
      title: "Read Claude usage",
      description:
        "Shows the rate limit meters. This reads the login token that Claude Code stored for each account and sends it to Anthropic's usage API, which Anthropic's terms for third-party tools may not allow for your plan. Read Anthropic's legal and compliance page first. Off by default",
      on: status.claudeUsage,
      pending: status.claudeUsage !== status.claudeUsageRunning,
      termsUrl: ANTHROPIC_TERMS_URL,
    },
    {
      key: "codex",
      section: "Codex usage",
      title: "Read Codex usage",
      description:
        "Shows the rate limit meters. This reads the login token that the Codex CLI stored for each account and sends it to OpenAI's usage endpoint. Off by default",
      on: status.codexUsage,
      pending: status.codexUsage !== status.codexUsageRunning,
      termsUrl: null,
    },
  ];
}

/** The status line under a usage switch that waits for a restart. */
export const USAGE_PENDING = "Restart maru to apply this";
