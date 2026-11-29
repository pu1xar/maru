// The header meta line's two menus (web SessionMetaLine.tsx, DESIGN.md 6l): the account chip moves the
// session to another account of its provider, the folder chip changes its working folder (Claude only).
// The web's menus become sheets: a title that says what runs ("Close process and move" when this
// server's run holds the session between turns and is closed first), the reason when it cannot run,
// the choices, and for the folder the recent folders then "Choose another folder", which opens the
// typed-path sheet (FolderPathInput). When they can run is the web's own `relocateAction`
// (web/src/lib/sessionMeta.ts); the change itself is the Sessions section's server calls.
import { useEffect, useRef, useState } from "react";
import { FolderIcon, FolderSearchIcon, UserRoundIcon } from "lucide-react-native";
import type { AccountInfo, SessionSummary } from "@maru/shared";
import { shortAccount, shortPath } from "../../../web/src/model.ts";
import {
  RELOCATE_FAILED,
  folderChoices,
  heldByThisServer,
  moveTargets,
  movedKey,
  rehomeDescription,
  relocateAction,
  retryWhileHeld,
  type Relocation,
} from "../../../web/src/lib/sessionMeta.ts";
import { ApiError, fetchAccounts, type Pairing } from "../lib/api.ts";
import type { Connection } from "../lib/connection.ts";
import { moveSession, rehomeSession } from "../lib/manageApi.ts";
import { errorText } from "../lib/sessionMenu.logic.ts";
import { addToast } from "../lib/toast.ts";
import { MenuSheet, RehomeSheet, type MenuEntry } from "./settings/manage/ManageSheets.tsx";

/** What the header hands the meta line's menus. */
export interface RelocateDeps {
  pairing: Pairing;
  conn: Connection;
  /** The listed sessions, whose folders are offered first. */
  sessions: ReadonlyMap<string, SessionSummary>;
  /** The session moved to another account lives under a new key: the screen follows it. */
  onRekey: (from: string, to: string) => void;
}

/** How long to wait before asking again while this server's run still holds the session. */
const HELD_RETRY_MS = 250;

let reqSeq = 0;

export interface Relocator {
  /** The change on its way, if any; the chips wait meanwhile. */
  pending: Relocation | null;
  move: (to: string) => void;
  rehome: (cwd: string) => void;
}

/**
 * Moving and rehoming, closing this server's run first when it holds the session (the web's
 * useRelocator): the close goes over /ws, and the server's refusal while the closing run still holds
 * the session is asked again until it goes through, fails otherwise, or stops being wanted.
 */
export function useRelocator(session: SessionSummary, deps: RelocateDeps): Relocator {
  const { pairing, conn, onRekey } = deps;
  const [pending, setPending] = useState<Relocation | null>(null);
  // The latest summary and the change in progress, for the async steps that outlive a render.
  const live = useRef(session);
  const attemptRef = useRef<{ closeReq: string | null; closeError: string | null } | null>(null);
  const mounted = useRef(true);
  live.current = session;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // A close that failed (the session host is down, the run is gone) ends the change it was for.
  useEffect(
    () =>
      conn.onMessage((msg) => {
        const attempt = attemptRef.current;
        if (msg.type === "command.error" && attempt?.closeReq && msg.reqId === attempt.closeReq) attempt.closeError = msg.error;
      }),
    [conn],
  );

  const start = (what: Relocation, op: () => Promise<void>) => {
    if (attemptRef.current) return;
    const s = live.current;
    const action = relocateAction(s, what);
    if (action.kind === "blocked") {
      addToast({ type: "error", title: RELOCATE_FAILED[what], description: action.reason });
      return;
    }
    let closeReq: string | null = null;
    if (action.kind === "close-first") {
      reqSeq += 1;
      closeReq = `meta-close-${Date.now().toString(36)}-${reqSeq}`;
      if (!conn.send({ type: "thread.close", threadId: s.key, reqId: closeReq })) {
        addToast({ type: "error", title: RELOCATE_FAILED[what], description: "Disconnected from server, could not close the process" });
        return;
      }
    }
    const attempt = { closeReq, closeError: null as string | null };
    attemptRef.current = attempt;
    setPending(what);
    const turnStarted = (status: SessionSummary["status"]) => status === "running" || status === "waiting-input";
    const stopReason = (): string | null => {
      if (!mounted.current) return "Stopped because you left this view";
      if (attempt.closeError !== null) return attempt.closeError;
      if (turnStarted(live.current.status)) return "Stopped because a turn started again";
      return null;
    };
    const isHeld = (error: unknown) => closeReq !== null && error instanceof ApiError && heldByThisServer(error.status, error.message);
    retryWhileHeld(op, {
      isHeld,
      stillWanted: () => stopReason() === null,
      wait: () => new Promise((resolve) => setTimeout(resolve, HELD_RETRY_MS)),
    })
      .catch((error: unknown) => {
        // A try that stopped while still refused says why it stopped; any other failure says itself.
        const why = isHeld(error) ? stopReason() : null;
        addToast({ type: "error", title: RELOCATE_FAILED[what], description: why ?? errorText(error) });
      })
      .finally(() => {
        attemptRef.current = null;
        if (mounted.current) setPending(null);
      });
  };

  return {
    pending,
    move: (to) =>
      start("account", async () => {
        const s = live.current;
        const r = await moveSession(pairing, { provider: s.provider, id: s.id, from: s.account, to });
        addToast({ type: "success", title: `Moved to account ${shortAccount(to)}`, description: r.resumeCommand });
        // The screen follows the session to its new key (a no-op when another session was opened meanwhile).
        onRekey(s.key, movedKey(s, to));
      }),
    rehome: (cwd) =>
      start("folder", async () => {
        const s = live.current;
        const r = await rehomeSession(pairing, { provider: "claude", account: s.account, id: s.id, cwd });
        addToast({ type: "success", title: "Working folder changed", description: rehomeDescription(r) });
      }),
  };
}

// Accounts change only with the server's config, so one read serves every header.
let accountsRead: Promise<AccountInfo[]> | null = null;
function readAccounts(pairing: Pairing): Promise<AccountInfo[]> {
  accountsRead ??= fetchAccounts(pairing).catch((error: unknown) => {
    accountsRead = null;
    throw error;
  });
  return accountsRead;
}

export type MetaMenu = "account" | "folder";

/** The open menu's sheet: the account choices, or the folder choices and the typed-path sheet. */
export function MetaMenus(props: {
  menu: MetaMenu | null;
  /** From the folder menu's last row to the typed-path sheet. */
  browsing: boolean;
  session: SessionSummary;
  deps: RelocateDeps;
  relocator: Relocator;
  onBrowse: () => void;
  onClose: () => void;
}) {
  const { session, relocator, deps } = props;
  const [accounts, setAccounts] = useState<AccountInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The accounts are read once, when the account menu first opens.
  useEffect(() => {
    if (props.menu !== "account" || accounts) return;
    setError(null);
    readAccounts(deps.pairing).then(setAccounts, (e: unknown) => setError(errorText(e)));
  }, [props.menu, accounts, deps.pairing]);

  if (props.browsing) {
    return (
      <RehomeSheet
        open
        pairing={deps.pairing}
        session={session}
        folders={folderChoices(deps.sessions.values(), session.cwd)}
        onClose={props.onClose}
        onSave={async (cwd) => relocator.rehome(cwd)}
      />
    );
  }
  if (props.menu === "account") {
    const action = relocateAction(session, "account");
    const blocked = action.kind === "blocked";
    const targets = accounts ? moveTargets(accounts, session) : [];
    const note = blocked ? action.reason : accounts === null ? (error ?? "Loading accounts") : targets.length === 0 ? "No other account to move to" : null;
    const entries: MenuEntry[] = targets.map((t) => ({
      key: t.id,
      label: shortAccount(t.id),
      icon: UserRoundIcon,
      disabled: blocked,
      onPress: () => {
        props.onClose();
        relocator.move(t.id);
      },
    }));
    return <MenuSheet open title={action.kind === "close-first" ? "Close process and move" : "Move to another account"} description={note} entries={entries} onClose={props.onClose} />;
  }
  if (props.menu === "folder") {
    const action = relocateAction(session, "folder");
    const blocked = action.kind === "blocked";
    const entries: MenuEntry[] = folderChoices(deps.sessions.values(), session.cwd).map((cwd) => ({
      key: cwd,
      label: shortPath(cwd),
      icon: FolderIcon,
      disabled: blocked,
      onPress: () => {
        props.onClose();
        relocator.rehome(cwd);
      },
    }));
    entries.push({ key: "browse", label: "Choose another folder", icon: FolderSearchIcon, disabled: blocked, onPress: props.onBrowse });
    return <MenuSheet open title={action.kind === "close-first" ? "Close process and change folder" : "Change working folder"} description={blocked ? action.reason : null} entries={entries} onClose={props.onClose} />;
  }
  return null;
}
