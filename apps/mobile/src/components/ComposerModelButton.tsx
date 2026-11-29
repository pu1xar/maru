// The button beside the send button (the web's ComposerModelButton.tsx): the session's model ("Opus 5.5")
// and its effort word, with a chevron, which opens the model picker above the input (ComposerPicker.tsx,
// the same list, effort strip and `thread.configure` as `/model`). The model name shrinks and truncates
// before anything else in the row moves. A Codex session's account list gives the button its display
// name ("GPT-6-Astra"). The effort word stays on the phone (the web hides it below 640px, where it
// has no room; the picker's strip is where it is changed).
import { StyleSheet, View } from "react-native";
import { Text } from "./ui/Text.tsx";
import { ChevronUpIcon } from "lucide-react-native";
import { optionFor, type ProviderId, type ThreadProjectionState } from "@maru/shared";
import { composerModelLabel, currentModel } from "../../../web/src/lib/modelLabel.ts";
import { currentEffort } from "../../../web/src/lib/sessionPicker.logic.ts";
import type { Pairing } from "../lib/api.ts";
import { useCodexModelOptions } from "../lib/modelOptionsStore.ts";
import { usePalette } from "../theme.ts";
import { type } from "../typography.ts";
import { Press } from "./Press.tsx";
import { useChrome } from "./ui/useChrome.ts";
import { useComposerColors } from "./useComposerColors.ts";

export function ComposerModelButton(props: {
  pairing: Pairing;
  state: ThreadProjectionState | null;
  provider: ProviderId;
  /** The session's key; a Codex session's account list gives the button its display name. */
  sessionKey: string;
  open: boolean;
  onToggle: () => void;
}) {
  const p = usePalette();
  const c = useComposerColors();
  const chrome = useChrome();
  const model = currentModel(props.state);
  const options = useCodexModelOptions(props.pairing, props.sessionKey, props.provider);
  // Codex: the daemon's display name ("GPT-6-Astra", as the picker rows); the id until the list is read.
  const label = (options && optionFor(options, model)?.label) || composerModelLabel(model) || "Model";
  const effort = currentEffort(props.state);
  const chosen = props.state?.chosen;
  const pendingChange = chosen?.pending === true && chosen.model !== undefined;
  return (
    <Press
      onPress={props.onToggle}
      hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
      accessibilityRole="button"
      accessibilityLabel={`Model ${label}${effort ? `, effort ${effort}` : ""}`}
      accessibilityHint={pendingChange ? `Choose model (applies ${props.provider === "codex" ? "from the next turn" : "from the next start"})` : "Choose model"}
      accessibilityState={{ expanded: props.open }}
      style={[styles.model, props.open && { backgroundColor: chrome.accent }]}
    >
      <Text style={[type.row, { color: props.open ? p.text : c.modelText, flexShrink: 1 }]} numberOfLines={1}>{label}</Text>
      {effort ? <Text style={[type.small, { color: p.muted }]}>{effort}</Text> : null}
      <View style={styles.chevron}>
        <ChevronUpIcon size={16} color={props.open ? p.text : c.modelText} />
      </View>
    </Press>
  );
}

const styles = StyleSheet.create({
  // web: h-7 max-w-44 px-1.75 gap-1 rounded-(--control-radius)
  model: { minHeight: 28, maxWidth: 176, minWidth: 0, flexShrink: 1, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 7, borderRadius: 8, overflow: "hidden" },
  // web: -me-1 on the chevron
  chevron: { marginRight: -4 },
});
