// The settings screen's session management. Its information and behavior follow the
// an earlier dashboard's MANAGE page (the earlier dashboard MANAGE_HTML): one row of views (All, Locked, Subagents,
// Workflows, Orphans) with their counts, one search line with the filter, the ⋮ menu's
// "Delete all except locked" and the trash, the filter result and selection deletes, the sortable table
// and its pager. The look is the app's settings page (SettingsSection and T3 parts, the table after
// T3's ui/table and DiagnosticsSettings). Local change: the rows are every session of every
// account, in the user's list or not, and the orphans (DESIGN.md 6d, 6); each write goes to this
// app's server one session at a time (sessionManage.ts); the dashboard's message log and T3 link
// give way to the conversation view. The table is a size container (`manage`): its columns fold by
// its own width (ManageRows.tsx). Selection (Gmail's way): the header box takes the page, "Select
// all N matching" takes every row the view, search and filter match on every page, and the
// selection bar covers the table's head row, so it neither pushes the table nor leaves the screen.
import type { AccountInfo, DeleteUnitResult, OrphanList, SessionAgentsResponse, SessionSummary, SessionUnits, UnitRow } from "@maru/shared";
import { TRASH_THRESHOLD_BYTES } from "@maru/shared";
import { ArrowDownIcon, ArrowUpIcon, CheckIcon, FunnelIcon, MoreHorizontalIcon, SearchIcon, Trash2Icon, XIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";
import { refreshSessionSummary } from "~/lib/sessionViewState";
import { cn } from "~/lib/utils";
import { displayName } from "~/model";
import {
  chooseSession,
  deleteOrphan,
  deleteSession,
  deleteUnit,
  describeError,
  fetchAccounts,
  fetchAllCandidates,
  fetchAllUnits,
  fetchOrphans,
  fetchSessionUnits,
  moveSession,
  previewDelete,
  renameSession,
  resumeCommand,
} from "~/projectsApi";
import { RehomeFolderDialog } from "../../RehomeFolderDialog";
import { DeleteSessionDialog, refreshTrash, useTrash } from "../../SessionManageDialogs";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { Checkbox } from "../../ui/checkbox";
import { Input } from "../../ui/input";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../../ui/menu";
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";
import { Spinner } from "../../ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../ui/table";
import { toastManager } from "../../ui/toast";
import { ToggleGroup, ToggleGroupItem } from "../../ui/toggle-group";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { BulkRunDialog, type BulkJob, type BulkPlan } from "../BulkRunDialog";
import {
  DEFAULT_MANAGE_SORT,
  facetCount,
  filterActive,
  filterOfFields,
  inView,
  matchesRow,
  matchesUnit,
  nextManageSort,
  pageOf,
  pruneSelection,
  rowAccount,
  rowActive,
  rowDeletable,
  rowId,
  rowLocked,
  rowName,
  rowPath,
  rowProvider,
  rowSize,
  sessionLevelRows,
  shortAccount,
  sliderMaxKb,
  sortRows,
  sortUnits,
  tildePath,
  unitDeletable,
  unitGroupKey,
  unitKey,
  unitKindOfView,
  unitLabelsOf,
  viewNoun,
  visibleSelection,
  bulkNoun,
  migrateManageView,
  otherViewsHint,
  viewCounts,
  viewMatchCounts,
  DEFAULT_MANAGE_VIEW,
  MANAGE_VIEWS,
  MANAGE_VIEW_LABEL,
  type ManageFilter,
  type ManageRow,
  type ManageSort,
  type ManageSortKey,
  type ManageView,
} from "../manageModel";
import { Pager, formatSize } from "../parts";
import { SettingsSection } from "../settingsLayout";
import { DeleteUnitDialog, EMPTY_FIELDS, FilterForm, TrashModal, type FilterFields } from "./ManagePopovers";
import { CELL, FIRST_CELL, HIDE_ACCOUNT, HIDE_ID, HIDE_SIZE, HIDE_TS, LAST_CELL, SessionRowView, UnitRowView, type UnitLabel } from "./ManageRows";
import { plural } from "../../../lib/plural.ts";

const PAGE_SIZE = 100;
/** The 세션 관리 search, kept across tab switches while the page lives. */
let keptQuery = "";
const VIEW_KEY = "maru_manage_view";
/** Read once to carry an earlier build's two-part choice (view and level) into the one view, then removed. */
const OLD_LEVEL_KEY = "maru_manage_level";

/** The remembered view; an earlier build's stored values are carried over (migrateManageView). */
function readStoredView(): ManageView {
  try {
    const v = migrateManageView(window.localStorage.getItem(VIEW_KEY), window.localStorage.getItem(OLD_LEVEL_KEY));
    window.localStorage.setItem(VIEW_KEY, v);
    window.localStorage.removeItem(OLD_LEVEL_KEY);
    return v;
  } catch {
    return DEFAULT_MANAGE_VIEW;
  }
}

function store(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage blocked: the choice holds for this page only.
  }
}

type DeleteResult = { kind: "session"; outcome: "trashed" | "deleted"; sizeBytes: number; threads: number } | { kind: "orphan"; freedBytes: number };

/** Deletes one row: a session through the trash rule, an orphan for good. */
async function deleteRow(r: ManageRow): Promise<DeleteResult> {
  if (r.kind === "session") {
    const s = r.session;
    const d = await deleteSession({ provider: s.provider, account: s.account, id: s.id });
    return { kind: "session", outcome: d.outcome, sizeBytes: d.sizeBytes, threads: d.ids.length };
  }
  const o = r.orphan;
  const d = await deleteOrphan({ provider: o.provider, account: o.account, id: o.id });
  return { kind: "orphan", freedBytes: d.freedBytes };
}



const TRASH_NOTE = `Sessions over ${TRASH_THRESHOLD_BYTES / 1048576} MB go to Trash, the rest are permanently deleted right away`;

/** One noun in the singular per view, for the counts under the table. */
const VIEW_NOUN_ONE: Record<ManageView, string> = { all: "session", locked: "locked session", subagents: "subagent", workflows: "workflow", orphans: "orphan" };

/** A load error by the source that failed, so each says what could not be read. */
type LoadErrors = Partial<Record<"candidates" | "orphans" | "units", string>>;

/** The item a keyboard user lands on after a delete: the row's next sibling, else the previous, else the table head. */
function neighborKey(key: string, siblings: readonly string[]): string {
  const i = siblings.indexOf(key);
  return siblings[i + 1] ?? siblings[i - 1] ?? "";
}

/** Names for the units of one session, from its session-agents list (unitLabelsOf). */
async function fetchUnitLabels(account: string, id: string): Promise<Map<string, UnitLabel>> {
  const res = await fetch(`/api/session-agents?${new URLSearchParams({ key: `claude:${account}:${id}` })}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return unitLabelsOf((await res.json()) as SessionAgentsResponse);
}

/** The session table section under the usage section (SettingsView), with its dialogs. */
export function ManageSection(props: {
  listed: SessionSummary[];
  now: number;
  /** A session (`account:id`) whose subagents the page opens with, from the address. */
  focus: string | null;
  onOpenSession: (session: SessionSummary) => void;
  onRekey: (from: string, to: string, familyIds?: readonly string[]) => void;
}) {
  const { listed } = props;

  // ---- Data: the list over /ws; candidates, orphans and units read here, again after writes ----
  const [candidates, setCandidates] = useState<SessionSummary[] | null>(null);
  const [orphans, setOrphans] = useState<OrphanList | null>(null);
  const [units, setUnits] = useState<UnitRow[] | null>(null);
  const [subtreeBytes, setSubtreeBytes] = useState<Record<string, number> | null>(null);
  const [accounts, setAccounts] = useState<AccountInfo[]>([]);
  const [errors, setErrors] = useState<LoadErrors>({});
  const seq = useRef({ c: 0, o: 0, u: 0 });
  const failed = (source: keyof LoadErrors, what: string) => (err: unknown) => setErrors((prev) => ({ ...prev, [source]: `${what}: ${describeError(err)}` }));
  const cleared = (source: keyof LoadErrors) => setErrors((prev) => (prev[source] === undefined ? prev : { ...prev, [source]: undefined }));
  const reloadCandidates = () => {
    const mine = ++seq.current.c;
    fetchAllCandidates()
      .then((all) => {
        if (mine !== seq.current.c) return;
        setCandidates(all);
        cleared("candidates");
      })
      .catch(failed("candidates", "Could not load sessions outside the list"));
  };
  const reloadOrphans = () => {
    const mine = ++seq.current.o;
    fetchOrphans()
      .then((o) => {
        if (mine !== seq.current.o) return;
        setOrphans(o);
        cleared("orphans");
      })
      .catch(failed("orphans", "Could not load orphans"));
  };
  const reloadUnits = () => {
    const mine = ++seq.current.u;
    fetchAllUnits()
      .then((u) => {
        if (mine !== seq.current.u) return;
        setUnits(u.units);
        setSubtreeBytes(u.subtreeBytes);
        cleared("units");
      })
      .catch(failed("units", "Could not load subagents and workflows"));
  };
  const listedKeys = useMemo(() => listed.filter((s) => !s.parentKey).map((s) => s.key).sort().join("\n"), [listed]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the server's candidates when the list's membership changes
  useEffect(() => {
    reloadCandidates();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listedKeys]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads orphans, units and accounts once on mount
  useEffect(() => {
    reloadOrphans();
    reloadUnits();
    refreshTrash();
    fetchAccounts().then(setAccounts).catch(() => {
      // The account move then offers no target; the rest works without it.
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const reloadAll = () => {
    reloadCandidates();
    reloadOrphans();
    reloadUnits();
  };

  // ---- View, filters, sort, page ----
  const [view, setViewState] = useState<ManageView>(() => (props.focus ? "subagents" : readStoredView()));
  const [parent, setParent] = useState<string | null>(props.focus);
  // The search survives a tab switch and closing settings (user request), for this page.
  // A focus screen (one session's subagents) starts clean; the kept search is for the plain list.
  const [query, setQueryState] = useState(() => (props.focus ? "" : keptQuery));
  const setQuery = (next: string) => {
    keptQuery = next;
    setQueryState(next);
  };
  const [fields, setFields] = useState<FilterFields>(EMPTY_FIELDS);
  const [sort, setSort] = useState<ManageSort>(DEFAULT_MANAGE_SORT);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [popover, setPopover] = useState<"filter" | "bulk" | null>(null);
  const [trashOpen, setTrashOpen] = useState(false);
  // What the last write did, shown on the page itself: a toast would sit over the header controls.
  const [notice, setNotice] = useState<{ title: string; detail?: string } | null>(null);
  // The range selection's start: the row last clicked.
  const anchor = useRef<string | null>(null);
  // Where focus goes once a delete's dialog has closed: a row key, "" for the first row or the head.
  // A delete that went through sets it (`focusAfter`); the item next to a single row is noted when its dialog opens (`neighbor`).
  const focusAfter = useRef<string | null>(null);
  const neighbor = useRef<string | null>(null);
  // The row whose delete dialog is open: a dialog closed without deleting hands focus back to that row's menu button.
  const opener = useRef<string | null>(null);
  const tableBox = useRef<HTMLDivElement>(null);
  const pagerBox = useRef<HTMLDivElement>(null);

  const setView = (v: ManageView) => {
    setViewState(v);
    store(VIEW_KEY, v);
    setPage(1);
    setSelected(new Set());
    anchor.current = null;
    setParent(null);
    setPopover(null);
  };

  const filter: ManageFilter = filterOfFields(query, fields);
  const facets = facetCount(filter);

  const allRows = useMemo(() => sessionLevelRows(listed, candidates ?? [], orphans?.sessions ?? [], subtreeBytes), [listed, candidates, orphans, subtreeBytes]);
  const viewRows = allRows.filter((r) => inView(r, view));
  const unitKind = unitKindOfView(view);
  const unitRows = units ?? [];

  // Narrowed to one session, its units are named by its session-agents list (null while reading
  // or when the list cannot be read: the rows then show their ids). The name column sorts and the
  // search matches by that name, as the rows show it.
  const [unitLabels, setUnitLabels] = useState<{ parent: string; labels: Map<string, UnitLabel> } | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the narrowed session's unit names from the server
  useEffect(() => {
    if (!parent || !unitKind) return;
    const [account, ...rest] = parent.split(":");
    if (!account || !rest.length) return;
    let live = true;
    fetchUnitLabels(account, rest.join(":"))
      .then((labels) => live && setUnitLabels({ parent, labels }))
      .catch(() => {
        // The rows fall back to their unit ids.
      });
    return () => {
      live = false;
    };
  }, [parent, unitKind, units]);
  const labelsNow = parent && unitLabels?.parent === parent ? unitLabels.labels : null;
  const shownUnitName = parent ? (u: UnitRow) => labelsNow?.get(u.unitId)?.title ?? u.unitId : undefined;

  const kindUnits = unitKind ? unitRows.filter((u) => u.kind === unitKind) : [];
  const matchedRows = unitKind ? [] : sortRows(viewRows.filter((r) => matchesRow(r, filter)), sort);
  const matchedUnits = unitKind ? sortUnits(kindUnits.filter((u) => matchesUnit(u, filter, parent, shownUnitName)), sort, shownUnitName) : [];
  const total = unitKind ? kindUnits.length : viewRows.length;
  const matched = unitKind ? matchedUnits.length : matchedRows.length;
  const rowsRead = candidates !== null && orphans !== null;
  const counts = viewCounts(allRows, units, rowsRead);
  const rowsPage = pageOf(matchedRows, page, PAGE_SIZE);
  const unitsPage = pageOf(matchedUnits, page, PAGE_SIZE);
  const pageView = unitKind ? unitsPage : rowsPage;
  const maxKb = sliderMaxKb(allRows.map(rowSize));
  const accountOptions = [
    ...new Set([
      ...accounts.filter((a) => fields.provider === "all" || a.provider === fields.provider).map((a) => a.id),
      ...allRows.filter((r) => fields.provider === "all" || rowProvider(r) === fields.provider).map(rowAccount),
    ]),
  ].sort();

  // Sessions and units known by key, for parent names, folders and the size cell's link.
  const sessionByUnitKey = useMemo(() => {
    const m = new Map<string, SessionSummary>();
    for (const r of allRows) if (r.kind === "session" && r.session.provider === "claude") m.set(unitGroupKey(r.session.account, r.session.id), r.session);
    return m;
  }, [allRows]);
  const unitKindsBySession = useMemo(() => {
    const m = new Map<string, { subagent: number; workflow: number }>();
    for (const u of unitRows) {
      const k = unitGroupKey(u.account, u.id);
      const c = m.get(k) ?? { subagent: 0, workflow: 0 };
      c[u.kind]++;
      m.set(k, c);
    }
    return m;
  }, [unitRows]);

  // ---- Selection: the deletable rows and units the view, search and filter match, on any page; what
  // they stop matching leaves the selection, so a delete never counts an item the table does not list ----
  const shownRows = unitKind ? [] : matchedRows;
  const selectedRows = visibleSelection(shownRows, selected);
  const selectedUnits = unitKind ? matchedUnits.filter((u) => unitDeletable(u) && selected.has(unitKey(u))) : [];
  const selectableKeys = unitKind ? matchedUnits.filter(unitDeletable).map(unitKey) : matchedRows.filter(rowDeletable).map((r) => r.key);
  const selectedCount = unitKind ? selectedUnits.length : selectedRows.length;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- drops selected items the table stops listing (search, facet, view, a delete elsewhere)
  const knownKeys = useMemo(() => new Set([...allRows.map((r) => r.key), ...unitRows.map(unitKey)]), [allRows, unitRows]);
  useEffect(() => {
    const kept = unitKind
      ? (() => {
          const live = new Set(selectableKeys);
          const next = new Set([...selected].filter((k) => live.has(k) || !knownKeys.has(k)));
          return next.size === selected.size ? null : next;
        })()
      : pruneSelection(selected, shownRows, knownKeys);
    if (kept) setSelected(kept);
  });
  const pageKeys = unitKind
    ? unitsPage.rows.filter(unitDeletable).map(unitKey)
    : rowsPage.rows.filter(rowDeletable).map((r) => r.key);
  const pageAllSelected = pageKeys.length > 0 && pageKeys.every((k) => selected.has(k));
  const toggle = (keys: string[], on: boolean) => {
    if (on) setNotice(null);
    setSelected((prev) => {
      const next = new Set(prev);
      for (const k of keys) {
        if (on) next.add(k);
        else next.delete(k);
      }
      return next;
    });
  };
  /** A box clicked; with Shift, every selectable item between it and the last click joins or leaves with it. */
  const pick = (key: string, on: boolean, shift: boolean) => {
    const from = anchor.current === null ? -1 : selectableKeys.indexOf(anchor.current);
    const to = selectableKeys.indexOf(key);
    if (shift && from >= 0 && to >= 0) toggle(selectableKeys.slice(Math.min(from, to), Math.max(from, to) + 1), on);
    else toggle([key], on);
    anchor.current = key;
  };
  const clearSelection = () => {
    setSelected(new Set());
    anchor.current = null;
  };
  const unlockedAll = allRows.filter(rowDeletable);

  // ---- Dialogs ----
  const [bulk, setBulk] = useState<{ seq: number; open: boolean; job: BulkJob<ManageRow, DeleteResult> } | null>(null);
  // The folder dialog (typed path with the subfolders listed, 6z), mounted until it has closed.
  const [rehoming, setRehoming] = useState<{ seq: number; session: SessionSummary } | null>(null);
  const [deleting, setDeleting] = useState<{ seq: number; open: boolean; session: SessionSummary } | null>(null);
  const [unitDelete, setUnitDelete] = useState<{ seq: number; open: boolean; unit: UnitRow } | null>(null);
  const [unitBulk, setUnitBulk] = useState<{ seq: number; open: boolean; job: BulkJob<UnitRow, DeleteUnitResult> } | null>(null);
  /** Where each session's delete goes, asked of the server (orphans always go for good). */
  const planDeletes = async (items: readonly ManageRow[]): Promise<BulkPlan[]> => {
    const sessions = items.filter((r) => r.kind === "session");
    const read = sessions.length
      ? (await previewDelete(sessions.map((r) => ({ provider: rowProvider(r), account: rowAccount(r), id: rowId(r) })))).items
      : [];
    const byId = new Map(read.map((i) => [`${i.provider}:${i.account}:${i.id}`, i]));
    return items.map((r): BulkPlan => {
      if (r.kind === "orphan") return { tag: "permanent", bytes: r.orphan.sizeBytes, note: "Leftover files, always deleted for good" };
      const i = byId.get(`${rowProvider(r)}:${rowAccount(r)}:${rowId(r)}`);
      return i ? { tag: i.outcome === "trash" ? "trash" : i.outcome === "purge" ? "permanent" : null, bytes: i.sizeBytes, note: i.problem } : { tag: null, bytes: null };
    });
  };
  const startBulk = (title: string, notes: string[], items: ManageRow[]) => {
    setPopover(null);
    setBulk((prev) => ({
      seq: (prev?.seq ?? 0) + 1,
      open: true,
      job: {
        title,
        description: [...notes, ...(items.some((r) => r.kind === "session") ? [TRASH_NOTE] : [])].join(". "),
        confirmLabel: "Delete",
        items,
        label: (r) => rowName(r) ?? `${rowId(r).slice(0, 8)} (no transcript)`,
        sublabel: (r) => [shortAccount(rowAccount(r)), tildePath(rowPath(r))].join(", "),
        plan: planDeletes,
        run: deleteRow,
        detail: (d) =>
          d.kind === "orphan"
            ? `Orphan permanently deleted, ${formatSize(d.freedBytes)}`
            : `${d.outcome === "trashed" ? "Moved to Trash" : "Permanently deleted"}, ${formatSize(d.sizeBytes)}${d.threads > 1 ? `, ${plural(d.threads, "thread")}` : ""}`,
        tag: (d) => (d.kind === "session" && d.outcome === "trashed" ? "trash" : "permanent"),
        openTrash: () => setTrashOpen(true),
        onFinished: (results) => {
          toggle(results.filter((x) => x.ok).map((x) => x.item.key), false);
          focusAfter.current = neighbor.current ?? "";
          neighbor.current = null;
          refreshTrash();
          reloadAll();
        },
      },
    }));
  };
  /** The rows the selection holds as one delete, with what the selection left out when it is the whole match. */
  const deleteSelected = () => {
    neighbor.current = null;
    const everything = selectedRows.length === selectableKeys.length;
    const locked = matchedRows.filter(rowLocked).length;
    const busy = matchedRows.filter((r) => rowActive(r) && !rowLocked(r)).length;
    startBulk(
      `Delete ${plural(selectedRows.length, bulkNoun(selectedRows))}?`,
      everything ? [locked ? `${plural(locked, "locked session")} not included` : "", busy ? `${plural(busy, "running session")} not included` : ""].filter(Boolean) : [],
      selectedRows,
    );
  };
  const deleteSelectedUnits = () => {
    neighbor.current = null;
    setUnitBulk((prev) => ({
      seq: (prev?.seq ?? 0) + 1,
      open: true,
      job: {
        title: `Delete ${plural(selectedUnits.length, unitKind ?? "unit")}?`,
        description: "Permanently deleted without going through Trash",
        confirmLabel: "Delete permanently",
        items: selectedUnits,
        label: (u) => (parent ? (labelsNow?.get(u.unitId)?.title ?? u.unitId) : `${parentName(u.account, u.id, u.name)}, ${u.unitId}`),
        sublabel: (u) => `${shortAccount(u.account)}, ${plural(u.files, "file")}`,
        plan: async (items) => items.map((u): BulkPlan => ({ tag: "permanent", bytes: u.sizeBytes })),
        run: (u) => deleteUnit({ provider: "claude", account: u.account, id: u.id, kind: u.kind, unitId: u.unitId }),
        detail: (d) => `Permanently deleted, ${formatSize(d.freedBytes)}`,
        tag: () => "permanent",
        onFinished: (results) => {
          toggle(results.filter((x) => x.ok).map((x) => unitKey(x.item)), false);
          focusAfter.current = neighbor.current ?? "";
          neighbor.current = null;
          reloadUnits();
        },
      },
    }));
  };
  const deleteAllUnlocked = () => {
    neighbor.current = null;
    const locked = allRows.filter(rowLocked).length;
    const busy = allRows.filter((r) => rowActive(r) && !rowLocked(r)).length;
    startBulk(
      `Delete all ${plural(unlockedAll.length, "unlocked session")}?`,
      [locked ? `${plural(locked, "locked session")} stay` : "", busy ? `${plural(busy, "running session")} skipped` : ""].filter(Boolean),
      unlockedAll,
    );
  };
  /**
   * Focus once a delete's dialog has closed: after a delete, the item that took the row's place (its
   * trigger is gone, so the dialog could return focus nowhere); after a cancel or Escape, the menu
   * button of the row that opened it.
   */
  const restoreFocus = () => {
    const target = focusAfter.current;
    const from = opener.current;
    focusAfter.current = null;
    opener.current = null;
    if (target === null && from === null) return;
    requestAnimationFrame(() => {
      const box = tableBox.current;
      if (!box) return;
      const rowOf = (key: string) =>
        Array.from(box.querySelectorAll<HTMLElement>("tr[data-manage-row], tr[data-manage-unit]")).find((r) => (r.dataset.manageRow ?? r.dataset.manageUnit) === key);
      if (target === null) {
        rowOf(from!)?.querySelector<HTMLElement>('button[aria-label$=" actions"]')?.focus();
        return;
      }
      const first = box.querySelector<HTMLElement>("tbody tr [data-focus-target]");
      ((target ? rowOf(target)?.querySelector<HTMLElement>("[data-focus-target]") : null) ?? first ?? box.querySelector<HTMLElement>("thead button"))?.focus();
    });
  };

  // ---- Row actions ----
  // Lock, list and rename show their result in the row itself, and a delete, a move or a copy in the
  // notice line under the toolbar, so only a failure gets a toast: the app's toasts sit over this
  // page's header controls for a few seconds.
  const toastFail = (title: string) => (err: unknown) => toastManager.add({ type: "error", title, description: describeError(err) });
  const rowActions = (r: ManageRow) => {
    const s = r.kind === "session" ? r.session : null;
    const unitCounts = s ? unitKindsBySession.get(unitGroupKey(s.account, s.id)) : undefined;
    return {
      onOpen: () => {
        if (s) props.onOpenSession(s);
      },
      onRename: async (name: string) => {
        if (!s) return;
        try {
          await renameSession({ provider: s.provider, account: s.account, id: s.id, name });
          reloadCandidates();
        } catch (err) {
          toastFail("Could not rename")(err);
        }
      },
      onToggleList: () => {
        if (!s || r.kind !== "session") return;
        const chosen = !r.inList;
        chooseSession({ provider: s.provider, id: s.id, chosen })
          .then(() => {
            // In the list means locked, so adding drops it from the selection (a lock cannot be deleted).
            if (chosen) toggle([r.key], false);
            reloadCandidates();
          })
          .catch(toastFail(chosen ? "Could not add to the list" : "Could not remove from the list"));
      },
      onCopyResume: () => {
        if (!s) return;
        // The menu that asked for it has closed, so the notice is the only sign the copy happened.
        resumeCommand({ provider: s.provider, account: s.account, id: s.id })
          .then((cmd) => writeTextToClipboard(cmd.command).then(() => cmd))
          .then((cmd) => setNotice({ title: "Copied resume command", detail: cmd.command }))
          .catch(toastFail("Could not copy the resume command"));
      },
      onMove: (to: string) => {
        if (!s) return;
        moveSession({ provider: s.provider, id: s.id, from: s.account, to })
          .then((m) => {
            setNotice({ title: `Moved to ${to}`, detail: m.resumeCommand });
            props.onRekey(s.key, `${s.provider}:${to}:${s.id}`, m.ids);
            reloadAll();
          })
          .catch(toastFail("Could not move to another account"));
      },
      onRehome: () => {
        if (s) setRehoming((prev) => ({ seq: (prev?.seq ?? 0) + 1, session: s }));
      },
      onDelete: () => {
        neighbor.current = neighborKey(r.key, rowsPage.rows.map((x) => x.key));
        opener.current = r.key;
        if (s) setDeleting((prev) => ({ seq: (prev?.seq ?? 0) + 1, open: true, session: s }));
        else startBulk("Delete orphan?", ["Permanently deleted, not moved to Trash"], [r]);
      },
      units: s && unitCounts ? unitCounts : null,
      onShowUnits: (kind: "subagent" | "workflow") => {
        if (!s) return;
        const next: ManageView = kind === "subagent" ? "subagents" : "workflows";
        setViewState(next);
        store(VIEW_KEY, next);
        setParent(unitGroupKey(s.account, s.id));
        setPage(1);
        setSelected(new Set());
        anchor.current = null;
      },
    };
  };

  // ---- Unit level: the parent filter's banner, with the subtree totals ----
  const [parentDetail, setParentDetail] = useState<SessionUnits | { error: string } | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the filtered parent's subtree totals from the server
  useEffect(() => {
    setParentDetail(null);
    if (!parent) return;
    const [account, ...rest] = parent.split(":");
    if (!account || !rest.length) return;
    let live = true;
    fetchSessionUnits(account, rest.join(":"))
      .then((d) => live && setParentDetail(d))
      .catch((err: unknown) => live && setParentDetail({ error: describeError(err) }));
    return () => {
      live = false;
    };
  }, [parent, units]);
  const parentName = (account: string, id: string, fallback: string | null) => {
    const s = sessionByUnitKey.get(unitGroupKey(account, id));
    return s ? displayName(s) : fallback || id.slice(0, 8);
  };

  const trash = useTrash();
  const trashCount = trash?.items.length ?? 0;
  // What the view needs read: a source that failed says so here, one still reading says Loading.
  const needs: Array<keyof LoadErrors> = unitKind ? ["units"] : view === "orphans" ? ["orphans"] : view === "locked" ? ["candidates"] : ["candidates", "orphans"];
  const readOf = { candidates, orphans, units } as const;
  const needFailed = needs.find((k) => errors[k] !== undefined);
  const needLoading = needs.some((k) => readOf[k] === null && errors[k] === undefined);
  const emptyText = needFailed
    ? "Could not read this view, see the message above"
    : needLoading
      ? unitKind
        ? "Loading units"
        : "Loading"
      : unitKind
        ? `No ${MANAGE_VIEW_LABEL[view].toLowerCase()}`
        : view === "all"
          ? "No sessions"
          : `No ${MANAGE_VIEW_LABEL[view].toLowerCase()}${view === "locked" ? " sessions" : ""}`;
  // Sessions outside the list are read after the list: until then the table holds the listed ones only.
  const readingOutside = !unitKind && candidates === null && errors.candidates === undefined;
  // A search or filter that leaves nothing here says where it would find something.
  const emptyHint =
    matched === 0 && total > 0 && parent === null && filterActive(filter) ? otherViewsHint(view, viewMatchCounts(allRows, unitRows, filter)) : null;
  const banner =
    unitKind && parent
      ? (() => {
          const [account, ...rest] = parent.split(":");
          const id = rest.join(":");
          const any = unitRows.find((u) => unitGroupKey(u.account, u.id) === parent);
          return { name: parentName(account ?? "", id, any?.name ?? null) };
        })()
      : null;

  const sortHead = (key: ManageSortKey, label: string, className?: string) => {
    const active = sort.key === key;
    const Arrow = sort.dir === 1 ? ArrowUpIcon : ArrowDownIcon;
    return (
      <TableHead scope="col" aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : "none"} className={cn(TH, className)}>
        <button
          type="button"
          onClick={() => {
            setSort((prev) => nextManageSort(prev, key));
            setPage(1);
          }}
          className={cn(
            "inline-flex max-w-full cursor-pointer items-center gap-0.5 rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
            active && "text-foreground",
          )}
        >
          <span className="truncate">{label}</span>
          {active ? <Arrow aria-hidden className="size-3 shrink-0" /> : null}
        </button>
      </TableHead>
    );
  };
  const unitLevel = unitKind !== null;
  const columns = 7;
  // The id column is left out when every unit's name already is its id (no description to show).
  const hideIdCol = unitLevel && parent !== null && labelsNow !== null && matchedUnits.length > 0 && matchedUnits.every((u) => !labelsNow.has(u.unitId));
  const parentTotal = unitKind && parent ? kindUnits.filter((u) => unitGroupKey(u.account, u.id) === parent).length : 0;
  const countInfo = parent
    ? `${filterActive(filter) ? `${matched} of ` : ""}${plural(parentTotal, VIEW_NOUN_ONE[view])} in this session`
    : `${filterActive(filter) ? `${matched} of ` : ""}${plural(total, VIEW_NOUN_ONE[view])}`;

  // The view toggle scrolls on a narrow screen: its scrollbar is hidden and a fade shows which side has more.
  const viewScroll = useRef<HTMLDivElement>(null);
  const [fade, setFade] = useState({ left: false, right: false });
  const measureFade = () => {
    const el = viewScroll.current;
    if (!el) return;
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setFade((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  };
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- measures the view toggle's overflow and keeps the chosen view in sight
  useEffect(() => {
    const el = viewScroll.current;
    if (!el) return;
    el.querySelector<HTMLElement>("[data-pressed]")?.scrollIntoView({ inline: "nearest", block: "nearest" });
    measureFade();
    const ro = new ResizeObserver(measureFade);
    ro.observe(el);
    return () => ro.disconnect();
  }, [view]);
  const fadeMask =
    fade.left || fade.right
      ? `linear-gradient(to right, ${fade.left ? "transparent, #000 20px" : "#000, #000 0"}, ${fade.right ? "#000 calc(100% - 20px), transparent" : "#000 100%, #000"})`
      : undefined;

  // The applied filters as chips under the search line, each clearing its own part.
  const chips: Array<{ label: string; clear: () => void }> = [];
  const clearFields = (patch: Partial<FilterFields>) => {
    setFields({ ...fields, ...patch });
    setPage(1);
  };
  if (fields.minKb !== "" || fields.maxKb !== "") {
    const kb = (v: string) => formatSize(Number(v) * 1024);
    chips.push({
      label: `Size ${fields.minKb !== "" && fields.maxKb !== "" ? `${kb(fields.minKb)} to ${kb(fields.maxKb)}` : fields.minKb !== "" ? `${kb(fields.minKb)} and up` : `up to ${kb(fields.maxKb)}`}`,
      clear: () => clearFields({ minKb: "", maxKb: "" }),
    });
  }
  if (fields.from !== "" || fields.to !== "") {
    chips.push({
      label: fields.from !== "" && fields.to !== "" ? `${fields.from} to ${fields.to}` : fields.from !== "" ? `Since ${fields.from}` : `Until ${fields.to}`,
      clear: () => clearFields({ from: "", to: "" }),
    });
  }
  if (fields.provider !== "all") chips.push({ label: fields.provider === "claude" ? "Claude" : "Codex", clear: () => clearFields({ provider: "all", account: "" }) });
  if (fields.account !== "") chips.push({ label: `Account ${shortAccount(fields.account)}`, clear: () => clearFields({ account: "" }) });
  if (fields.list !== "all") chips.push({ label: fields.list === "in" ? "In list" : "Not in list", clear: () => clearFields({ list: "all" }) });

  return (
    <>
      <SettingsSection
        title="Sessions"
        headerActionClassName="min-w-0 max-w-full shrink"
        headerAction={
          <div
            ref={viewScroll}
            onScroll={measureFade}
            className="max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            style={fadeMask ? { maskImage: fadeMask, WebkitMaskImage: fadeMask } : undefined}
          >
            <ToggleGroup
              aria-label="Session view"
              value={[view]}
              onValueChange={(v) => {
                const next = v[0];
                if (MANAGE_VIEWS.some((x) => x === next)) setView(next as ManageView);
              }}
            >
              {MANAGE_VIEWS.map((v) => (
                <ToggleGroupItem
                  key={v}
                  value={v}
                  title={v === "all" ? "Sessions and orphans. Subagents and workflows have their own views" : undefined}
                >
                  {MANAGE_VIEW_LABEL[v]} <Count n={counts[v]} />
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        }
      >
        {/* Search line: the filter, the ⋮ menu and the trash sit at its end */}
        <div className="flex items-center gap-1.5 px-3 py-3 sm:px-4">
          <div className="relative flex min-w-0 flex-1 items-center">
            <SearchIcon aria-hidden className="pointer-events-none absolute left-2.5 z-10 size-3.5 text-muted-foreground" />
            <Input
              nativeInput
              type="search"
              size="sm"
              value={query}
              onChange={(e) => {
                setQuery(e.currentTarget.value);
                setPage(1);
              }}
              placeholder="Search"
              title="Searches name, first prompt, path, ID and account"
              aria-label="Search session management: name, first prompt, path, ID, account"
              autoComplete="off"
              className="[&_input]:ps-8 [&_input]:pe-8"
            />
            {query ? (
              <Button size="icon-micro" variant="ghost-muted" className="absolute right-1.5 z-10" aria-label="Clear search" onClick={() => setQuery("")}>
                <XIcon className="size-3" />
              </Button>
            ) : null}
          </div>
          <Popover open={popover === "filter"} onOpenChange={(open) => setPopover(open ? "filter" : null)}>
            <Tooltip>
              <TooltipTrigger
                render={
                  <PopoverTrigger
                    render={
                      <Button size="icon-sm" variant={facets > 0 ? "secondary" : "ghost-muted"} aria-label={facets ? `Session filter (${facets})` : "Session filter"} className="relative" />
                    }
                  />
                }
              >
                <FunnelIcon />
                {facets ? <CornerCount n={facets} /> : null}
              </TooltipTrigger>
              <TooltipPopup side="top">Filter</TooltipPopup>
            </Tooltip>
            <PopoverPopup align="end" className="p-0 [&>div]:p-4">
              <FilterForm
                fields={fields}
                onChange={(next) => {
                  setFields(next);
                  setPage(1);
                }}
                maxKb={maxKb}
                accounts={accountOptions}
                facets={facets}
                onDone={() => setPopover(null)}
              />
            </PopoverPopup>
          </Popover>
          <Menu open={popover === "bulk"} onOpenChange={(open) => setPopover(open ? "bulk" : null)}>
            <Tooltip>
              <TooltipTrigger render={<MenuTrigger render={<Button size="icon-sm" variant="ghost-muted" aria-label="Session actions" />} />}>
                <MoreHorizontalIcon />
              </TooltipTrigger>
              <TooltipPopup side="top">Session actions</TooltipPopup>
            </Tooltip>
            <MenuPopup align="end" className="min-w-56">
              <MenuItem variant="destructive" disabled={unlockedAll.length === 0} onClick={deleteAllUnlocked}>
                <Trash2Icon />
                <span className="flex-1">Delete all except locked</span>
                <span className="text-xs tabular-nums opacity-70">{unlockedAll.length}</span>
              </MenuItem>
            </MenuPopup>
          </Menu>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button size="icon-sm" variant="ghost-muted" aria-label={trashCount ? `Trash (${trashCount})` : "Trash"} className="relative" onClick={() => setTrashOpen(true)} />
              }
            >
              <Trash2Icon />
              {trashCount ? <CornerCount n={trashCount} variant="secondary" /> : null}
            </TooltipTrigger>
            <TooltipPopup side="top">Trash</TooltipPopup>
          </Tooltip>
        </div>

        {chips.length ? (
          <div className="flex flex-wrap items-center gap-1.5 px-3 pb-2 sm:px-4" aria-label="Applied filters" role="group">
            {chips.map((c) => (
              <button
                key={c.label}
                type="button"
                aria-label={`Remove filter ${c.label}`}
                onClick={c.clear}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border bg-muted/40 px-2 py-0.5 text-xs text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
              >
                {c.label}
                <XIcon aria-hidden className="size-3 text-muted-foreground" />
              </button>
            ))}
          </div>
        ) : null}

        {Object.values(errors).some(Boolean) ? (
          <div role="alert" className="flex items-start gap-3 px-3 py-2 text-sm text-destructive-foreground sm:px-4">
            <span className="flex min-w-0 flex-1 flex-col gap-0.5 wrap-anywhere">
              {Object.values(errors).filter(Boolean).map((e) => (
                <span key={e}>{e}</span>
              ))}
            </span>
            <Button
              size="xs"
              variant="outline"
              onClick={() => {
                setErrors({});
                reloadAll();
              }}
            >
              Reload
            </Button>
          </div>
        ) : null}

        {readingOutside ? (
          <div role="status" className="flex items-center gap-2 px-3 py-1.5 text-xs text-muted-foreground sm:px-4">
            <Spinner size="xs" />
            Reading sessions outside your list
          </div>
        ) : null}

        {banner ? (
          <div className="flex items-center gap-3 bg-info/8 px-3 py-2 text-xs text-foreground sm:px-4">
            <Tooltip>
              {/* Focusable so the keyboard reaches the subtree totals in its tooltip too. */}
              <TooltipTrigger render={<span tabIndex={0} className="min-w-0 truncate rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />}>
                {unitKind === "subagent" ? "Subagents" : "Workflows"} of <b className="font-medium">{banner.name}</b>
              </TooltipTrigger>
              <TooltipPopup side="top">
                {parentDetail && !("error" in parentDetail)
                  ? `subtree ${formatSize(parentDetail.totalBytes)}, units ${formatSize(parentDetail.unitBytes)}${parentDetail.remainderBytes > 0 ? `, other files ${formatSize(parentDetail.remainderBytes)}` : ""}`
                  : parentDetail
                    ? parentDetail.error
                    : "Loading size"}
              </TooltipPopup>
            </Tooltip>
            <Button size="xs" variant="ghost-muted" className="ms-auto shrink-0" onClick={() => setParent(null)}>
              <XIcon />
              Show all
            </Button>
          </div>
        ) : null}

        {/* A size container: the columns fold by the table's own width (ManageRows.tsx). */}
        <div ref={tableBox} className="@container/manage relative">
          {/* The last write's notice sits over the head row like the selection bar: no push, and it stays with the head when the page scrolls. */}
          {selectedCount === 0 && notice ? (
            <div className="sticky top-0 z-[2] h-0">
              <div
                role="status"
                className="absolute inset-x-0 top-0 flex min-h-[2.1rem] items-center gap-2 border-b border-border/60 bg-card px-3 py-1 text-xs sm:px-4 @max-[28rem]/manage:h-14"
              >
                <CheckIcon aria-hidden className="size-3.5 shrink-0 text-success-foreground" />
                <span className="min-w-0 flex-1 truncate" title={notice.detail ? `${notice.title}, ${notice.detail}` : notice.title}>
                  <span className="font-medium">{notice.title}</span>
                  {notice.detail ? <span className="text-muted-foreground">{`, ${notice.detail}`}</span> : null}
                </span>
                <Button size="icon-micro" variant="ghost-muted" className="shrink-0" aria-label="Dismiss" onClick={() => setNotice(null)}>
                  <XIcon className="size-3" />
                </Button>
              </div>
            </div>
          ) : null}
          {/* The selection bar sits over the head row the same way. */}
          {selectedCount > 0 ? (
            <div className="sticky top-0 z-[2] h-0">
              <div
                role="region"
                aria-label="Selection"
                className="absolute inset-x-0 top-0 flex min-h-[2.1rem] flex-wrap content-center items-center gap-x-3 gap-y-1 border-b border-border/60 bg-card px-3 py-1 text-xs sm:px-4 @max-[28rem]/manage:h-14"
              >
                <span className="font-medium tabular-nums" aria-live="polite">
                  {selectedCount === selectableKeys.length && selectableKeys.length > pageKeys.length
                    ? `All ${selectableKeys.length} matching selected`
                    : `${selectedCount} selected`}
                </span>
                {selectedCount < selectableKeys.length ? (
                  <Button size="xs" variant="outline" aria-label={`Select all ${selectableKeys.length} matching`} onClick={() => toggle(selectableKeys, true)}>
                    Select all {selectableKeys.length}
                    <span className="max-sm:hidden"> matching</span>
                  </Button>
                ) : null}
                <Button size="xs" variant="ghost-muted" onClick={clearSelection}>
                  Clear
                </Button>
                <Button size="xs" variant="destructive-outline" className="ms-auto" onClick={unitKind ? deleteSelectedUnits : deleteSelected}>
                  <Trash2Icon />
                  Delete {selectedCount}
                </Button>
              </div>
            </div>
          ) : null}
          <button
            type="button"
            className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:top-1 focus-visible:left-1 focus-visible:z-[3] focus-visible:rounded-sm focus-visible:bg-card focus-visible:px-2 focus-visible:py-1 focus-visible:text-xs focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => pagerBox.current?.querySelector<HTMLElement>("button:not(:disabled)")?.focus()}
          >
            Skip to pages
          </button>
          <Table containerClassName="overflow-x-clip" className="table-fixed border-collapse" aria-label={`${MANAGE_VIEW_LABEL[view]}, ${countInfo}`}>
            <colgroup>
              <col className="w-10" />
              <col className="w-28 @max-[33rem]/manage:w-12 @max-[28rem]/manage:hidden" />
              <col />
              <col className={cn(unitLevel ? "w-36" : "w-22", hideIdCol ? "hidden" : HIDE_ID)} />
              <col className={cn("w-20", HIDE_SIZE)} />
              <col className={cn("w-22", HIDE_TS)} />
              <col className={unitLevel ? "w-21 @max-[28rem]/manage:w-13" : "w-29 @max-[28rem]/manage:w-13"} />
            </colgroup>
            <TableHeader className="[&_tr]:border-border/60">
              <TableRow className="hover:bg-transparent">
                <TableHead scope="col" className={cn(TH, FIRST_CELL, "pr-0")}>
                  {pageKeys.length === 0 ? (
                    <Tooltip>
                      <TooltipTrigger render={<span className="inline-flex align-middle" />}>
                        <Checkbox aria-label="Select all deletable items on this page, none can be deleted here" checked={false} disabled />
                      </TooltipTrigger>
                      <TooltipPopup side="top">{view === "locked" ? "Locked sessions cannot be deleted" : "Nothing on this page can be deleted"}</TooltipPopup>
                    </Tooltip>
                  ) : (
                    <Checkbox
                      aria-label="Select all deletable items on this page"
                      checked={pageAllSelected}
                      indeterminate={!pageAllSelected && pageKeys.some((k) => selected.has(k))}
                      onCheckedChange={(on) => toggle(pageKeys, on)}
                    />
                  )}
                </TableHead>
                {sortHead("account", "Account", HIDE_ACCOUNT)}
                {sortHead("name", unitLevel ? (parent ? (unitKind === "subagent" ? "Subagent" : "Workflow") : "Parent session") : "Name")}
                {sortHead("id", "ID", hideIdCol ? "hidden" : HIDE_ID)}
                {sortHead("size", "Size", cn("text-right [&>button]:justify-end", HIDE_SIZE))}
                {sortHead("ts", "Updated", HIDE_TS)}
                <TableHead scope="col" className={cn(TH, LAST_CELL, "text-right")}>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="divide-y divide-border/50">
              {unitKind
                ? unitsPage.rows.map((u) => {
                    const owner = sessionByUnitKey.get(unitGroupKey(u.account, u.id));
                    return (
                      <UnitRowView
                        key={unitKey(u)}
                        unit={u}
                        now={props.now}
                        selected={selected.has(unitKey(u))}
                        onSelect={(on, shift) => pick(unitKey(u), on, shift)}
                        hideId={hideIdCol}
                        parentName={parentName(u.account, u.id, u.name)}
                        parentPath={owner?.cwd ?? null}
                        narrowed={parent !== null}
                        label={labelsNow?.get(u.unitId) ?? null}
                        onFilterParent={() => {
                          const k = unitGroupKey(u.account, u.id);
                          setParent((p) => (p === k ? null : k));
                          setPage(1);
                        }}
                        onOpenParent={owner ? () => props.onOpenSession(owner) : null}
                        onDelete={() => {
                          neighbor.current = neighborKey(unitKey(u), unitsPage.rows.map(unitKey));
                          opener.current = unitKey(u);
                          setUnitDelete((prev) => ({ seq: (prev?.seq ?? 0) + 1, open: true, unit: u }));
                        }}
                      />
                    );
                  })
                : rowsPage.rows.map((r) => (
                    <SessionRowView
                      key={r.key}
                      row={r}
                      now={props.now}
                      selected={selected.has(r.key)}
                      onSelect={(on, shift) => pick(r.key, on, shift)}
                      accounts={accounts}
                      actions={rowActions(r)}
                    />
                  ))}
              {pageView.rows.length === 0 ? (
                <tr>
                  <TableCell colSpan={columns} className={cn(CELL, "px-3 py-4 text-muted-foreground sm:px-4")}>
                    {matched === 0 && total > 0 ? (emptyHint ?? "No matches here") : emptyText}
                  </TableCell>
                </tr>
              ) : null}
            </TableBody>
          </Table>
          <div ref={pagerBox}>
            <Pager
              page={pageView.page}
              pages={pageView.pages}
              onPage={setPage}
              info={`${countInfo}${pageView.pages > 1 ? `, showing ${pageView.first}-${pageView.last}` : ""}`}
            />
          </div>
        </div>
      </SettingsSection>

      <TrashModal open={trashOpen} onClose={() => setTrashOpen(false)} />
      {bulk ? (
        <BulkRunDialog
          key={bulk.seq}
          open={bulk.open}
          job={bulk.job}
          onClose={() => setBulk((prev) => (prev ? { ...prev, open: false } : prev))}
          onClosed={() => {
            setBulk((prev) => (prev && !prev.open ? null : prev));
            restoreFocus();
          }}
        />
      ) : null}
      {unitBulk ? (
        <BulkRunDialog
          key={unitBulk.seq}
          open={unitBulk.open}
          job={unitBulk.job}
          onClose={() => setUnitBulk((prev) => (prev ? { ...prev, open: false } : prev))}
          onClosed={() => {
            setUnitBulk((prev) => (prev && !prev.open ? null : prev));
            restoreFocus();
          }}
        />
      ) : null}
      {rehoming ? (
        <RehomeFolderDialog
          key={rehoming.seq}
          session={rehoming.session}
          sessions={listed}
          onClosed={() => setRehoming((prev) => (prev?.seq === rehoming.seq ? null : prev))}
          onDone={() => {
            reloadAll();
            // The conversation behind settings may show this session off the list (lib/sessionViewState.ts).
            void refreshSessionSummary(rehoming.session.key);
          }}
        />
      ) : null}
      {deleting ? (
        <DeleteSessionDialog
          key={deleting.seq}
          open={deleting.open}
          session={deleting.session}
          onClose={() => setDeleting((prev) => (prev ? { ...prev, open: false } : prev))}
          onClosed={() => {
            setDeleting((prev) => (prev && !prev.open ? null : prev));
            restoreFocus();
          }}
          onDeleted={(r) => {
            const name = displayName(deleting.session);
            setNotice({
              title: r.outcome === "trashed" ? "Moved to Trash" : "Permanently deleted",
              detail: `${name}, ${formatSize(r.sizeBytes)}${r.ids.length > 1 ? `, ${plural(r.ids.length, "thread")}` : ""}`,
            });
            toggle([deleting.session.key], false);
            focusAfter.current = neighbor.current ?? "";
            neighbor.current = null;
            reloadAll();
          }}
        />
      ) : null}
      {unitDelete ? (
        <DeleteUnitDialog
          key={unitDelete.seq}
          open={unitDelete.open}
          unit={unitDelete.unit}
          name={parent ? (labelsNow?.get(unitDelete.unit.unitId)?.title ?? null) : null}
          onClose={() => setUnitDelete((prev) => (prev ? { ...prev, open: false } : prev))}
          onClosed={() => {
            setUnitDelete((prev) => (prev && !prev.open ? null : prev));
            restoreFocus();
          }}
          onDeleted={() => {
            focusAfter.current = neighbor.current ?? "";
            neighbor.current = null;
            reloadUnits();
          }}
        />
      ) : null}
    </>
  );
}

/** T3's settings table head (DiagnosticsSettings) without its uppercase, which Korean does not take. */
const TH = "sticky top-0 z-[1] h-auto border-b border-border/60 bg-card px-3 py-2 text-left text-xs font-medium text-muted-foreground @max-[28rem]/manage:h-14";

function Count({ n }: { n: number | null }) {
  return <span className="text-xs text-muted-foreground tabular-nums">{n ?? "-"}</span>;
}

/** A count over a toolbar button's corner (Badge sm, 10px); the filter's is the accent, the trash's the quiet one. */
function CornerCount({ n, variant }: { n: number; variant?: "secondary" }) {
  return (
    <Badge size="sm" variant={variant} className="pointer-events-none absolute -top-1.5 -right-1.5 tabular-nums">
      {n}
    </Badge>
  );
}
