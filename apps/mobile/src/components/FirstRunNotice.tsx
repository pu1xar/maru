// The first-run note on the empty main screen (the web's FirstRunNotice.tsx, DESIGN.md 6y): no
// account was found, or the session list is empty. It names the way to Accounts. The web's second
// sentence points at the sidebar's "Add existing session" button; on the phone the same picking is
// Settings, then Sessions, so the text says that. Shown only once the list has been read, and
// not at all when the account read failed (no note is better than a wrong one).
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { fetchAccounts, type Pairing } from "../lib/api.ts";
import { Btn } from "./ui/Btn.tsx";
import { Text } from "./ui/Text.tsx";
import { ui } from "./ui/metrics.ts";
import { usePalette } from "../theme.ts";
import { useChrome } from "./ui/useChrome.ts";

/** The server's account count once: null while unread or when the read failed. */
function useAccountCount(pairing: Pairing): number | null {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    fetchAccounts(pairing).then(
      (a) => live && setCount(a.length),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [pairing]);
  return count;
}

export function FirstRunNotice(props: { pairing: Pairing; listEmpty: boolean; onOpenAccounts: () => void }) {
  const p = usePalette();
  const c = useChrome();
  const accounts = useAccountCount(props.pairing);
  const noAccounts = accounts === 0;
  if (!noAccounts && !props.listEmpty) return null;
  return (
    // (mt-6 is the empty state's gap) gap-3 rounded-xl border border-border/60 bg-card/40 px-5 py-4, text-sm muted, max-w-md.
    <View style={[styles.box, { backgroundColor: c.groupFill, borderColor: c.groupBorder }]}>
      <Text style={[ui.sm, styles.text, { color: p.muted }]}>
        {noAccounts
          ? "maru found no Claude Code or Codex account. Add one, and sign in with the CLI's own flow."
          : "Your session list is empty. maru lists only the sessions you choose: start a new session, or open Settings, then Sessions, to pick sessions from your accounts."}
      </Text>
      <Btn size="sm" variant={noAccounts ? "default" : "outline"} label={noAccounts ? "Add an account" : "Manage accounts"} onPress={props.onOpenAccounts} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { maxWidth: 448, width: "100%", alignItems: "center", gap: 12, borderRadius: 12, borderWidth: 1, paddingHorizontal: 20, paddingVertical: 16 },
  text: { textAlign: "center", maxWidth: 448 },
});
