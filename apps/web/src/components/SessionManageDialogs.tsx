// Adapted from T3 Code (https://github.com/pingdotgg/t3code), MIT License, Copyright (c) 2026 T3 Tools Inc.
// Sources: the confirm footer of components/ConfirmDialogHost.tsx and the dialog layout of
// components/AddProjectToMachineDialog.tsx. Local change: the actions are an earlier dashboard's
// session delete and trash, ported to maru (DESIGN.md 6, 6a). The delete confirm says where this
// session goes (trash or gone) from its size, measured as the server measures it. The trash list
// is shared with the trash dialog of the settings screen's session management
// (settings/manage/ManagePopovers.tsx).
import { TRASH_THRESHOLD_BYTES, type DeletePreviewItem, type DeleteSessionResult, type SessionSummary, type TrashItem, type TrashList } from "@maru/shared";
import { RotateCcwIcon, Trash2Icon } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";

import { cn } from "~/lib/utils";
import { displayName } from "~/model";
import { deleteSession, describeError, listTrash, previewDelete, purgeTrash, restoreTrash } from "~/projectsApi";
import { formatBytes } from "./files/FilePreview";
import { ClaudeAI, OpenAI } from "./Icons";
import { shortAccount } from "./settings/manageModel";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogAction,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "./ui/dialog";
import { toastManager } from "./ui/toast";
import { plural } from "../lib/plural.ts";
import { monthDay } from "../lib/dateText.ts";

// ---- Trash summary for the sidebar foot, read on start, every minute and after each change ----

let trash: TrashList | null = null;
const trashListeners = new Set<() => void>();
let trashTimer: ReturnType<typeof setInterval> | null = null;

export function refreshTrash(): void {
  listTrash()
    .then((t) => {
      trash = t;
      for (const l of [...trashListeners]) l();
    })
    .catch(() => {
      // The next refresh tries again.
    });
}

function subscribeTrash(listener: () => void): () => void {
  trashListeners.add(listener);
  if (!trashTimer) {
    refreshTrash();
    trashTimer = setInterval(refreshTrash, 60_000);
  }
  return () => {
    trashListeners.delete(listener);
  };
}

export function useTrash(): TrashList | null {
  return useSyncExternalStore(subscribeTrash, () => trash);
}

// ---- Delete ----

/**
 * Where the server's delete would send `s` and the size that decides it, asked of the server, which
 * measures it as the delete does (a Claude session's transcript with its subtrees in every account,
 * a Codex thread with its subagent threads). Null while reading or when it could not be read.
 */
function useDeletePreview(s: SessionSummary, open: boolean): { item: DeletePreviewItem | null; failed: string | null } {
  const [read, setRead] = useState<{ key: string; item: DeletePreviewItem | null; failed: string | null } | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads where the delete would go from the server when the dialog opens
  useEffect(() => {
    if (!open) return;
    let live = true;
    previewDelete([{ provider: s.provider, account: s.account, id: s.id }])
      .then((p) => live && setRead({ key: s.key, item: p.items[0] ?? null, failed: null }))
      .catch((err: unknown) => live && setRead({ key: s.key, item: null, failed: describeError(err) }));
    return () => {
      live = false;
    };
  }, [open, s.provider, s.account, s.id, s.key]);
  return read?.key === s.key ? { item: read.item, failed: read.failed } : { item: null, failed: null };
}

export function DeleteSessionDialog(props: {
  open: boolean;
  session: SessionSummary;
  onClose: () => void;
  onClosed: () => void;
  /** After the server removed the session (a session outside the list has no /ws update to show it); the result says where it went. */
  onDeleted?: (result: DeleteSessionResult) => void;
}) {
  const { open, session: s, onClose } = props;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { item, failed } = useDeletePreview(s, open);
  const outcome = item?.outcome ?? null;
  const bytes = item?.sizeBytes ?? null;
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await deleteSession({ provider: s.provider, account: s.account, id: s.id });
      refreshTrash();
      props.onDeleted?.(r);
      onClose();
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
      onOpenChangeComplete={(next) => {
        if (!next) props.onClosed();
      }}
    >
      <DialogPopup className="sm:max-w-md" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Delete session "{displayName(s)}"?</DialogTitle>
          <DialogDescription>
            {outcome === "trash"
              ? `Moves to Trash, ${formatBytes(bytes ?? 0)}`
              : outcome === "purge"
                ? `Permanently deleted right away, ${formatBytes(bytes ?? 0)}. This cannot be undone`
                : failed
                  ? `Could not check where it goes: ${failed}. Over ${formatBytes(TRASH_THRESHOLD_BYTES)} goes to Trash, otherwise it is permanently deleted right away`
                  : item?.problem
                    ? item.problem
                    : "Checking where it goes"}
          </DialogDescription>
          {error ? (
            <p role="alert" className="text-destructive-foreground text-sm">
              {error}
            </p>
          ) : null}
        </DialogHeader>
        <DialogFooter>
          {/* The dialog's initial focus goes to its first action, so Enter cancels. */}
          <DialogClose render={<DialogAction variant="outline" />} disabled={busy}>
            Cancel
          </DialogClose>
          <Button variant="destructive" disabled={busy} onClick={() => void run()}>
            {busy ? "Deleting" : outcome === "trash" ? "Move to Trash" : outcome === "purge" ? "Permanently delete" : "Delete"}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

// ---- Trash ----

function when(ms: number): string {
  const d = new Date(ms);
  return `${monthDay(d)} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** Count and size of the trash, with the unreadable entries when there are any. */
export function trashSummary(list: TrashList | null): string {
  if (!list) return "Loading";
  return (
    `${plural(list.items.length, "item")}, ${formatBytes(list.totalBytes)}` +
    (list.unreadable.length ? `, ${list.unreadable.length} unreadable` : "")
  );
}

/**
 * The trash entries, newest first, each with restore and a two-step purge, for the settings
 * screen's trash tab; `itemClassName` frames each row and `padClassName` (default `px-6`) pads the
 * error and empty lines.
 */
export function TrashEntries(props: { list: TrashList | null; itemClassName?: string; padClassName?: string }) {
  const { list } = props;
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmPurge, setConfirmPurge] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const act = async (item: TrashItem, kind: "restore" | "purge") => {
    setBusyKey(item.key);
    setError(null);
    try {
      if (kind === "restore") {
        await restoreTrash(item.key);
        toastManager.add({ type: "success", title: "Restored", description: item.name ?? item.id });
      } else {
        const r = await purgeTrash(item.key);
        toastManager.add({ type: "success", title: "Permanently deleted", description: `${formatBytes(r.freedBytes)} freed` });
      }
      setConfirmPurge(null);
      refreshTrash();
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusyKey(null);
    }
  };

  const items = [...(list?.items ?? [])].sort((a, b) => b.deletedAt - a.deletedAt);
  const pad = props.padClassName ?? "px-6";
  return (
    <>
      {error ? (
        <p role="alert" className={cn(pad, "py-2 text-sm text-destructive-foreground")}>
          {error}
        </p>
      ) : null}
      {list && items.length === 0 ? <p className={cn(pad, "py-6 text-sm text-muted-foreground")}>Empty</p> : null}
      <ul>
        {items.map((item) => (
          <li key={item.key} className={cn("flex flex-col gap-2 py-2.5 text-sm", props.itemClassName)}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              {item.provider === "claude" ? (
                <ClaudeAI aria-hidden className="size-3.5 shrink-0" />
              ) : (
                <OpenAI aria-hidden className="size-3.5 shrink-0 text-black dark:text-white" />
              )}
              <div className="flex min-w-0 flex-1 basis-40 flex-col">
                <span className="truncate font-medium" title={item.id}>
                  {item.name || item.id.slice(0, 8)}
                </span>
                <span className="truncate text-xs text-muted-foreground tabular-nums" title={item.account}>
                  {shortAccount(item.account)}, {formatBytes(item.sizeBytes)}
                  {item.threads > 1 ? `, ${plural(item.threads, "thread")}` : ""}, deleted {when(item.deletedAt)}
                </span>
                {item.problem ? <span className="truncate text-xs text-warning-foreground">{item.problem}</span> : null}
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  size="xs"
                  variant="outline"
                  title="Restores it outside your list, unlocked"
                  disabled={busyKey !== null || item.problem !== null}
                  onClick={() => void act(item, "restore")}
                >
                  <RotateCcwIcon />
                  Restore
                </Button>
                <Button
                  size="xs"
                  variant="ghost-muted"
                  disabled={busyKey !== null || confirmPurge === item.key}
                  onClick={() => setConfirmPurge(item.key)}
                >
                  <Trash2Icon />
                  Delete permanently
                </Button>
              </div>
            </div>
            {confirmPurge === item.key ? (
              <PurgeConfirm
                busy={busyKey === item.key}
                disabled={busyKey !== null}
                onCancel={() => setConfirmPurge(null)}
                onConfirm={() => void act(item, "purge")}
              />
            ) : null}
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * The second step of a permanent delete, on a line of its own under the row so a double click on
 * the first button does not land on it; its button also waits a moment before it takes a click.
 */
function PurgeConfirm(props: { busy: boolean; disabled: boolean; onCancel: () => void; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- arms the confirm button a moment after it appears
  useEffect(() => {
    const t = setTimeout(() => setArmed(true), 600);
    return () => clearTimeout(t);
  }, []);
  return (
    <div role="group" aria-label="Confirm permanent delete" className="flex flex-wrap items-center justify-end gap-2 rounded-md bg-destructive/8 px-3 py-2">
      <span className="min-w-0 flex-1 basis-40 text-xs text-destructive-foreground">This removes it for good and cannot be undone</span>
      <Button size="xs" variant="outline" disabled={props.busy} onClick={props.onCancel}>
        Cancel
      </Button>
      <Button size="xs" variant="destructive" disabled={!armed || props.disabled} onClick={props.onConfirm}>
        {props.busy ? "Deleting" : "Delete permanently"}
      </Button>
    </div>
  );
}
