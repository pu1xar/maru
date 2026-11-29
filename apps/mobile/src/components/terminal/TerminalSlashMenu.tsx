// The terminal mode's `/` menu (the web's SlashMenu in TerminalComposer.tsx): rows over the top rule, each
// `/name <hint>` with its description on one line, the typed prefix of the name in bold, and the
// loading, failure and empty lines. A command maru does not support is dim, and its reason sits
// under it (the web's title text). The CLI shows five rows and moves with the arrow keys; a phone
// scrolls the list and a tap is the web's click (lib/composerCommands.logic.ts commandTap). The rows
// are plain data, so the same list shows the values and flags of a command's argument.
import { Pressable, ScrollView, View } from "react-native";
import { commandMenuStatus, nameMatchLength, oneLine, type CommandMenuRow } from "../../lib/composerCommands.logic.ts";
import { R, T, useTerm } from "./term.tsx";

/** Rows of the menu shown at once (the web's MENU_ROWS); the rest scrolls. */
export const MENU_ROWS = 5;

export function TerminalSlashMenu(props: {
  items: readonly CommandMenuRow[];
  /** The list's accessible name. */
  label?: string;
  query: string;
  loading: boolean;
  error: string | null;
  onPick: (index: number) => void;
}) {
  const { grid } = useTerm();
  const pad = Math.max(0, (44 - grid.lineHeight) / 2);
  if (props.items.length === 0) return <T c="dim">{commandMenuStatus(props.loading, props.error)}</T>;
  return (
    <ScrollView style={{ maxHeight: MENU_ROWS * 44 }} keyboardShouldPersistTaps="handled" nestedScrollEnabled accessibilityLabel={props.label ?? "Commands"}>
      {props.items.map((item, index) => {
        const reason = item.unsupported;
        // The name starts with its sigil for a command (the query follows it); a value has none.
        const sigil = item.name.startsWith("/") || item.name.startsWith("$") ? 1 : 0;
        const match = nameMatchLength(item.name.slice(sigil), props.query);
        return (
          <Pressable
            key={item.key}
            accessibilityRole="button"
            accessibilityState={{ disabled: reason !== null }}
            accessibilityLabel={`${item.name}${item.hint ? ` ${item.hint}` : ""}, ${reason ?? item.description}`}
            onPress={() => props.onPick(index)}
            style={{ paddingVertical: pad }}
          >
            <View>
              <T c="dim" numberOfLines={1}>
                {"  "}
                {item.name.slice(0, sigil)}
                <R bold c={undefined}>{item.name.slice(sigil, sigil + match)}</R>
                {item.name.slice(sigil + match)}
                {item.hint ? ` ${item.hint}` : ""}
                {`  ${oneLine(item.description)}`}
              </T>
              {reason ? <T c="dim" numberOfLines={2}>{`    ${reason}`}</T> : null}
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
