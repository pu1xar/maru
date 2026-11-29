// "Background" beside a running Bash row and a foreground Agent card (web chat/BackgroundButton.tsx,
// DESIGN.md 4.5): sends that one call to the background (`thread.background` with its tool_use id).
// It shows while the CLI holds the call in the foreground (the server's `session.foreground`: a Bash
// command after the CLI's 2 s, an Agent call 2 s after it was announced) and only where the
// conversation offers it (a Claude session this server runs). The server's reply, a notice or the
// reason nothing moved, shows in the composer's notice and error boxes.
import { useEffect, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { BACKGROUND_OFFER_AFTER_MS, offerShown, toolUseIdOfItem } from "../../../../web/src/lib/backgroundTasks.logic.ts";
import { usePalette } from "../../theme.ts";
import { type } from "../../typography.ts";
import { Press } from "../Press.tsx";
import { Text } from "../ui/Text.tsx";
import { useTimelineCtx, type BackgroundOffer } from "./TimelineContext.ts";

/** Whether one call offers the button now (web useOfferShown): an Agent call waits out BACKGROUND_OFFER_AFTER_MS on a timer. */
function useOfferShown(offer: BackgroundOffer, toolUseId: string | null, kind: "command" | "agent"): boolean {
  const since = toolUseId === null ? undefined : offer.calls.get(toolUseId);
  const [now, setNow] = useState(() => Date.now());
  const wait = offer.send !== null && kind === "agent" && since !== undefined ? since + BACKGROUND_OFFER_AFTER_MS - now : 0;
  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setNow(Date.now()), wait);
    return () => clearTimeout(timer);
  }, [wait]);
  if (offer.send === null || toolUseId === null) return false;
  return offerShown({ kind, announced: since !== undefined, since: since ?? null, now });
}

/** A row or card with the button on its right, as the web's flex row of the two; the child alone while the offer is off. */
export function WithBackground({ itemId, kind, children }: { itemId: string; kind: "command" | "agent"; children: ReactNode }) {
  const p = usePalette();
  const offer = useTimelineCtx().background;
  const toolUseId = toolUseIdOfItem(itemId);
  const shown = useOfferShown(offer, toolUseId, kind);
  const send = offer.send;
  if (!shown || send === null || toolUseId === null) return <>{children}</>;
  return (
    <View style={styles.line}>
      <View style={styles.main}>{children}</View>
      <Press
        onPress={() => send(toolUseId)}
        hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
        accessibilityRole="button"
        accessibilityLabel="Send to background"
        style={styles.button}
      >
        <Text style={[type.tiny, { color: p.muted }]}>Background</Text>
      </Press>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: 8 },
  main: { flex: 1, minWidth: 0 },
  button: { paddingHorizontal: 4, minHeight: 24, justifyContent: "center", alignItems: "center" },
});
