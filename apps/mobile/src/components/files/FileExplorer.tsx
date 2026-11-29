// The Files panel's tree (web components/files/FileExplorer.tsx, DESIGN.md 6e) as touch rows. The state is
// the web's own: the listings and their reads (useDirectoryEntries, with the device token), the rows
// (fileTree.ts buildTreeRows: folders first, a chain of single folders as one row "a / b", ignored rows
// dimmed, a search that shows the matches and their folders), the open folders kept per root, a file opened
// elsewhere revealed in the tree, "expand all". Left out as there is no keyboard or pointer: the arrow
// keys, the indent guides that show on hover and the desktop context menu. Rows are 36 high (the web's 24
// is for a pointer) in a FlatList, which draws only the rows near the screen as the web's tree does.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, StyleSheet, View } from "react-native";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
  DatabaseIcon,
  FileArchiveIcon,
  FileCodeIcon,
  FileCogIcon,
  FileIcon,
  FileImageIcon,
  FileJsonIcon,
  FileTextIcon,
  RotateCwIcon,
  SquareTerminalIcon,
  TableIcon,
  XIcon,
} from "lucide-react-native";
import {
  buildTreeRows,
  expandableFolders,
  foldersToLoad,
  normalizeTreeQuery,
  openSingleChild,
  parentTreePath,
  pruneExpanded,
  rowFolders,
  treeAbsolutePath,
  treeAncestors,
  treeRelativePath,
  treeRowIndex,
  type TreeRow,
} from "../../../../web/src/components/files/fileTree.ts";
import { useDirectoryEntries } from "../../lib/useDirectoryEntries.ts";
import { TREE_MUTED_COLOR } from "../../../../web/src/components/files/treeIconKind.ts";
import type { FileTarget } from "../../../../web/src/rightPanel.logic.ts";
import { filesPanel } from "../../lib/filesPanelStore.ts";
import { treeReader } from "../../lib/filesApi.ts";
import { fileGlyph, lightDark, type TreeGlyph } from "../../lib/treeIcon.logic.ts";
import type { Pairing } from "../../lib/pairing.ts";
import { usePalette } from "../../theme.ts";
import { isLightPalette } from "../../lib/timelineTones.ts";
import { Press } from "../Press.tsx";
import { Text, TextInput } from "../ui/Text.tsx";
import { slopTo, ui } from "../ui/metrics.ts";
import { useChrome } from "../ui/useChrome.ts";
import { useSidebarColors } from "../sidebar/useSidebarColors.ts";

/** How long a burst of open-folder changes waits before it is kept. */
const EXPANDED_WRITE_DELAY_MS = 300;
export const ROW_HEIGHT = 36;
const INDENT = 16;
const GUTTER = 12;
const ICON = 16;

const GLYPHS: Readonly<Record<TreeGlyph, typeof FileIcon>> = {
  code: FileCodeIcon,
  terminal: SquareTerminalIcon,
  json: FileJsonIcon,
  config: FileCogIcon,
  text: FileTextIcon,
  image: FileImageIcon,
  archive: FileArchiveIcon,
  table: TableIcon,
  database: DatabaseIcon,
  file: FileIcon,
};

function basenameOf(p: string): string {
  const trimmed = p.replace(/\/+$/, "");
  return trimmed.slice(trimmed.lastIndexOf("/") + 1) || trimmed || p;
}

function addAll(set: ReadonlySet<string>, paths: readonly string[]): ReadonlySet<string> {
  if (paths.every((p) => set.has(p))) return set;
  const next = new Set(set);
  for (const p of paths) next.add(p);
  return next;
}

export function FileExplorer(props: {
  pairing: Pairing;
  /** The session folder the tree starts at, absolute. */
  root: string;
  /** The file tab the panel shows or showed last; its row is marked and revealed. */
  current: FileTarget | null;
  onOpenFile: (target: FileTarget) => void;
  /** Another tab shows; the tree stays mounted so its folders and scroll position stay. */
  hidden: boolean;
}) {
  const { pairing, root, current, onOpenFile, hidden } = props;
  const p = usePalette();
  const c = useChrome();
  const sc = useSidebarColors();
  const light = isLightPalette(p);
  const read = useMemo(() => treeReader(pairing), [pairing]);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set(filesPanel.expandedFor(root)));
  const [expandAll, setExpandAll] = useState(false);
  const [query, setQuery] = useState("");
  const normalized = normalizeTreeQuery(query);
  // The open folders as of the last render, for reads that wait for their turn.
  const expandedRef = useRef(expanded);
  expandedRef.current = expanded;
  const dirs = useDirectoryEntries(root, {
    onListing: (dir, children) => setExpanded((prev) => openSingleChild(prev, dir, children)),
    wanted: (dir) => dir === "" || expandedRef.current.has(dir),
    read,
  });
  const { listings, loading } = dirs;
  const { rows, matchCount } = useMemo(() => buildTreeRows({ listings, expanded, loading, query: normalized }), [listings, expanded, loading, normalized]);
  const noMatches = normalized !== "" && matchCount === 0;

  // Keeps the open folders for the next mount: one write per burst of changes, and the last one on unmount.
  const pendingWrite = useRef<(() => void) | null>(null);
  useEffect(() => {
    const write = () => {
      pendingWrite.current = null;
      filesPanel.keepExpanded(root, [...expanded]);
    };
    pendingWrite.current = write;
    const timer = setTimeout(write, EXPANDED_WRITE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [root, expanded]);
  useEffect(() => () => pendingWrite.current?.(), []);

  // Folders deleted or renamed since they were opened stop counting as open.
  useEffect(() => setExpanded((prev) => pruneExpanded(prev, listings)), [listings]);

  // Open folders on screen are read as they appear.
  useEffect(() => {
    for (const dir of foldersToLoad(rows, listings, loading, dirs.failed)) void dirs.load(dir);
  });

  // "Expand all" keeps opening folders as their parents are read, until a folder is closed.
  const expandable = useMemo(() => expandableFolders(listings, dirs.checked), [listings, dirs.checked]);
  useEffect(() => {
    if (expandAll && !normalized) setExpanded((prev) => addAll(prev, expandable));
  }, [expandAll, normalized, expandable]);
  const allExpanded = expandable.length > 0 && expandable.every((path) => expanded.has(path));
  const canExpandAll = dirs.checked.has("") && (listings.get("") ?? []).some((e) => e.kind === "directory");

  const listRef = useRef<FlatList<TreeRow> | null>(null);
  const scrollToIndex = (index: number) => {
    if (index < 0 || index >= rows.length) return;
    listRef.current?.scrollToIndex({ index, viewPosition: 0.5, animated: false });
  };

  // The marked row: the current file tab's path when it is under the root (the root itself has no row).
  const marked = (current ? treeRelativePath(root, current.path) : null) || null;
  const markedIndex = marked === null ? -1 : treeRowIndex(rows, marked);
  // A path opened from the tree is already in view; one opened elsewhere is revealed.
  const openedFromTree = useRef<string | null>(null);
  const [reveal, setReveal] = useState<string | null>(null);
  useEffect(() => {
    const fromTree = openedFromTree.current === marked;
    openedFromTree.current = null;
    if (marked === null || fromTree) return;
    setReveal(marked);
    // A reveal closes the search, as the web's does.
    setQuery("");
    setExpanded((prev) => addAll(prev, treeAncestors(marked)));
  }, [marked]);
  // The revealed path's folders are read together rather than one level at a time. A path its folder's
  // listing lacks (made after the folder was read) reads the folders again once; a path still missing
  // (deleted, or found elsewhere by a lookup) is not revealed.
  useEffect(() => {
    if (reveal === null) return;
    let cancelled = false;
    const folders = ["", ...treeAncestors(reveal)];
    const listed = () => dirs.listingOf(parentTreePath(reveal))?.some((e) => e.path === reveal) ?? false;
    void (async () => {
      await Promise.all(folders.map((d) => dirs.load(d)));
      if (cancelled) return;
      if (!listed()) await Promise.all(folders.map((d) => dirs.load(d, true)));
      if (cancelled) return;
      if (!listed()) return setReveal(null);
      setExpanded((prev) => addAll(prev, treeAncestors(reveal)));
    })();
    return () => {
      cancelled = true;
    };
  }, [reveal, dirs.load, dirs.listingOf]);
  // Brings the revealed row to the middle once it is listed and the tab shows.
  useLayoutEffect(() => {
    if (reveal === null || hidden) return;
    const index = treeRowIndex(rows, reveal);
    if (index < 0) return;
    setReveal(null);
    scrollToIndex(index);
  });

  // A flattened row opens and closes every folder of its chain, so a chain that later breaks apart
  // keeps the state the row showed.
  const toggle = (row: TreeRow, open: boolean) => {
    const folders = rowFolders(row);
    if (open) {
      setExpanded((prev) => addAll(prev, folders));
      return;
    }
    setExpandAll(false);
    setExpanded((prev) => {
      if (!folders.some((f) => prev.has(f))) return prev;
      const next = new Set(prev);
      for (const f of folders) next.delete(f);
      return next;
    });
  };

  const activate = (row: TreeRow) => {
    if (normalized) {
      // A tap closes the search; the row's folders stay open so it is still in view.
      setQuery("");
      setExpanded((prev) => addAll(prev, [...treeAncestors(row.path), ...(row.kind === "directory" ? [row.path] : [])]));
      if (row.kind === "directory") return;
    } else if (row.kind === "directory") {
      toggle(row, !row.expanded);
      return;
    }
    openedFromTree.current = row.path;
    onOpenFile({ path: treeAbsolutePath(root, row.path), kind: "file" });
  };

  const rootName = basenameOf(root);
  const muted = lightDark(TREE_MUTED_COLOR, light);
  const loadingFirst = !dirs.ready && !dirs.error;
  return (
    <View style={[styles.fill, hidden ? styles.hidden : null]}>
      <View style={styles.toolbar}>
        <Press
          onPress={dirs.refresh}
          hitSlop={slopTo(36)}
          accessibilityRole="button"
          accessibilityLabel={dirs.pending ? "Refreshing files" : "Refresh files"}
          android_ripple={{ color: c.accent, borderless: true, radius: 20 }}
          style={styles.tool}
        >
          {dirs.pending ? <ActivityIndicator size="small" color={p.muted} style={styles.spinner} /> : <RotateCwIcon size={16} color={p.muted} />}
        </Press>
        <View style={[styles.search, { backgroundColor: c.inputFill, borderColor: c.controlBorder }]}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            accessibilityLabel={`Search ${rootName} files`}
            placeholder="Search files"
            placeholderTextColor={p.muted}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            returnKeyType="search"
            style={[ui.sm, styles.searchInput, { color: p.text }]}
          />
          {query !== "" ? (
            <Press onPress={() => setQuery("")} hitSlop={slopTo(28, 36)} accessibilityRole="button" accessibilityLabel="Clear search" style={styles.clear}>
              <XIcon size={14} color={p.muted} />
            </Press>
          ) : null}
        </View>
        {canExpandAll ? (
          <Press
            onPress={() => {
              const open = !(expandAll || allExpanded);
              setExpandAll(open);
              setExpanded(open ? addAll(expanded, expandable) : new Set());
            }}
            hitSlop={slopTo(36)}
            accessibilityRole="button"
            accessibilityLabel={expandAll || allExpanded ? "Collapse all folders" : "Expand all folders"}
            android_ripple={{ color: c.accent, borderless: true, radius: 20 }}
            style={styles.tool}
          >
            {allExpanded ? <ChevronsDownUpIcon size={16} color={p.muted} /> : <ChevronsUpDownIcon size={16} color={p.muted} />}
          </Press>
        ) : null}
      </View>
      {dirs.error ? (
        <Press onPress={dirs.refresh} accessibilityRole="button" accessibilityLabel="Try again" style={styles.note}>
          <Text style={[ui.xs, { color: c.errorForeground }]}>{dirs.error} Tap to try again</Text>
        </Press>
      ) : null}
      {dirs.ignoreUnknown.length ? (
        // Git gave no answer for these folders (it timed out or failed), so their ignored rows are not dimmed.
        <Text style={[ui.xs, styles.noteText, { color: p.muted }]} numberOfLines={1}>
          Could not check ignore status: {dirs.ignoreUnknown.map((path) => path || rootName).join(", ")}
        </Text>
      ) : null}
      {loadingFirst ? (
        <View accessibilityRole="progressbar" accessibilityLabel="Loading files" style={rows.length > 0 ? styles.hidden : styles.note}>
          <Text style={[ui.xs, { color: p.muted }]}>Loading files</Text>
        </View>
      ) : null}
      {noMatches ? (
        dirs.ready && !dirs.pending && !dirs.error ? (
          <View style={styles.note}>
            <Text style={[ui.xs, { color: p.muted }]}>No matching files</Text>
          </View>
        ) : null
      ) : (
        <FlatList
          ref={listRef}
          data={rows}
          extraData={markedIndex}
          keyExtractor={(row) => row.segments?.[0]?.path ?? row.path}
          getItemLayout={(_data, index) => ({ length: ROW_HEIGHT, offset: ROW_HEIGHT * index, index })}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={24}
          windowSize={9}
          accessibilityLabel={`${rootName} files`}
          onScrollToIndexFailed={() => undefined}
          renderItem={({ item, index }) => (
            <TreeRowView row={item} selected={index === markedIndex} muted={muted} light={light} selectedFill={sc.rowSelected} onPress={() => activate(item)} />
          )}
        />
      )}
    </View>
  );
}

function TreeRowView(props: { row: TreeRow; selected: boolean; muted: string; light: boolean; selectedFill: string; onPress: () => void }) {
  const { row } = props;
  const p = usePalette();
  const sc = useSidebarColors();
  const glyph = row.kind === "file" ? fileGlyph(row.name, props.light) : null;
  const Glyph = glyph ? GLYPHS[glyph.glyph] : null;
  return (
    <Press
      onPress={props.onPress}
      accessibilityRole="button"
      accessibilityLabel={row.kind === "directory" ? `${row.name}, folder` : row.name}
      accessibilityState={{ expanded: row.kind === "directory" ? row.expanded : undefined, selected: props.selected }}
      android_ripple={{ color: sc.rowHover, foreground: true }}
      style={[styles.row, { height: ROW_HEIGHT, paddingLeft: GUTTER + row.depth * INDENT }, props.selected ? { backgroundColor: props.selectedFill } : null]}
    >
      <View style={[styles.icon, row.ignored ? { opacity: 0.5 } : null]}>
        {Glyph && glyph ? (
          <Glyph size={ICON} color={glyph.color} />
        ) : row.expanded ? (
          <ChevronDownIcon size={ICON} color={props.muted} />
        ) : (
          <ChevronRightIcon size={ICON} color={props.muted} />
        )}
      </View>
      <Text numberOfLines={1} style={[ui.sm, styles.name, { color: row.ignored ? props.muted : p.text, fontWeight: row.match ? "600" : "400" }]}>
        {row.name}
      </Text>
      {row.loading ? <ActivityIndicator size="small" color={p.muted} style={styles.spinner} /> : null}
    </Press>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  hidden: { display: "none" },
  toolbar: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, height: 44 },
  tool: { width: 36, height: 36, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  search: { flex: 1, minWidth: 0, height: 36, borderRadius: 8, borderWidth: 1, flexDirection: "row", alignItems: "center", paddingLeft: 9 },
  searchInput: { flex: 1, minWidth: 0, paddingVertical: 0, height: 34 },
  clear: { width: 28, height: 34, alignItems: "center", justifyContent: "center" },
  spinner: { width: 16, height: 16, transform: [{ scale: 0.7 }] },
  note: { paddingHorizontal: 12, paddingVertical: 8 },
  noteText: { paddingHorizontal: 12, paddingBottom: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingRight: 12 },
  icon: { width: ICON, alignItems: "center", justifyContent: "center" },
  name: { flex: 1, minWidth: 0 },
});
