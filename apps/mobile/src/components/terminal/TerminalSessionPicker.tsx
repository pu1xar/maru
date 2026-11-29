// The terminal mode's picker for /model and its kin (the web's TerminalSessionPicker.tsx, DESIGN.md 6m), in
// the place of the `/` menu, drawn as the Claude Code CLI (2.1.325) draws its lists: a bold title with
// the current value, `❯ n. label ✔  description` rows, then for /model the effort line (glyph, level,
// "(default)", ← → to change), and the keys. A phone has no keys: a tap on a row picks it (the CLI's
// Enter or number key), a long press moves the `❯` to it (↑ ↓, which the effort line follows), the ← →
// of the effort line are text buttons, and `[close]` is Esc. The state is useSessionPicker, shared with
// the chat composer's picker.
import { ScrollView, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import type { ProviderId } from "@maru/shared";
import { effortLine } from "../../../../web/src/lib/sessionPicker.logic.ts";
import { addToast } from "../../lib/toast.ts";
import type { SessionPicker } from "../../lib/useSessionPicker.ts";
import { R, T, TermButton, useTerm } from "./term.tsx";

export function TerminalSessionPicker(props: { picker: SessionPicker; provider: ProviderId }) {
  const { picker, provider } = props;
  const { grid } = useTerm();
  const { height: windowHeight } = useWindowDimensions();
  const rows = picker.list?.rows ?? [];
  const top = picker.list !== null && picker.list.title === picker.view?.title;
  const option = picker.kind === "model" && top ? rows[picker.active]?.option : undefined;
  const title = picker.list?.title ?? picker.view?.title ?? "";
  const pad = Math.max(0, (44 - grid.lineHeight) / 2);

  return (
    <View accessibilityLabel={title}>
      <T>
        <R bold>{title}</R>
        {top && picker.view?.current ? <R c="dim">{`  ${picker.view.current}`}</R> : null}
        {top && picker.view?.pending ? <R c="dim">{provider === "codex" ? "  (next turn)" : "  (next start)"}</R> : null}
      </T>
      {picker.loading ? (
        <T c="dim">{"  Loading"}</T>
      ) : picker.error ? (
        <T c="err" style={styles.alert}>{`  ${picker.error}`}</T>
      ) : rows.length === 0 ? (
        <T c="dim">{picker.kind === "mcp" ? "  No MCP servers" : "  Nothing to choose"}</T>
      ) : (
        <ScrollView style={{ maxHeight: Math.min(8 * 44, windowHeight * 0.45) }} keyboardShouldPersistTaps="handled" nestedScrollEnabled accessibilityRole="list">
          {rows.map((row, i) => {
            const on = i === picker.active;
            return (
              <Pressable
                key={row.id}
                accessibilityRole="button"
                accessibilityLabel={`${row.label}${row.current ? ", current" : ""}${row.disabled ? `, ${row.disabled}` : ""}`}
                accessibilityState={{ selected: on, disabled: row.disabled !== null }}
                onPress={() => (row.disabled ? addToast({ type: "info", title: row.disabled }) : picker.pick(i))}
                onLongPress={() => picker.highlight(i)}
                style={{ paddingVertical: pad }}
              >
                <T c={row.disabled ? "dim" : undefined} numberOfLines={2}>
                  <R c={on ? "accent" : undefined}>{on ? "❯ " : "  "}</R>
                  <R c="dim">{`${i + 1}. `}</R>
                  <R c={on ? "accent" : undefined}>{row.label}</R>
                  {row.current ? <R c="ok">{" ✔"}</R> : null}
                  {row.next ? <R c="dim">{" ›"}</R> : null}
                  {row.description ? <R c="dim">{`  ${row.description}`}</R> : null}
                </T>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
      {option && !picker.loading && !picker.error ? (
        <View style={styles.effort}>
          <T c="dim" style={styles.effortText}>{`  ◉ ${effortLine(provider, option, picker.effortStep)}`}</T>
          {picker.effortStep >= 0 ? (
            <>
              <TermButton label="←" onPress={() => picker.stepEffort(-1)} accessibilityLabel="Lower effort" />
              <TermButton label="→" onPress={() => picker.stepEffort(1)} accessibilityLabel="Raise effort" />
            </>
          ) : null}
        </View>
      ) : null}
      <View style={styles.keys}>
        <T c="dim" style={styles.keysText}>{top ? "  Tap a row to select" : "  Tap a row to select, back for the list"}</T>
        <TermButton label={top ? "close" : "back"} onPress={picker.back} accessibilityLabel={top ? "Close" : "Back"} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  alert: { flexShrink: 1 },
  effort: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: 8 },
  effortText: { flexShrink: 1 },
  keys: { flexDirection: "row", alignItems: "center", columnGap: 8 },
  keysText: { flex: 1 },
});
