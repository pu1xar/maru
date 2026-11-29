// The usage line over the input once the message is `/name ` and the command's argumentHint is known
// (the web's ComposerArgumentLine.tsx): `/name` and the hint's parts, the part the caret is in in the
// foreground and medium weight, the rest muted. A long hint wraps and scrolls from three lines on.
import { ScrollView, StyleSheet, View } from "react-native";
import { Text } from "./ui/Text.tsx";
import type { ArgumentGuide } from "../lib/composerCommands.logic.ts";
import { usePalette } from "../theme.ts";
import { ui } from "./ui/metrics.ts";

export function ComposerArgumentLine(props: { guide: ArgumentGuide }) {
  const p = usePalette();
  const { guide } = props;
  return (
    <View
      style={[styles.card, { backgroundColor: p.surface, borderColor: p.border }]}
      accessibilityRole="text"
      accessibilityLabel={`Usage: ${guide.command} ${guide.parts.map((part) => part.text).join(" ")}`}
    >
      <ScrollView style={styles.scroll} nestedScrollEnabled keyboardShouldPersistTaps="handled">
        <Text style={[ui.xs, { color: p.muted }]}>
          {guide.command}
          {guide.parts.map((part, index) => (
            <Text key={`${index}:${part.text}`} style={index === guide.active ? { color: p.text, fontWeight: "500" } : undefined}>
              {` ${part.text}`}
            </Text>
          ))}
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  // web: rounded-xl border bg-card px-3 py-1.5, text-xs
  card: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 6 },
  scroll: { maxHeight: 3 * ui.xs.lineHeight },
});
