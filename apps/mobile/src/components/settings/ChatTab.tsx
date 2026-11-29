// The Chat tab (the web's settings/ChatPanel.tsx): what the send button does while a Claude turn
// runs. The web's Send shortcut row is left out because the app has no such key (a soft keyboard
// types a line with Enter), see lib/composerPrefs.ts.
import { View } from "react-native";
import { DEFAULT_COMPOSER_PREFS, normalizeWhileRunning } from "../../../../web/src/lib/composerKeys.logic.ts";
import { setWhileRunning, useWhileRunning } from "../../lib/composerPrefs.ts";
import { Btn } from "../ui/Btn.tsx";
import { Segmented } from "../ui/Fields.tsx";
import { SettingResetButton, SettingsRow, SettingsSection } from "../ui/SettingsParts.tsx";

const OPTIONS = [
  { value: "queue", label: "Queue" },
  { value: "send-now", label: "Send now" },
];

export function ChatTab() {
  const whileRunning = useWhileRunning();
  const changed = whileRunning !== DEFAULT_COMPOSER_PREFS.whileRunning;
  const reset = () => setWhileRunning(DEFAULT_COMPOSER_PREFS.whileRunning);
  return (
    <View style={{ gap: 32 }}>
      <SettingsSection title="Message input" headerAction={<Btn size="xs" variant="ghost-muted" label="Reset" accessibilityLabel="Reset Message input" disabled={!changed} onPress={reset} />}>
        <SettingsRow
          title="While a turn is running"
          description="What the send button does while the model is still working. Queue sends the message when the turn goes on. Send now runs it at once, as Esc does for a queued message on the web. A long press on the button does the other one. Claude sessions only."
          resetAction={changed ? <SettingResetButton label="While a turn is running" onPress={reset} /> : null}
          control={<Segmented label="While a turn is running" items={OPTIONS} value={whileRunning} onPick={(v) => setWhileRunning(normalizeWhileRunning(v))} />}
        />
      </SettingsSection>
    </View>
  );
}
