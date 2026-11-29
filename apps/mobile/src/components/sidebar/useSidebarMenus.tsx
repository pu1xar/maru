// The drawer's menus (web ProjectMenus.tsx with the dialogs SessionSidebar.tsx opens from them), on a
// phone: a long press on a session row opens the session menu as a bottom sheet (Pin, Rename, Move to
// group, Copy resume command, Move to another account, Change working folder, Move to archive, Remove
// from list; an archived session offers Unarchive first, Move up and Move down in Archive, and no pin, Group or archive); a long press on
// a Group's header opens the Group menu (New session in this group, Rename, Move up, Move down,
// Delete); the Add button opens the Add menu (New session, Add existing session, New group). The
// choices that need more open their own sheet: the Groups, the accounts, the name, the working
// folder (typed as a path, FolderPathInput), the Group form and delete confirmation, the candidates.
// Every write is the web's route; the list follows over /ws, and a failure is a toast titled as the
// web titles it.
import { useRef, useState, type ReactNode } from "react";
import * as Clipboard from "expo-clipboard";
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  ArrowDownIcon,
  ArrowRightLeftIcon,
  ArrowUpIcon,
  FolderCodeIcon,
  FolderInputIcon,
  FolderOpenIcon,
  FolderOutputIcon,
  FolderPlusIcon,
  ListMinusIcon,
  ListPlusIcon,
  PencilIcon,
  PinIcon,
  PinOffIcon,
  SquarePenIcon,
  TerminalSquareIcon,
  Trash2Icon,
  UserRoundIcon,
} from "lucide-react-native";
import type { AccountInfo, Project, SessionSummary } from "@maru/shared";
import { countProjectSessions, displayName, recentCwds } from "../../../../web/src/model.ts";
import { rehomeDescription } from "../../../../web/src/lib/sessionMeta.ts";
import { fetchAccounts, type Pairing } from "../../lib/api.ts";
import {
  archiveSession,
  assignSession,
  createProject,
  deleteProject,
  moveSession,
  orderArchive,
  pinSession,
  rehomeSession,
  renameSession,
  chooseSession,
  resumeCommand,
  updateProject,
} from "../../lib/manageApi.ts";
import { archiveMoves, groupMoves } from "../../lib/sidebarModel.ts";
import { ADD_MENU, FAILED, errorText, groupChoices, sessionMenuState, type AddMenuId, type GroupForm } from "../../lib/sessionMenu.logic.ts";
import { addToast } from "../../lib/toast.ts";
import { MenuSheet, RehomeSheet, RenameSheet, type MenuEntry } from "../settings/manage/ManageSheets.tsx";
import { AddSessionSheet } from "./AddSessionSheet.tsx";
import { DeleteGroupSheet, GroupFormSheet } from "./GroupSheets.tsx";

type Dialog =
  | { kind: "session"; session: SessionSummary }
  | { kind: "moveGroup"; session: SessionSummary }
  | { kind: "moveAccount"; session: SessionSummary }
  | { kind: "rename"; session: SessionSummary }
  | { kind: "rehome"; session: SessionSummary }
  | { kind: "group"; project: Project }
  | { kind: "groupForm"; form: GroupForm }
  | { kind: "groupDelete"; project: Project; sessionCount: number }
  | { kind: "add" }
  | { kind: "addExisting" };

export interface SidebarMenus {
  openSessionMenu: (s: SessionSummary) => void;
  openGroupMenu: (p: Project) => void;
  openAddMenu: () => void;
  /** The open sheet, if any; render it once inside the drawer. */
  sheet: ReactNode;
}

// Accounts change only with the server's config, so one read serves every menu.
let accountsRead: Promise<AccountInfo[]> | null = null;

export function useSidebarMenus(props: {
  pairing: Pairing;
  sessions: ReadonlyMap<string, SessionSummary>;
  projects: readonly Project[];
  now: number;
  /** The Add menu's New session (no Group named) and a Group's New session in this group. */
  onNewSession: (projectId?: string) => void;
  /** A session moved to another account lives under a new key. */
  onRekey: (from: string, to: string) => void;
  onReorderGroups: (ids: string[]) => void;
}): SidebarMenus {
  const { pairing } = props;
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [accounts, setAccounts] = useState<AccountInfo[]>([]);
  const accountsAsked = useRef(false);
  const close = () => setDialog(null);
  const fail = (title: string) => (err: unknown) => addToast({ type: "error", title, description: errorText(err) });

  // The accounts are read when a menu first opens (the web reads them when the sidebar mounts).
  const readAccounts = () => {
    if (accountsAsked.current) return;
    accountsAsked.current = true;
    accountsRead ??= fetchAccounts(pairing).catch((err: unknown) => {
      accountsRead = null;
      throw err;
    });
    accountsRead.then(setAccounts, () => {
      // The account move stays empty; the other actions do not need it.
      accountsAsked.current = false;
    });
  };

  // While a menu is open its session is looked up again, so a change from another client shows.
  const live = (s: SessionSummary) => props.sessions.get(s.key) ?? s;

  const sessionMenu = (stale: SessionSummary): ReactNode => {
    const s = live(stale);
    const m = sessionMenuState(s, props.projects, accounts);
    const act = (run: () => void) => () => {
      close();
      run();
    };
    const entries: MenuEntry[] = [];
    if (m.archived) {
      entries.push({ key: "unarchive", label: "Unarchive", icon: ArchiveRestoreIcon, onPress: act(() => archiveSession(pairing, { provider: s.provider, id: s.id, archived: false }).catch(fail(FAILED.archive(false)))) });
      const { up, down } = archiveMoves(props.sessions.values(), s.key);
      const move = (keys: string[] | null) => act(() => keys && orderArchive(pairing, { keys }).catch(fail(FAILED.reorder)));
      entries.push({ key: "archiveUp", label: "Move up", icon: ArrowUpIcon, disabled: !up, onPress: move(up) });
      entries.push({ key: "archiveDown", label: "Move down", icon: ArrowDownIcon, disabled: !down, onPress: move(down) });
    } else {
      entries.push({
        key: "pin",
        label: m.pinned ? "Unpin" : "Pin",
        icon: m.pinned ? PinOffIcon : PinIcon,
        onPress: act(() => pinSession(pairing, { provider: s.provider, id: s.id, pinned: !m.pinned }).catch(fail(FAILED.pin(!m.pinned)))),
      });
    }
    entries.push({ key: "rename", label: "Rename", icon: PencilIcon, onPress: () => setDialog({ kind: "rename", session: s }) });
    if (!m.archived) entries.push({ key: "moveGroup", label: "Move to group", icon: FolderInputIcon, onPress: () => setDialog({ kind: "moveGroup", session: s }) });
    entries.push({
      key: "resume",
      label: "Copy resume command",
      icon: TerminalSquareIcon,
      onPress: act(() => {
        resumeCommand(pairing, { provider: s.provider, account: s.account, id: s.id })
          .then(async (r) => {
            await Clipboard.setStringAsync(r.command);
            addToast({ type: "success", title: "Copied resume command", description: r.command });
          })
          .catch(fail(FAILED.resume));
      }),
    });
    entries.push({ key: "moveAccount", label: "Move to another account", icon: ArrowRightLeftIcon, disabled: m.otherAccounts.length === 0, onPress: () => setDialog({ kind: "moveAccount", session: s }) });
    if (m.canRehome) entries.push({ key: "rehome", label: "Change working folder", icon: FolderOpenIcon, onPress: () => setDialog({ kind: "rehome", session: s }) });
    if (!m.archived) {
      entries.push({ key: "archive", label: "Move to archive", icon: ArchiveIcon, onPress: act(() => archiveSession(pairing, { provider: s.provider, id: s.id, archived: true }).catch(fail(FAILED.archive(true)))) });
    }
    entries.push({ key: "remove", label: "Remove from list", icon: ListMinusIcon, onPress: act(() => chooseSession(pairing, { provider: s.provider, id: s.id, chosen: false }).catch(fail(FAILED.removeFromList))) });
    return <MenuSheet open title={displayName(s)} entries={entries} onClose={close} />;
  };

  const moveGroupSheet = (stale: SessionSummary): ReactNode => {
    const s = live(stale);
    const current = sessionMenuState(s, props.projects, accounts).currentGroup;
    const groups = groupChoices(props.projects);
    const assign = (projectId: string | null) => () => {
      close();
      assignSession(pairing, { provider: s.provider, id: s.id, projectId }).catch(fail(FAILED.assign(projectId)));
    };
    const entries: MenuEntry[] =
      groups.length === 0
        ? [{ key: "none", label: "No groups", icon: FolderCodeIcon, disabled: true, onPress: close }]
        : groups.map((g) => ({ key: g.id, label: g.name, icon: FolderCodeIcon, detail: g.id === current ? "Current" : null, onPress: g.id === current ? close : assign(g.id) }));
    entries.push({ key: "unsorted", label: "Move to Unsorted", icon: FolderOutputIcon, disabled: current === null, onPress: assign(null) });
    return <MenuSheet open title="Move to group" description={displayName(s)} entries={entries} onClose={close} />;
  };

  const moveAccountSheet = (stale: SessionSummary): ReactNode => {
    const s = live(stale);
    const targets = sessionMenuState(s, props.projects, accounts).otherAccounts;
    const entries: MenuEntry[] = targets.map((a) => ({
      key: a.id,
      label: a.id,
      icon: UserRoundIcon,
      onPress: () => {
        close();
        moveSession(pairing, { provider: s.provider, id: s.id, from: s.account, to: a.id }).then(
          (r) => {
            addToast({ type: "success", title: `Moved to ${a.id}`, description: r.resumeCommand });
            // The key carries the account; the open screen follows the session under its new key.
            props.onRekey(s.key, `${s.provider}:${a.id}:${s.id}`);
          },
          fail("Could not move to another account"),
        );
      },
    }));
    return <MenuSheet open title="Move to another account" description={displayName(s)} entries={entries} onClose={close} />;
  };

  const groupMenu = (stale: Project): ReactNode => {
    const project = props.projects.find((p) => p.id === stale.id) ?? stale;
    const { up, down } = groupMoves(props.projects, project.id);
    const act = (run: () => void) => () => {
      close();
      run();
    };
    const entries: MenuEntry[] = [
      { key: "new", label: "New session in this group", icon: SquarePenIcon, onPress: act(() => props.onNewSession(project.id)) },
      { key: "rename", label: "Rename", icon: PencilIcon, onPress: () => setDialog({ kind: "groupForm", form: { kind: "rename", project } }) },
      { key: "up", label: "Move up", icon: ArrowUpIcon, disabled: !up, onPress: act(() => up && props.onReorderGroups(up)) },
      { key: "down", label: "Move down", icon: ArrowDownIcon, disabled: !down, onPress: act(() => down && props.onReorderGroups(down)) },
      {
        key: "delete",
        label: "Delete",
        icon: Trash2Icon,
        destructive: true,
        // Counted once: the sessions return to Unsorted over /ws before the reply arrives.
        onPress: () => setDialog({ kind: "groupDelete", project, sessionCount: countProjectSessions([...props.sessions.values()], project.id) }),
      },
    ];
    return <MenuSheet open title={project.name} entries={entries} onClose={close} />;
  };

  const addMenu = (): ReactNode => {
    const ICON = { new: SquarePenIcon, existing: ListPlusIcon, group: FolderPlusIcon } as const;
    const run: Record<AddMenuId, () => void> = {
      new: () => {
        close();
        props.onNewSession();
      },
      existing: () => setDialog({ kind: "addExisting" }),
      group: () => setDialog({ kind: "groupForm", form: { kind: "create" } }),
    };
    const entries: MenuEntry[] = ADD_MENU.map((m) => ({ key: m.id, label: m.label, icon: ICON[m.id], onPress: run[m.id] }));
    return <MenuSheet open title="Add" entries={entries} onClose={close} />;
  };

  let sheet: ReactNode = null;
  if (dialog) {
    switch (dialog.kind) {
      case "session":
        sheet = sessionMenu(dialog.session);
        break;
      case "moveGroup":
        sheet = moveGroupSheet(dialog.session);
        break;
      case "moveAccount":
        sheet = moveAccountSheet(dialog.session);
        break;
      case "rename":
        sheet = (
          <RenameSheet
            open
            initial={dialog.session.name ?? displayName(dialog.session)}
            onClose={close}
            onSave={async (name) => {
              const s = dialog.session;
              const res = await renameSession(pairing, { provider: s.provider, account: s.account, id: s.id, name });
              // A session a process holds open is named in maru only, and the reply's notice says so.
              if (res.notice) addToast({ type: "info", title: "Renamed", description: res.notice });
            }}
          />
        );
        break;
      case "rehome":
        sheet = (
          <RehomeSheet
            open
            pairing={pairing}
            session={dialog.session}
            folders={recentCwds(props.sessions.values())}
            onClose={close}
            onSave={async (cwd) => {
              const s = dialog.session;
              const r = await rehomeSession(pairing, { provider: "claude", account: s.account, id: s.id, cwd });
              addToast({ type: "success", title: "Working folder changed", description: rehomeDescription(r) });
            }}
          />
        );
        break;
      case "group":
        sheet = groupMenu(dialog.project);
        break;
      case "groupForm":
        sheet = (
          <GroupFormSheet
            form={dialog.form}
            onClose={close}
            onSubmit={(name) => (dialog.form.kind === "create" ? createProject(pairing, { name }) : updateProject(pairing, dialog.form.project.id, { name }))}
          />
        );
        break;
      case "groupDelete":
        sheet = <DeleteGroupSheet project={dialog.project} sessionCount={dialog.sessionCount} onClose={close} onDelete={() => deleteProject(pairing, dialog.project.id)} />;
        break;
      case "add":
        sheet = addMenu();
        break;
      case "addExisting":
        sheet = <AddSessionSheet pairing={pairing} now={props.now} onClose={close} />;
        break;
    }
  }

  return {
    openSessionMenu: (s) => {
      readAccounts();
      setDialog({ kind: "session", session: s });
    },
    openGroupMenu: (project) => setDialog({ kind: "group", project }),
    openAddMenu: () => setDialog({ kind: "add" }),
    sheet,
  };
}
