// What the drawer's session menu, Group menu, Add menu and their confirmations say and offer (web
// ProjectMenus.tsx, ProjectDialogs.tsx, SessionManageDialogs.tsx, AddSessionDialog.tsx). React
// Native-free so the rules are tested apart from the sheets (components/sidebar/useSidebarMenus.tsx).
import type { AccountInfo, DeletePreviewItem, Project, SessionSummary } from "@maru/shared";
import { TRASH_THRESHOLD_BYTES } from "../../../../packages/shared/src/sessionManage.ts";
import { formatSize } from "../../../web/src/components/settings/parts.logic.ts";
import { STATUS_LABEL, relativeTime, shortPath, sortProjects } from "../../../web/src/model.ts";
import { plural } from "../../../web/src/lib/plural.ts";

/** What the session menu shows for one session (web SessionActionMenu). */
export interface SessionMenuState {
  archived: boolean;
  pinned: boolean;
  /** The Group the session sits in; a Group the list does not know counts as Unsorted (null). */
  currentGroup: string | null;
  /** The accounts of its provider it could move to. */
  otherAccounts: AccountInfo[];
  /** Change working folder is a Claude action. */
  canRehome: boolean;
}

export function sessionMenuState(s: SessionSummary, projects: readonly Project[], accounts: readonly AccountInfo[]): SessionMenuState {
  return {
    archived: s.archivedAt != null,
    pinned: s.pinPosition != null,
    currentGroup: s.projectId != null && projects.some((p) => p.id === s.projectId) ? s.projectId : null,
    otherAccounts: accounts.filter((a) => a.provider === s.provider && a.id !== s.account),
    canRehome: s.provider === "claude",
  };
}

/** The Groups in display order for the Move to group list. */
export function groupChoices(projects: readonly Project[]): Project[] {
  return sortProjects(projects);
}

/** The failure toasts' titles, the web's words. */
export const FAILED = {
  pin: (pinned: boolean) => (pinned ? "Could not pin" : "Could not unpin"),
  archive: (archived: boolean) => (archived ? "Could not move to Archive" : "Could not unarchive"),
  assign: (projectId: string | null) => (projectId ? "Could not move to the group" : "Could not move to Unsorted"),
  removeFromList: "Could not remove from list",
  resume: "Could not build the resume command",
  reorder: "Could not reorder",
} as const;

/** The text of a failed call for a toast. */
export const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err));

// ---- Group dialogs (web ProjectFormDialog, DeleteProjectDialog) ----

export type GroupForm = { kind: "create" } | { kind: "rename"; project: Project };

/** Title, submit, busy and failure words of the Group form. */
export function groupFormCopy(form: GroupForm): { title: string; submit: string; busy: string; failure: string } {
  return form.kind === "create"
    ? { title: "New group", submit: "Create", busy: "Creating", failure: "Could not create the group" }
    : { title: "Rename group", submit: "Save", busy: "Saving", failure: "Could not rename" };
}

/** The line under the delete confirmation's title; `count` is taken when it opens. */
export function groupDeleteDescription(count: number): string {
  return count > 0 ? `${plural(count, "session")} will move to Unsorted` : "This group is empty";
}

/** A failed write shown inline: the web's `<failure>: <reason>`. */
export const inlineFailure = (failure: string, reason: string): string => `${failure}: ${reason}`;

// ---- Delete confirmation with the server's preview (web DeleteSessionDialog) ----

/** The line under "Delete session ..."; `item` and `failed` come from POST /api/session-delete/preview. */
export function deletePreviewText(item: DeletePreviewItem | null, failed: string | null): string {
  const outcome = item?.outcome ?? null;
  const bytes = item?.sizeBytes ?? null;
  if (outcome === "trash") return `Moves to Trash, ${formatSize(bytes ?? 0)}`;
  if (outcome === "purge") return `Permanently deleted right away, ${formatSize(bytes ?? 0)}. This cannot be undone`;
  if (failed) {
    return `Could not check where it goes: ${failed}. Over ${formatSize(TRASH_THRESHOLD_BYTES)} goes to Trash, otherwise it is permanently deleted right away`;
  }
  if (item?.problem) return item.problem;
  return "Checking where it goes";
}

/** The destructive button's label: where it goes once the preview is in. */
export function deleteButtonLabel(item: DeletePreviewItem | null, busy: boolean): string {
  if (busy) return "Deleting";
  return item?.outcome === "trash" ? "Move to Trash" : item?.outcome === "purge" ? "Permanently delete" : "Delete";
}

// ---- Add existing session (web AddSessionDialog) ----

/** The candidates' page size ("Show more" fetches the next). */
export const ADD_PAGE = 50;

/** The second line of a candidate's row, before its folder: time, account and a state that is not closed. */
export function candidateFacts(s: SessionSummary, now: number): string {
  return `${relativeTime(s.updatedAt, now)}, ${s.account}${s.status !== "closed" ? `, ${STATUS_LABEL[s.status]}` : ""}`;
}

export const candidateFolder = (s: SessionSummary): string => shortPath(s.cwd);

/** The footer's count: "Searching" while a page is on its way, otherwise how many of the total are shown. */
export function addCountText(loading: boolean, shown: number, total: number): string {
  return loading ? "Searching" : `${shown} / ${total}`;
}

/** The empty line of the candidates list. */
export function addEmptyText(query: string): string {
  return query ? "No matching sessions" : "No sessions to add";
}

/** The Add menu's items in the web's order. */
export const ADD_MENU = [
  { id: "new", label: "New session" },
  { id: "existing", label: "Add existing session" },
  { id: "group", label: "New group" },
] as const;
export type AddMenuId = (typeof ADD_MENU)[number]["id"];
