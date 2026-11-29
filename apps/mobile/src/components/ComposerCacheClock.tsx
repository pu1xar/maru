// The prompt cache clock beside the model, as the web's ComposerCacheClock (DESIGN.md 6t): the minutes
// the Claude conversation's prompt cache has left, muted throughout. A touch screen has no hover
// tooltip, so a tap shows the same text as a toast. The times come from composerStatus.ts's
// cacheClockOf; this draws them and repaints on the web's timer.
import { useEffect, useState } from "react";
import { StyleSheet } from "react-native";
import { ClockIcon } from "lucide-react-native";
import type { ThreadPromptCache } from "@maru/shared";
import { serverNow } from "../../../web/src/lib/serverClock.ts";
import { cacheClockOf } from "../lib/composerStatus.ts";
import { addToast } from "../lib/toast.ts";
import { usePalette } from "../theme.ts";
import { type } from "../typography.ts";
import { Text } from "./ui/Text.tsx";
import { Press } from "./Press.tsx";

/** Repaint interval; the label moves by whole minutes and the expiry follows within this (web REPAINT_MS). */
const REPAINT_MS = 10_000;

export function ComposerCacheClock(props: { cache: ThreadPromptCache | null | undefined; running: boolean }) {
  const p = usePalette();
  const [, repaint] = useState(0);
  const active = props.cache != null && !props.running;
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => repaint((n) => n + 1), REPAINT_MS);
    return () => clearInterval(id);
  }, [active]);
  const view = cacheClockOf(props.cache, props.running, serverNow());
  if (view === null) return null;
  return (
    <Press
      onPress={() => addToast({ type: "info", title: view.label, description: view.tooltip })}
      hitSlop={10}
      accessibilityRole="text"
      accessibilityLabel={`${view.label}. ${view.tooltip}`}
      style={styles.clock}
    >
      <ClockIcon size={14} color={p.muted} />
      <Text style={[type.small, { color: p.muted, fontVariant: ["tabular-nums"] }]} numberOfLines={1}>{view.label}</Text>
    </Press>
  );
}

const styles = StyleSheet.create({
  // web: inline-flex h-6 gap-1 rounded-(--control-radius) px-1.5
  clock: { height: 24, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 6, borderRadius: 8, overflow: "hidden" },
});
