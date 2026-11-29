// Add existing session (web AddSessionDialog) as a phone sheet: a search over the sessions outside
// the list (GET /api/session-candidates, 50 a page with "Show more"), each with an Add button that
// puts it on the list (PUT /api/session-chosen); the list itself changes when the server's update
// arrives over /ws.
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { CheckIcon, PlusIcon } from "lucide-react-native";
import type { SessionSummary } from "@maru/shared";
import { displayName } from "../../../../web/src/model.ts";
import type { Pairing } from "../../lib/api.ts";
import { chooseSession, fetchCandidatePage } from "../../lib/manageApi.ts";
import { ADD_PAGE, addCountText, addEmptyText, candidateFacts, candidateFolder, errorText } from "../../lib/sessionMenu.logic.ts";
import { usePalette } from "../../theme.ts";
import { Btn } from "../ui/Btn.tsx";
import { TextField } from "../ui/Fields.tsx";
import { Sheet } from "../ui/Sheet.tsx";
import { Text } from "../ui/Text.tsx";
import { ui } from "../ui/metrics.ts";
import { useChrome } from "../ui/useChrome.ts";
import { ProviderIcon } from "./ProviderIcon.tsx";

export function AddSessionSheet(props: { pairing: Pairing; now: number; onClose: () => void }) {
  const { pairing } = props;
  const p = usePalette();
  const c = useChrome();
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<SessionSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set());
  const seq = useRef(0);

  const load = async (q: string, offset: number) => {
    const mine = ++seq.current;
    setLoading(true);
    setError(null);
    try {
      const page = await fetchCandidatePage(pairing, q, offset, ADD_PAGE);
      if (mine !== seq.current) return;
      setRows((prev) => (offset === 0 ? page.sessions : [...prev, ...page.sessions]));
      setTotal(page.total);
    } catch (err) {
      if (mine === seq.current) setError(errorText(err));
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  };

  // Reads again a moment after the last key (the web's 200 ms; none for the first, empty read).
  useEffect(() => {
    const t = setTimeout(() => void load(query, 0), query ? 200 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const add = async (s: SessionSummary) => {
    try {
      await chooseSession(pairing, { provider: s.provider, id: s.id, chosen: true });
      setAdded((prev) => new Set(prev).add(s.key));
    } catch (err) {
      setError(`Could not add to the list: ${errorText(err)}`);
    }
  };

  return (
    <Sheet
      open
      onClose={props.onClose}
      title="Add session"
      closeButton={false}
      footer={
        <>
          {rows.length < total ? <Btn variant="outline" label="Show more" fill disabled={loading} onPress={() => void load(query, rows.length)} /> : null}
          <Btn label="Close" fill onPress={props.onClose} />
        </>
      }
    >
      <TextField
        value={query}
        onChangeText={setQuery}
        placeholder="Name, first prompt, path, ID"
        accessibilityLabel="Search sessions"
        returnKeyType="search"
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus
      />
      {error ? <Text accessibilityRole="alert" style={[ui.sm, { color: c.errorForeground }]}>{error}</Text> : null}
      <View accessibilityLabel="Sessions you can add" style={{ marginHorizontal: -8 }}>
        {rows.map((s) => {
          const done = added.has(s.key);
          return (
            <View key={s.key} style={styles.row}>
              <ProviderIcon provider={s.provider} size={14} />
              <View style={styles.text}>
                <Text style={[ui.base, { color: p.text }]} numberOfLines={1}>{displayName(s)}</Text>
                <Text style={[ui.xs, { color: p.muted }]} numberOfLines={1}>{candidateFacts(s, props.now)}</Text>
                <Text style={[ui.xs, { color: p.muted, fontFamily: "monospace" }]} numberOfLines={1} ellipsizeMode="middle">{candidateFolder(s)}</Text>
              </View>
              <Btn
                size="xs"
                variant={done ? "ghost" : "outline"}
                label={done ? "Added" : "Add"}
                icon={done ? <CheckIcon size={14} color={p.text} /> : <PlusIcon size={14} color={p.text} />}
                accessibilityLabel={done ? "Added" : `Add ${displayName(s)}`}
                disabled={done}
                onPress={() => void add(s)}
              />
            </View>
          );
        })}
        {!loading && rows.length === 0 ? <Text style={[ui.sm, styles.empty, { color: p.muted }]}>{addEmptyText(query)}</Text> : null}
      </View>
      <Text style={[ui.xs, { color: p.muted }]}>{addCountText(loading, rows.length, total)}</Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 8, paddingVertical: 6 },
  text: { flex: 1, minWidth: 0 },
  empty: { textAlign: "center", paddingVertical: 24 },
});
