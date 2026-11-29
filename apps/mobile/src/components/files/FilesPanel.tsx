// The Files panel (web components/files/RightPanel.tsx, DESIGN.md 6e) on the phone: a panel over the right
// side of the conversation (Drawer.tsx), a tab strip at its head and the shown tab below. The tabs are the
// web's: the Files tab (the session folder's tree, first and fixed, shown by default) and one tab per open
// file or folder, in the order opened, each with its close button. The web's Activity tab is not in the app:
// subagents and workflows already have their rows in the conversation. The explorer mounts the first time it
// shows and then stays under the file tabs, so its open folders, reads and scroll position survive a look at
// a file (the web keeps hidden tabs mounted for the same reason). The panel's state is the web's rules
// (lib/filesPanelStore.ts), one per session.
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { FileIcon, FolderIcon, FolderTreeIcon, PanelRightIcon, XIcon } from "lucide-react-native";
import { basenameOf } from "../../../../web/src/components/files/filePreview.logic.ts";
import { shortPath } from "../../../../web/src/model.ts";
import { EXPLORER_TAB, currentFileTab, shownPanelTab, type FileTarget, type FileTargetKind, type PanelState } from "../../../../web/src/rightPanel.logic.ts";
import type { Pairing } from "../../lib/pairing.ts";
import { usePalette } from "../../theme.ts";
import { Press } from "../Press.tsx";
import { Text } from "../ui/Text.tsx";
import { HEADER_HEIGHT } from "../ScreenHeader.tsx";
import { slopTo, ui } from "../ui/metrics.ts";
import { useChrome } from "../ui/useChrome.ts";
import { FileExplorer } from "./FileExplorer.tsx";
import { FileView } from "./FileView.tsx";

export interface FilesPanelActions {
  activate: (path: string) => void;
  closeFile: (path: string) => void;
  openFile: (target: FileTarget) => void;
  setKind: (path: string, kind: FileTargetKind) => void;
  onClose: () => void;
}

/**
 * The tab strip and the shown tab. `cwd` is the session's folder, where the tree starts; a session listed
 * without one says so, as the web does.
 */
export function FilesPanel(props: {
  pairing: Pairing;
  state: PanelState;
  cwd: string | null;
  topInset: number;
  bottomInset: number;
  actions: FilesPanelActions;
}) {
  const { pairing, state, cwd, actions } = props;
  const p = usePalette();
  const shown = shownPanelTab(state);
  // The explorer mounts the first time it shows and then stays, hidden behind the file tabs.
  const [explorerMounted, setExplorerMounted] = useState(shown === "explorer");
  if (shown === "explorer" && !explorerMounted) setExplorerMounted(true);
  return (
    <View style={[styles.fill, { paddingTop: props.topInset, paddingBottom: props.bottomInset }]}>
      <TabStrip state={state} shown={shown} folder={cwd} actions={actions} />
      {explorerMounted && cwd ? (
        <FileExplorer
          // A new folder is a new tree.
          key={cwd}
          pairing={pairing}
          root={cwd}
          current={currentFileTab(state)}
          onOpenFile={actions.openFile}
          hidden={shown !== "explorer"}
        />
      ) : null}
      {shown === "explorer" ? (
        cwd ? null : <Text style={[ui.xs, { paddingHorizontal: 16, paddingVertical: 12, color: p.muted }]}>Session folder unknown</Text>
      ) : shown === "agents" ? null : (
        <FileView key={shown.path} pairing={pairing} target={shown} onOpen={actions.openFile} onKind={(kind) => actions.setKind(shown.path, kind)} />
      )}
    </View>
  );
}

const TAB_HEIGHT = 32;

/** The Files tab is pinned at the strip's start, outside the scrolling file tabs, as the web pins it. */
function TabStrip(props: { state: PanelState; shown: ReturnType<typeof shownPanelTab>; folder: string | null; actions: FilesPanelActions }) {
  const { state, shown, actions } = props;
  const p = usePalette();
  const c = useChrome();
  const strip = useRef<ComponentRef<typeof ScrollView>>(null);
  const shownPath = typeof shown === "string" ? null : shown.path;
  // A newly shown tab scrolls into view when the tabs overflow the strip.
  const [positions, setPositions] = useState<Record<string, { x: number; width: number }>>({});
  const [viewWidth, setViewWidth] = useState(0);
  useEffect(() => {
    if (shownPath === null) {
      strip.current?.scrollTo({ x: 0, animated: false });
      return;
    }
    const at = positions[shownPath];
    if (at && viewWidth > 0) strip.current?.scrollTo({ x: Math.max(0, at.x + at.width - viewWidth + 8), animated: true });
  }, [shownPath, positions, viewWidth]);
  return (
    <View style={[styles.strip, { height: HEADER_HEIGHT }]}>
      <Tab
        label="Files"
        active={shown === "explorer"}
        onPress={() => actions.activate(EXPLORER_TAB)}
        icon={<FolderTreeIcon size={14} color={shown === "explorer" ? p.text : p.muted} />}
      />
      <ScrollView
        ref={strip}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.fill}
        contentContainerStyle={styles.tabs}
        onLayout={(e) => setViewWidth(e.nativeEvent.layout.width)}
        keyboardShouldPersistTaps="handled"
      >
        {state.tabs.map((tab) => {
          const active = tab.path === shownPath;
          const Icon = tab.kind === "directory" ? FolderIcon : FileIcon;
          return (
            <View
              key={tab.path}
              onLayout={(e) => {
                const { x, width } = e.nativeEvent.layout;
                setPositions((prev) => (prev[tab.path]?.x === x && prev[tab.path]?.width === width ? prev : { ...prev, [tab.path]: { x, width } }));
              }}
            >
              <Tab
                label={basenameOf(tab.path)}
                accessibilityLabel={shortPath(tab.path)}
                active={active}
                onPress={() => actions.activate(tab.path)}
                icon={<Icon size={14} color={active ? p.text : p.muted} />}
                onClose={() => actions.closeFile(tab.path)}
              />
            </View>
          );
        })}
      </ScrollView>
      <Press
        onPress={actions.onClose}
        hitSlop={slopTo(36)}
        accessibilityRole="button"
        accessibilityLabel="Close Files panel"
        android_ripple={{ color: c.accent, borderless: true, radius: 20 }}
        style={styles.close}
      >
        <PanelRightIcon size={16} color={p.muted} />
      </Press>
    </View>
  );
}

function Tab(props: { label: string; accessibilityLabel?: string; active: boolean; onPress: () => void; icon: ReactNode; onClose?: () => void }) {
  const p = usePalette();
  const c = useChrome();
  return (
    <View style={[styles.tab, props.active ? { backgroundColor: c.accent } : null]}>
      <Press
        onPress={props.onPress}
        hitSlop={{ top: 8, bottom: 8 }}
        accessibilityRole="tab"
        accessibilityLabel={props.accessibilityLabel ?? props.label}
        accessibilityState={{ selected: props.active }}
        android_ripple={{ color: c.accent, borderless: false }}
        style={styles.tabMain}
      >
        {props.icon}
        <Text style={[ui.xs, { color: props.active ? p.text : p.muted, maxWidth: 120 }]} numberOfLines={1}>{props.label}</Text>
      </Press>
      {props.onClose ? (
        <Press
          onPress={props.onClose}
          hitSlop={{ top: 8, bottom: 8, left: 4, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel={`Close ${props.label}`}
          style={styles.tabClose}
        >
          <XIcon size={12} color={p.muted} />
        </Press>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  strip: { flexDirection: "row", alignItems: "center", paddingLeft: 8, paddingRight: 8, gap: 4 },
  tabs: { alignItems: "center", gap: 4, paddingRight: 4 },
  tab: { height: TAB_HEIGHT, borderRadius: 6, flexDirection: "row", alignItems: "center" },
  tabMain: { height: TAB_HEIGHT, flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: 8, paddingRight: 8, borderRadius: 6 },
  tabClose: { width: 20, height: TAB_HEIGHT, alignItems: "center", justifyContent: "center", marginLeft: -6 },
  close: { width: 36, height: 36, borderRadius: 8, alignItems: "center", justifyContent: "center" },
});
