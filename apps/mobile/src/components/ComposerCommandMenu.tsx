// The `/` menu above the composer (the web's ComposerCommandMenu.tsx): a card of rows, each a name with
// its argument hint and a one-line description, a "skill" badge on a Codex `$skill`, and the
// loading, failure and empty lines. A command maru does not support stays in the list, dimmed. The
// web says why in a tooltip while the row is highlighted; a phone has none, so the reason sits under
// the row. A tap is the web's click (lib/composerCommands.logic.ts commandTap). The rows are plain
// data (CommandMenuRow) so the same card lists the values and flags of a command's argument.
import { ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { Text } from "./ui/Text.tsx";
import { commandMenuStatus, type CommandMenuRow } from "../lib/composerCommands.logic.ts";
import { usePalette } from "../theme.ts";
import { type } from "../typography.ts";
import { Press } from "./Press.tsx";
import { useChrome } from "./ui/useChrome.ts";
import { ui } from "./ui/metrics.ts";

export function ComposerCommandMenu(props: {
  items: readonly CommandMenuRow[];
  /** The list's accessible name. */
  label?: string;
  loading: boolean;
  error: string | null;
  onSelect: (index: number) => void;
}) {
  const p = usePalette();
  const { height: windowHeight } = useWindowDimensions();
  const status = commandMenuStatus(props.loading, props.error);
  return (
    <View style={[styles.card, { backgroundColor: p.surface, borderColor: p.border }]}>
      {props.items.length > 0 ? (
        <ScrollView
          style={{ maxHeight: Math.min(288, windowHeight * 0.45) }}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          nestedScrollEnabled
          accessibilityLabel={props.label ?? "Commands"}
        >
          {props.items.map((item, index) => (
            <CommandRow key={item.key} item={item} index={index} onSelect={props.onSelect} />
          ))}
        </ScrollView>
      ) : (
        <Text style={[type.small, styles.status, { color: p.muted }]}>{status}</Text>
      )}
      {props.items.length > 0 && props.error ? (
        <Text style={[type.small, styles.foot, { color: p.muted, borderTopColor: p.border }]}>{status}</Text>
      ) : null}
    </View>
  );
}

function CommandRow(props: { item: CommandMenuRow; index: number; onSelect: (index: number) => void }) {
  const p = usePalette();
  const chrome = useChrome();
  const { item } = props;
  const reason = item.unsupported;
  return (
    <Press
      onPress={() => props.onSelect(props.index)}
      accessibilityRole="button"
      accessibilityState={{ disabled: reason !== null }}
      accessibilityLabel={`${item.name}${item.hint ? ` ${item.hint}` : ""}, ${reason ?? item.description}`}
      style={[styles.row, reason !== null && { opacity: 0.5 }]}
    >
      <View style={styles.line}>
        <Text style={[type.small, styles.name, { color: p.text }]} numberOfLines={1}>
          {item.name}
          {item.hint ? <Text style={{ color: p.muted, fontWeight: "400" }}>{` ${item.hint}`}</Text> : null}
        </Text>
        <Text style={[type.small, styles.desc, { color: p.muted }]} numberOfLines={1}>{item.description}</Text>
        {item.skill ? (
          <View style={[styles.badge, { backgroundColor: chrome.muted }]}>
            <Text style={[ui.xs, { color: p.text, fontWeight: "500", lineHeight: 12 }]}>skill</Text>
          </View>
        ) : null}
      </View>
      {reason ? <Text style={[type.small, { color: p.muted }]}>{reason}</Text> : null}
    </Press>
  );
}

const styles = StyleSheet.create({
  // web: rounded-2xl border border-border bg-card, with a shadow under it
  card: { borderRadius: 16, borderWidth: 1, overflow: "hidden", elevation: 3 },
  // web: p-2
  list: { padding: 8 },
  // web: min-h-8 gap-2 rounded-lg px-2 py-1.5; 40 for a finger
  row: { minHeight: 40, justifyContent: "center", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6 },
  line: { flexDirection: "row", alignItems: "center", gap: 8 },
  // web: max-w-[45%] shrink-0 truncate font-medium text-xs
  name: { maxWidth: "45%", flexShrink: 0, fontWeight: "500" },
  desc: { flex: 1, minWidth: 0 },
  badge: { marginLeft: "auto", height: 20, minWidth: 20, borderRadius: 4, paddingHorizontal: 3, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  // web: px-5 py-3.5
  status: { paddingHorizontal: 20, paddingVertical: 14 },
  foot: { borderTopWidth: 1, paddingHorizontal: 16, paddingVertical: 6 },
});
