// The main screen's header, the web's conversation header (ThreadView + PaneHeader,
// SessionMetaLine) at phone width: 44 high (--workspace-topbar-height) under the status bar, no
// bottom edge (border-border) in every state. The sidebar trigger (a 28 ghost button with the
// PanelLeft icon) sits at the left; then the provider mark, a column of the breadcrumb (Group, "/",
// the title in font-medium; a subagent's transcript shows the session's title as a link before its
// own) over the meta line (account, working folder), and at the right the session's state icons first,
// then the view toggle, the Files button (the web's FilesButton, the same FolderTree icon, opening the Files
// panel on its tree) and the find button (the web's SessionStateIcons, ViewModeToggle, header actions order).
// Parts fold by the header's width as the web's container queries do: the provider mark under 21rem,
// the Group under 24rem, the holder chip (the state icons take the terminal mark then) under 36rem.
// The find button is the app's own: the web opens its find with a keyboard shortcut.
// The account and folder chips open the web's move and change-folder menus as sheets (MetaMenus.tsx).
import { useState, type ReactNode } from "react";
import { ActivityIndicator, StyleSheet, View, useWindowDimensions } from "react-native";
import { Text } from "./ui/Text.tsx";
import { FolderIcon, FolderTreeIcon, PanelLeftIcon, SearchIcon, TerminalIcon, UserRoundIcon } from "lucide-react-native";
import type { SessionSummary } from "@maru/shared";
import { shortAccount, shortPath } from "../../../web/src/model.ts";
import { ACTIVITY_LABEL, sessionActivity } from "../../../web/src/components/sessionActivity.logic.ts";
import { HEADER_CONTROL_GAP_PX, HEADER_CONTROL_PX, HEADER_EDGE_PX, HEADER_ICON_PX } from "../../../web/src/lib/headerControls.logic.ts";
import { metaOwner, relocateAction, relocateTip } from "../../../web/src/lib/sessionMeta.ts";
import type { ViewMode } from "../../../web/src/lib/viewMode.logic.ts";
import { sessionMark } from "../lib/sessionMark.ts";
import { MetaMenus, useRelocator, type MetaMenu, type RelocateDeps } from "./MetaMenus.tsx";
import { ViewModeToggle } from "./terminal/ViewModeToggle.tsx";
import { usePalette } from "../theme.ts";
import { ActivityMark } from "./sidebar/ActivityMark.tsx";
import { MaruMark } from "./sidebar/MaruMark.tsx";
import { ProviderIcon } from "./sidebar/ProviderIcon.tsx";
import { Press } from "./Press.tsx";
import { ui } from "./ui/metrics.ts";
import { useChrome } from "./ui/useChrome.ts";

/** --workspace-topbar-height, 2.75rem. */
export const HEADER_HEIGHT = 44;
/** The web's container widths (rem at 16): the provider mark and the holder chip fold below these. */
const MARK_MIN = 21 * 16;
const OWNER_MIN = 36 * 16;

export function ScreenHeader(props: {
  topInset: number;
  /** The conversation's title; null with no session open. */
  title: string | null;
  /** The text of a header with no conversation ("No open session"). */
  idleLabel: string;
  /** In a subagent's transcript, the session it belongs to, as a link before the title. */
  root: { title: string; onOpen: () => void } | null;
  /** The listed session the header describes (the subagent's parent in a transcript). */
  session: SessionSummary | null;
  canFind: boolean;
  findOpen: boolean;
  onFind: () => void;
  onOpenSidebar: () => void;
  /** Chat | Terminal for the open conversation (DESIGN.md 6i); null where there is none to switch. */
  viewMode?: { mode: ViewMode; onChange: (mode: ViewMode) => void } | null;
  /** What the meta line's account and folder menus need; null leaves the chips plain. */
  relocate?: RelocateDeps | null;
  /** The Files button (opens the Files panel on its tree, closes it while that tab shows); null with no session open. */
  files?: { pressed: boolean; onToggle: () => void } | null;
}) {
  const p = usePalette();
  const c = useChrome();
  const { width } = useWindowDimensions();
  const { session } = props;
  const showTitle = props.title !== null;
  return (
    <View
      style={[
        styles.header,
        { height: props.topInset + HEADER_HEIGHT, paddingTop: props.topInset },
        // The web fades the timeline out under a conversation's header because the window frame already sets
        // it off; a phone has no frame (the status bar shares the canvas color), so the edge stays (border-border).
        { borderBottomWidth: 1, borderBottomColor: p.border },
      ]}
    >
      <Press
        onPress={props.onOpenSidebar}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Session list"
        android_ripple={{ color: c.accent, borderless: true, radius: 20 }}
        style={styles.trigger}
      >
        <PanelLeftIcon size={HEADER_ICON_PX} color={p.muted} />
      </Press>
      {session && width >= MARK_MIN ? <ProviderIcon provider={session.provider} size={16} /> : null}
      <View style={styles.column}>
        {showTitle ? (
          <View accessibilityRole="header" style={styles.crumbs}>
            {props.root ? (
              <>
                <Press onPress={props.root.onOpen} accessibilityLabel={`Open parent conversation: ${props.root.title}`} hitSlop={8} style={{ maxWidth: "30%", flexShrink: 1 }}>
                  <Text style={[ui.sm, styles.crumb, { color: p.muted }]} numberOfLines={1}>{props.root.title}</Text>
                </Press>
                <Text style={[ui.sm, styles.crumb, { color: p.muted }]}>/</Text>
              </>
            ) : null}
            <Text style={[ui.sm, styles.crumb, { color: p.text, flex: 1, minWidth: 40 }]} numberOfLines={1}>{props.title}</Text>
          </View>
        ) : (
          <Text style={[ui.sm, styles.crumb, { color: p.text }]} numberOfLines={1}>{props.idleLabel}</Text>
        )}
        {showTitle && session ? <MetaLine session={session} wide={width >= OWNER_MIN} relocate={props.relocate ?? null} /> : null}
      </View>
      {/* The web's header controls group: one box size, one glyph size, one gap (lib/headerControls.logic.ts). */}
      <View style={styles.controls}>
        {session ? <StateIcons session={session} wide={width >= OWNER_MIN} /> : null}
        {props.viewMode ? <ViewModeToggle mode={props.viewMode.mode} onChange={props.viewMode.onChange} /> : null}
        {props.files ? (
          <Press
            onPress={props.files.onToggle}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Files"
            accessibilityState={{ selected: props.files.pressed }}
            android_ripple={{ color: c.accent, borderless: true, radius: 20 }}
            style={[styles.control, props.files.pressed ? { backgroundColor: c.accent } : null]}
          >
            <FolderTreeIcon size={HEADER_ICON_PX} color={p.muted} />
          </Press>
        ) : null}
        {props.canFind ? (
          <Press
            onPress={props.onFind}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Find in conversation"
            accessibilityState={{ selected: props.findOpen }}
            android_ripple={{ color: c.accent, borderless: true, radius: 20 }}
            style={[styles.control, props.findOpen ? { backgroundColor: c.accent } : null]}
          >
            <SearchIcon size={HEADER_ICON_PX} color={p.muted} />
          </Press>
        ) : null}
      </View>
    </View>
  );
}

/** The meta line: small icon and value chips of h-5 with px-1, 8 apart, the first pulled 4 left to line up with the title. */
function MetaLine({ session, wide, relocate }: { session: SessionSummary; wide: boolean; relocate: RelocateDeps | null }) {
  if (!relocate) return <MetaChips session={session} wide={wide} relocator={null} onOpen={null} />;
  return <MetaLineWithMenus session={session} wide={wide} relocate={relocate} />;
}

/** The chips with their menus: the hook that runs a change lives here, so it outlives the menu that asked. */
function MetaLineWithMenus({ session, wide, relocate }: { session: SessionSummary; wide: boolean; relocate: RelocateDeps }) {
  const relocator = useRelocator(session, relocate);
  const [menu, setMenu] = useState<MetaMenu | null>(null);
  const [browsing, setBrowsing] = useState(false);
  const close = () => {
    setMenu(null);
    setBrowsing(false);
  };
  return (
    <>
      <MetaChips
        session={session}
        wide={wide}
        relocator={relocator}
        // The folder chip opens the folder sheet straight away (user request 2026-11-27); a blocked move shows its menu with the reason.
        onOpen={(m) => {
          setMenu(m);
          if (m === "folder" && relocateAction(session, "folder").kind !== "blocked") setBrowsing(true);
        }}
      />
      <MetaMenus
        menu={menu}
        browsing={browsing}
        session={session}
        deps={relocate}
        relocator={relocator}
        onBrowse={() => setBrowsing(true)}
        onClose={close}
      />
    </>
  );
}

function MetaChips({ session, wide, relocator, onOpen }: { session: SessionSummary; wide: boolean; relocator: { pending: "account" | "folder" | null } | null; onOpen: ((menu: MetaMenu) => void) | null }) {
  const p = usePalette();
  const c = useChrome();
  const owner = metaOwner(session);
  const account = shortAccount(session.account);
  const path = shortPath(session.cwd);
  const accountBusy = relocator?.pending === "account";
  const folderBusy = relocator?.pending === "folder";
  const waiting = relocator?.pending != null;
  // The folder of a Codex session is fixed: its chip is not a button (the web's chip is a plain span).
  const folderMenu = onOpen !== null && session.provider !== "codex";
  const accountTip = relocateTip(relocateAction(session, "account"), accountBusy, "account");
  const folderTip = relocateTip(relocateAction(session, "folder"), folderBusy, "folder");
  return (
    <View style={styles.meta}>
      <Chip
        onPress={onOpen && !waiting ? () => onOpen("account") : null}
        label={`Account ${account}, ${accountTip}`}
        ripple={c.accent}
        style={{ flexShrink: 0 }}
      >
        {accountBusy ? <ActivityIndicator size="small" color={p.muted} style={styles.spinner} /> : <UserRoundIcon size={12} color={p.muted} />}
        <Text style={[ui.xs, { color: p.muted, flexShrink: 1 }]} numberOfLines={1}>{account}</Text>
      </Chip>
      <Chip
        onPress={folderMenu && !waiting ? () => onOpen("folder") : null}
        label={`Working folder ${path}${folderMenu ? `, ${folderTip}` : ""}`}
        ripple={c.accent}
        style={{ flexShrink: 1 }}
      >
        {folderBusy ? <ActivityIndicator size="small" color={p.muted} style={styles.spinner} /> : <FolderIcon size={12} color={p.muted} />}
        <Text style={[ui.xs, { color: p.muted, flexShrink: 1 }]} numberOfLines={1} ellipsizeMode="head">{path}</Text>
      </Chip>
      {owner && wide ? (
        <View style={[styles.chip, { flexShrink: 0 }]} accessibilityLabel={owner}>
          {owner === "maru" ? <MaruMark size={12} color={p.muted} /> : <TerminalIcon size={12} color={p.muted} />}
          <Text style={[ui.xs, { color: p.muted }]}>{owner}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** A chip of the meta line: a button when it opens a menu (the press reaches 44 high), a plain box otherwise. */
function Chip(props: { onPress: (() => void) | null; label: string; ripple: string; style: { flexShrink: number }; children: ReactNode }) {
  if (!props.onPress) {
    return (
      <View style={[styles.chip, props.style]} accessible accessibilityLabel={props.label}>
        {props.children}
      </View>
    );
  }
  return (
    <Press
      onPress={props.onPress}
      hitSlop={{ top: 12, bottom: 12, left: 4, right: 4 }}
      accessibilityRole="button"
      accessibilityLabel={props.label}
      android_ripple={{ color: props.ripple, borderless: false }}
      style={[styles.chip, { borderRadius: 4 }, props.style]}
    >
      {props.children}
    </Press>
  );
}

/** The state as the sidebar row shows it: the terminal mark while a terminal holds it (only where the holder chip is folded away), the running, waiting or failed icon. */
function StateIcons({ session, wide }: { session: SessionSummary; wide: boolean }) {
  const p = usePalette();
  const mark = sessionMark(session);
  const terminalHeld = session.owner === "terminal" && session.status !== "closed" && !wide;
  if (!mark && !terminalHeld) return null;
  const label = [terminalHeld ? "Open in terminal" : null, mark ? ACTIVITY_LABEL[sessionActivity(session)] : null].filter((x) => x !== null).join(", ");
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={styles.state}>
      {terminalHeld ? <View style={styles.box}><TerminalIcon size={HEADER_ICON_PX} color={p.muted} /></View> : null}
      {mark ? <View style={styles.box}><ActivityMark mark={mark} size={HEADER_ICON_PX} /></View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // gap-3 between the parts, the same 13 from the window edge on both sides (the floating trigger's controls-left 12 and ml-px; the web's last icon sits 13 from the right edge).
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: HEADER_EDGE_PX, paddingRight: HEADER_EDGE_PX },
  // The header controls (state, view toggle, find) are boxes of the shared size with the shared gap.
  controls: { flexDirection: "row", alignItems: "center", gap: HEADER_CONTROL_GAP_PX },
  box: { width: HEADER_CONTROL_PX, height: HEADER_CONTROL_PX, alignItems: "center", justifyContent: "center" },
  // size-[--workspace-titlebar-control-size] (1.75rem), ghost: the sidebar trigger at the left is the same box.
  control: { width: HEADER_CONTROL_PX, height: HEADER_CONTROL_PX, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  trigger: { width: HEADER_CONTROL_PX, height: HEADER_CONTROL_PX, borderRadius: 8, alignItems: "center", justifyContent: "center", marginRight: -1 },
  column: { flex: 1, minWidth: 0, justifyContent: "center" },
  crumbs: { flexDirection: "row", alignItems: "center", gap: 8 },
  crumb: { fontWeight: "500" },
  // marginTop -4: pulled up toward the title as the web meta line (-mt-1), the sizes unchanged.
  meta: { flexDirection: "row", alignItems: "center", gap: 8, marginStart: -4, marginTop: -4 },
  spinner: { width: 12, height: 12, transform: [{ scale: 0.6 }] },
  chip: { height: 20, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 4 },
  state: { flexDirection: "row", alignItems: "center", gap: HEADER_CONTROL_GAP_PX },
});
