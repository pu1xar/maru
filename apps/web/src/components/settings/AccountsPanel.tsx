// The settings screen's Accounts page (DESIGN.md 6y): the accounts of the server's config file with
// each one's login status (the provider's CLI answers it), adding and removing an account, the
// sign-in (a shell with the official CLI's own command typed in, so the person finishes it there),
// and the usage switches. maru takes in no token, password or code here.
import {
  ACCOUNT_STATUS_LABEL,
  ACCOUNT_STATUS_VARIANT,
  ACCOUNT_ID_PATTERN,
  accountStatusHint,
  ANTHROPIC_TERMS_URL,
  defaultAccountDir,
  restartInstruction,
  type AccountRow,
  type AccountsStatus,
  type ProviderId,
} from "@maru/shared";
import { PlusIcon, RotateCwIcon, TriangleAlertIcon } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { addAccount, fetchAccountsStatus, removeAccount, setClaudeUsage, setCodexUsage, startAccountLogin } from "~/lib/accountsApi";
import { rememberAccountLogin } from "~/lib/accountLoginReturn";
import { folderInputKind, listingQuery, parentPart } from "~/lib/folderInput";
import { folderName } from "~/lib/sessionMeta";
import { adoptShell } from "~/lib/shellList";
import { rememberActiveShell } from "~/lib/shellTabs";
import { openTerminal } from "~/lib/terminalRoute";
import { completeFolder, describeError } from "~/projectsApi";
import { ClaudeAI, OpenAI } from "../Icons";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogAction,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import { Switch } from "../ui/switch";
import { SettingsPageContainer, SettingsPath, SettingsRow, SettingsSection, useRestoreFocus } from "./settingsLayout";

type Loaded = { state: "loading" } | { state: "ok"; value: AccountsStatus } | { state: "error"; error: string };

const PROVIDER_LABEL: Record<ProviderId, string> = { claude: "Claude", codex: "Codex" };

function ProviderIcon({ provider }: { provider: ProviderId }) {
  return provider === "claude" ? <ClaudeAI className="size-4" aria-label="Claude" /> : <OpenAI className="size-4" aria-label="Codex" />;
}

interface StatusRead {
  loaded: Loaded;
  /** A read is running (the first one shows as `loading`; later ones keep the rows and spin the Refresh icon). */
  refreshing: boolean;
  /** When the last read finished, ms since epoch; null before the first. */
  checkedAt: number | null;
  reload: () => void;
  set: (value: AccountsStatus) => void;
}

/** The page's one read of the server: refreshed when the window gets focus back (after a sign-in in the terminal) and by the button. */
function useAccountsStatus(): StatusRead {
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  const [refreshing, setRefreshing] = useState(true);
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const seq = useRef(0);
  const reload = useCallback(() => {
    const mine = ++seq.current;
    setRefreshing(true);
    const done = () => {
      setRefreshing(false);
      setCheckedAt(Date.now());
    };
    fetchAccountsStatus().then(
      (value) => {
        if (mine !== seq.current) return;
        setLoaded({ state: "ok", value });
        done();
      },
      (e: unknown) => {
        if (mine !== seq.current) return;
        setLoaded({ state: "error", error: describeError(e) });
        done();
      },
    );
  }, []);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the page reads the server's accounts when it opens and when the window is visible again
  useEffect(() => {
    reload();
    const onVisible = () => {
      if (document.visibilityState === "visible") reload();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", reload);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", reload);
    };
  }, [reload]);
  // An answer to an edit is the newest state: it also drops any read still in flight.
  const set = useCallback((value: AccountsStatus) => {
    seq.current++;
    setLoaded({ state: "ok", value });
    setRefreshing(false);
    setCheckedAt(Date.now());
  }, []);
  return { loaded, refreshing, checkedAt, reload, set };
}

/** What a row says about a change that waits for a restart; the one instruction is the note above the rows. */
const PENDING_SHORT: Record<NonNullable<AccountRow["pending"]>, string> = {
  add: "Starts working after the restart",
  remove: "Removed from the config file, still in use until the restart",
};

function checkedLabel(at: number): string {
  return new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function AccountsPanel() {
  const { loaded, refreshing, checkedAt, reload, set } = useAccountsStatus();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<AccountRow | null>(null);
  // The last removed account, kept so "Undo" can put it back (a detected account is not found again once it is removed).
  const [removed, setRemoved] = useState<AccountRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loginFor, setLoginFor] = useState<string | null>(null);
  // A sign-in that could not start, shown on its own account's row.
  const [loginError, setLoginError] = useState<{ id: string; message: string } | null>(null);
  const status = loaded.state === "ok" ? loaded.value : null;
  const focus = useRestoreFocus("[data-add-account]");
  const canEdit = status !== null && !status.configError;

  const signIn = async (id: string) => {
    setLoginFor(id);
    setError(null);
    setLoginError(null);
    try {
      const shell = await startAccountLogin(id);
      adoptShell(shell);
      rememberActiveShell(shell.id);
      rememberAccountLogin(id);
      openTerminal();
    } catch (e) {
      setLoginError({ id, message: describeError(e) });
    } finally {
      setLoginFor(null);
    }
  };

  return (
    <SettingsPageContainer>
      <SettingsSection
        title="Accounts"
        headerAction={
          <>
            {checkedAt !== null && !refreshing ? <span className="text-xs text-muted-foreground tabular-nums max-sm:hidden">Checked {checkedLabel(checkedAt)}</span> : null}
            <Button size="xs" variant="outline" onClick={reload} disabled={refreshing}>
              <RotateCwIcon className={refreshing ? "animate-spin" : undefined} />
              {refreshing ? "Checking" : "Refresh"}
            </Button>
            <Button
              size="xs"
              data-add-account=""
              onClick={(event) => {
                focus.remember(event.currentTarget);
                setAdding(true);
              }}
              disabled={!canEdit} title={status?.configError ? "Fix the config file first" : undefined}>
              <PlusIcon />
              Add account
            </Button>
          </>
        }
      >
        {loaded.state === "loading" ? (
          <SettingsRow title={<span className="inline-flex items-center gap-2"><Spinner className="size-3.5" />Loading</span>} />
        ) : null}
        {loaded.state === "error" ? (
          <SettingsRow
            title={<span className="inline-flex items-center gap-2"><TriangleAlertIcon className="size-3.5 text-warning-foreground" />Could not load</span>}
            description={loaded.error}
            control={<Button size="xs" variant="outline" onClick={reload}><RotateCwIcon />Reload</Button>}
          />
        ) : null}
        {status?.configError ? (
          <SettingsRow
            title={<span className="inline-flex items-center gap-2"><TriangleAlertIcon className="size-3.5 text-warning-foreground" />The config file cannot be read</span>}
            description={status.configError}
            status="Fix the file to add or remove accounts. The accounts below are the ones the server is running"
          />
        ) : null}
        {status?.restartNeeded ? (
          <SettingsRow
            title="Restart maru to apply these changes"
            description={`${restartInstruction(status.runMode, status.runName)}. The server reads its accounts and usage switches when it starts`}
          />
        ) : null}
        {status && status.accounts.length === 0 ? (
          <SettingsRow
            title="No accounts"
            description="Add the Claude or Codex account maru should read sessions from. A folder that holds a signed-in CLI (~/.claude or ~/.codex) is found by itself when it exists"
          />
        ) : null}
        {status?.accounts.map((a) => (
          <AccountRowView
            key={`${a.provider}:${a.id}`}
            account={a}
            busy={loginFor === a.id}
            error={loginError?.id === a.id ? loginError.message : null}
            onSignIn={() => void signIn(a.id)}
            onRemove={(opener) => {
              focus.remember(opener);
              setRemoving(a);
            }}
            canEdit={canEdit}
          />
        ))}
        {removed && status && !status.accounts.some((a) => a.id === removed.id && a.pending !== "remove") ? (
          <UndoRemoveRow
            account={removed}
            onUndo={async () => {
              set(await addAccount({ provider: removed.provider, id: removed.id, dir: removed.dir }));
              setRemoved(null);
            }}
            onDismiss={() => setRemoved(null)}
          />
        ) : null}
        {error ? <SettingsRow title={<span className="text-destructive-foreground">{error}</span>} /> : null}
      </SettingsSection>
      {status ? (
        <p className="-mt-4 px-3 text-xs leading-normal text-pretty text-muted-foreground sm:px-4">
          Config file <SettingsPath path={status.configFile} />. Sign-in always runs in the provider's own CLI, in a terminal of this page, so maru never sees a password or sign-in code
        </p>
      ) : null}

      {status ? (
        <SettingsSection title="Usage">
          <SettingsRow
            title="Read Claude usage"
            description={
              <>
                Shows the rate limit meters. This reads the login token that Claude Code stored for each account and sends it to Anthropic's usage API, which Anthropic's terms for third-party tools may not allow for your plan. Read{" "}
                <a className="underline underline-offset-2" href={ANTHROPIC_TERMS_URL} target="_blank" rel="noreferrer">
                  Anthropic's legal and compliance page
                </a>{" "}
                first. Off by default
              </>
            }
            status={status.claudeUsage !== status.claudeUsageRunning ? "Restart maru to apply this" : undefined}
            control={
              <Switch
                checked={status.claudeUsage}
                disabled={!!status.configError}
                aria-label="Read Claude usage"
                onCheckedChange={(next) => {
                  setError(null);
                  setClaudeUsage(next).then(set, (e: unknown) => setError(describeError(e)));
                }}
              />
            }
          />
          <SettingsRow
            title="Read Codex usage"
            description="Shows the rate limit meters. This reads the login token that the Codex CLI stored for each account and sends it to OpenAI's usage endpoint. Off by default"
            status={status.codexUsage !== status.codexUsageRunning ? "Restart maru to apply this" : undefined}
            control={
              <Switch
                checked={status.codexUsage}
                disabled={!!status.configError}
                aria-label="Read Codex usage"
                onCheckedChange={(next) => {
                  setError(null);
                  setCodexUsage(next).then(set, (e: unknown) => setError(describeError(e)));
                }}
              />
            }
          />
        </SettingsSection>
      ) : null}

      <AddAccountDialog
        open={adding}
        existing={status?.accounts ?? []}
        codexAvailable={status?.codexAvailable !== false}
        finalFocus={focus.finalFocus}
        onClose={() => setAdding(false)}
        onAdded={(next, id) => {
          set(next);
          setRemoved(null);
          setAdding(false);
          void signIn(id);
        }}
      />
      <RemoveAccountDialog
        account={removing}
        finalFocus={focus.finalFocus}
        onClose={() => setRemoving(null)}
        run={async (account) => {
          set(await removeAccount(account.id));
          setRemoved(account);
        }}
      />
    </SettingsPageContainer>
  );
}

function UndoRemoveRow(props: { account: AccountRow; onUndo: () => Promise<void>; onDismiss: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <SettingsRow
      title={`Removed ${props.account.id} from the config file`}
      description={props.account.detected ? "It was found on disk, so it stays off the list from now on. Undo adds it back with the same folder" : "Its folder and login are still there. Undo adds it back with the same folder"}
      status={error ? <span className="text-destructive-foreground">{error}</span> : undefined}
      control={
        <>
          <Button
            size="xs"
            variant="outline"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              setError(null);
              props.onUndo().catch((e: unknown) => {
                setError(describeError(e));
                setBusy(false);
              });
            }}
          >
            {busy ? <Spinner className="size-3.5" /> : null}
            Undo
          </Button>
          <Button size="xs" variant="ghost" disabled={busy} onClick={props.onDismiss}>
            Dismiss
          </Button>
        </>
      }
    />
  );
}

function AccountRowView(props: { account: AccountRow; busy: boolean; canEdit: boolean; error: string | null; onSignIn: () => void; onRemove: (opener: HTMLElement) => void }) {
  const a = props.account;
  const hint = accountStatusHint(a.provider, a.status);
  const status =
    a.pending || hint || props.error ? (
      <div className="flex flex-col gap-0.5">
        {a.pending ? <span>{PENDING_SHORT[a.pending]}</span> : null}
        {hint ? <span>{hint}</span> : null}
        {props.error ? <span role="alert" className="text-destructive-foreground">Could not start the sign-in: {props.error}</span> : null}
      </div>
    ) : undefined;
  return (
    <SettingsRow
      title={
        <span className="inline-flex flex-wrap items-center gap-2">
          <ProviderIcon provider={a.provider} />
          <span>{a.id}</span>
          <Badge variant={ACCOUNT_STATUS_VARIANT[a.status]}>{ACCOUNT_STATUS_LABEL[a.status]}</Badge>
          {a.detected ? <Badge variant="info">Detected</Badge> : null}
        </span>
      }
      description={<SettingsPath path={a.shortDir ?? a.dir} title={a.dir} />}
      status={status}
      control={
        a.pending === "remove" ? null : (
          <>
            {a.status === "cli-missing" ? null : (
              <Button size="xs" variant={a.status === "signed-in" ? "outline" : "default"} disabled={props.busy} onClick={props.onSignIn}>
                {props.busy ? <Spinner className="size-3.5" /> : null}
                {a.status === "signed-in" ? "Sign in again" : "Sign in"}
              </Button>
            )}
            <Button size="xs" variant="outline" disabled={!props.canEdit} onClick={(event) => props.onRemove(event.currentTarget)}>
              Remove
            </Button>
          </>
        )
      }
    />
  );
}

/**
 * The folders under the typed path, for the folder field's suggestion list (a datalist). The field
 * names a folder that may not exist yet, so the existing-folders-only field of the session dialogs
 * does not fit; the same server lookup (`/api/fs-complete`) only offers what is already there.
 */
function useFolderSuggestions(value: string): string[] {
  const [dirs, setDirs] = useState<string[]>([]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the typed folder's subfolders a pause after the last key
  useEffect(() => {
    if (folderInputKind(value) !== "path") {
      setDirs([]);
      return;
    }
    let live = true;
    const parent = parentPart(value);
    const timer = setTimeout(() => {
      // The whole typed text, so a name that starts with "." (hidden folders list only for those) is found too.
      completeFolder(listingQuery(value)).then(
        (r) => live && setDirs(r.dirs.map((d) => `${parent}${folderName(d)}/`)),
        () => live && setDirs([]),
      );
    }, 130);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [value]);
  return dirs;
}

function AddAccountDialog(props: {
  open: boolean;
  existing: readonly AccountRow[];
  codexAvailable: boolean;
  finalFocus: () => HTMLElement | boolean;
  onClose: () => void;
  onAdded: (status: AccountsStatus, id: string) => void;
}) {
  const [provider, setProvider] = useState<ProviderId>("claude");
  const [id, setId] = useState("");
  // The folder the person typed; empty means the default for the provider and name, shown as the placeholder.
  const [dir, setDir] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ids = { id: useId(), idNote: useId(), dir: useId(), dirNote: useId(), list: useId() };
  const suggestions = useFolderSuggestions(dir);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a form starts empty each time the dialog opens
  useEffect(() => {
    if (props.open) {
      setProvider("claude");
      setId("");
      setDir("");
      setError(null);
    }
  }, [props.open]);

  const trimmed = id.trim();
  const idProblem =
    trimmed === "" ? null
      : !ACCOUNT_ID_PATTERN.test(trimmed) ? "Use letters, digits, \".\", \"_\" or \"-\""
      : props.existing.some((a) => a.id === trimmed) ? "This name is used already"
      : null;
  const suggested = defaultAccountDir(provider, trimmed || "work");
  const folder = dir.trim() === "" ? suggested : dir.trim();
  // The default folder is only a placeholder until a name is typed, so it is not checked against the other accounts before that.
  const folderChosen = trimmed !== "" || dir.trim() !== "";
  const folderTaken = folderChosen && props.existing.some((a) => a.dir === folder || (a.shortDir ?? "") === folder || (folder.startsWith("~/") && a.dir.endsWith(folder.slice(1))));
  const ready = trimmed !== "" && idProblem === null && !folderTaken && (provider !== "codex" || props.codexAvailable);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await addAccount({ provider, id: trimmed, dir: dir.trim() === "" ? null : dir.trim() });
      props.onAdded(next, trimmed);
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  };

  const pick = (p: ProviderId) => {
    if (p === provider) return;
    // The folder belongs to the provider (~/.claude-work, ~/.codex-work): a typed one does not carry over.
    setProvider(p);
    setDir("");
    setError(null);
  };

  return (
    <Dialog open={props.open} onOpenChange={(next) => !next && !busy && props.onClose()}>
      <DialogPopup className="sm:max-w-md" finalFocus={props.finalFocus}>
        <DialogHeader>
          <DialogTitle>Add account</DialogTitle>
          <DialogDescription>
            maru adds the account to its config file and opens a terminal with the CLI's own sign-in. Finish the sign-in there, then go back to Accounts.
          </DialogDescription>
        </DialogHeader>
        <DialogPanel className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-foreground">Provider</span>
            <div className="flex gap-2" role="group" aria-label="Provider">
              {(["claude", "codex"] as const).map((p) => (
                <Button
                  key={p}
                  size="sm"
                  variant={provider === p ? "default" : "outline"}
                  aria-pressed={provider === p}
                  disabled={p === "codex" && !props.codexAvailable}
                  onClick={() => pick(p)}
                >
                  <ProviderIcon provider={p} />
                  {PROVIDER_LABEL[p]}
                </Button>
              ))}
            </div>
            {!props.codexAvailable ? (
              <span role="note" className="text-xs text-warning-foreground">
                Codex is off: the server did not find the codex CLI on its PATH. Install it on the computer that runs maru, then restart maru
              </span>
            ) : null}
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={ids.id} className="text-xs font-medium text-foreground">Name</label>
            <Input
              id={ids.id}
              value={id}
              onChange={(e) => setId(e.target.value)}
              placeholder="work"
              autoFocus
              spellCheck={false}
              aria-invalid={idProblem !== null}
              aria-describedby={ids.idNote}
            />
            <span id={ids.idNote} className={idProblem ? "text-xs text-destructive-foreground" : "text-xs text-muted-foreground"}>
              {idProblem ?? "How the account is called in maru. Letters, digits, \".\", \"_\" and \"-\""}
            </span>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={ids.dir} className="text-xs font-medium text-foreground">Folder</label>
            <Input
              id={ids.dir}
              font="mono"
              value={dir}
              onChange={(e) => setDir(e.target.value)}
              placeholder={suggested}
              list={ids.list}
              spellCheck={false}
              autoComplete="off"
              aria-invalid={folderTaken}
              aria-describedby={ids.dirNote}
            />
            <datalist id={ids.list}>
              {suggestions.map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
            <span id={ids.dirNote} className={folderTaken ? "text-xs text-destructive-foreground" : "text-xs text-muted-foreground"}>
              {folderTaken
                ? "Another account uses this folder"
                : `Leave it empty to use ${suggested}. It is the ${provider === "claude" ? "CLAUDE_CONFIG_DIR" : "CODEX_HOME"} of the account, and maru creates it if it is missing`}
            </span>
          </div>
          {error ? <p role="alert" className="text-sm text-destructive-foreground">{error}</p> : null}
        </DialogPanel>
        <DialogFooter>
          <DialogClose render={<DialogAction variant="outline" />} disabled={busy}>
            Cancel
          </DialogClose>
          <Button disabled={!ready || busy} onClick={() => void submit()}>
            {busy ? <Spinner className="size-3.5" /> : null}
            Add and sign in
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function RemoveAccountDialog(props: { account: AccountRow | null; finalFocus: () => HTMLElement | boolean; onClose: () => void; run: (account: AccountRow) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The dialog keeps showing the account while it closes.
  const shown = useRef<AccountRow | null>(null);
  if (props.account) shown.current = props.account;
  const a = props.account ?? shown.current;
  const go = async () => {
    if (!a) return;
    setBusy(true);
    setError(null);
    try {
      await props.run(a);
      props.onClose();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={props.account !== null} onOpenChange={(next) => !next && !busy && props.onClose()}>
      <DialogPopup className="sm:max-w-md" showCloseButton={false} finalFocus={props.finalFocus}>
        <DialogHeader>
          <DialogTitle>{a ? `Remove ${a.id}?` : "Remove account"}</DialogTitle>
          <DialogDescription>
            This removes the account from maru's config file only. Its folder{a ? ` (${a.shortDir ?? a.dir})` : ""} and its login are not touched, so you can add it again later. Its sessions leave maru's lists after the next restart.
            {a?.detected ? " This account was found on disk rather than listed in the file: once removed it is not found again, and Undo or Add account brings it back." : ""}
          </DialogDescription>
        </DialogHeader>
        {error ? <DialogPanel><p className="text-sm text-destructive-foreground">{error}</p></DialogPanel> : null}
        <DialogFooter>
          <DialogClose render={<DialogAction variant="outline" />} disabled={busy}>
            Cancel
          </DialogClose>
          <Button variant="destructive" disabled={busy} onClick={() => void go()}>
            Remove
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
