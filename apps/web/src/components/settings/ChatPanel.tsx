// The Chat tab: how the message input sends and what a session opens in (DESIGN.md 7). Two settings
// after T3 Code's Send shortcut and Follow-up behavior: which key sends, and what a message does
// while a Claude turn runs. They hold for the chat input and the terminal mode's input alike
// (lib/composerPrefs.ts, the rule is lib/composerKeys.logic.ts); a Codex session is not touched by
// the second one. The third is the view a session opens in (lib/viewMode.ts, DESIGN.md 6i). Each
// row's description is one short sentence; what each choice does is a note line under the row, the
// chosen one in the text colour (settings review A8).
import { useId, type ReactNode } from "react";

import {
  DEFAULT_COMPOSER_PREFS,
  IS_MAC,
  normalizeSendShortcut,
  normalizeWhileRunning,
  oppositeKeyLabel,
  sendKeyLabel,
  setComposerPrefs,
  useComposerPrefs,
} from "~/lib/composerPrefs";
import { DEFAULT_TERMINAL_PREFS, setTerminalPrefs, useTerminalPrefs } from "~/lib/viewMode";
import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { ControlDescriptionProvider, SegmentedChoice } from "./choiceControls";
import { SettingResetButton, SettingsPageContainer, SettingsRow, SettingsSection } from "./settingsLayout";

function Row(props: {
  title: string;
  changed: boolean;
  onReset: () => void;
  description: string;
  control: ReactNode;
  children?: ReactNode;
}) {
  const descriptionId = useId();
  return (
    <SettingsRow
      title={props.title}
      description={<span id={descriptionId}>{props.description}</span>}
      resetAction={props.changed ? <SettingResetButton label={props.title} onClick={props.onReset} /> : null}
      control={<ControlDescriptionProvider value={descriptionId}>{props.control}</ControlDescriptionProvider>}
    >
      {props.children}
    </SettingsRow>
  );
}

/** What each choice does, one line each; the chosen one reads in the text colour. */
function ChoiceNotes(props: { items: ReadonlyArray<{ label: string; text: string; chosen: boolean }>; footer?: string }) {
  return (
    <ul className="mt-1 mb-3 space-y-0.5 text-xs leading-normal text-muted-foreground">
      {props.items.map((item) => (
        <li key={item.label} className={cn(item.chosen && "text-foreground")}>
          <span className="font-medium">{item.label}</span>
          {`: ${item.text}`}
        </li>
      ))}
      {props.footer ? <li>{props.footer}</li> : null}
    </ul>
  );
}

export function ChatPanel() {
  const prefs = useComposerPrefs();
  const term = useTerminalPrefs();
  const sendChanged = prefs.sendShortcut !== DEFAULT_COMPOSER_PREFS.sendShortcut;
  const runningChanged = prefs.whileRunning !== DEFAULT_COMPOSER_PREFS.whileRunning;
  const viewChanged = term.defaultMode !== DEFAULT_TERMINAL_PREFS.defaultMode;
  const modEnter = sendKeyLabel("mod-enter", IS_MAC);
  const other = oppositeKeyLabel(IS_MAC);
  return (
    <SettingsPageContainer>
      <SettingsSection
        title="Message input"
        headerAction={
          <Button
            size="xs"
            variant="ghost-muted"
            disabled={!sendChanged && !runningChanged}
            onClick={() => setComposerPrefs(DEFAULT_COMPOSER_PREFS)}
          >
            Reset
          </Button>
        }
      >
        <Row
          title="Send shortcut"
          changed={sendChanged}
          onReset={() => setComposerPrefs({ sendShortcut: DEFAULT_COMPOSER_PREFS.sendShortcut })}
          description="The key that sends a message. Enter that finishes Korean composition never sends."
          control={
            <SegmentedChoice
              label="Send shortcut"
              value={prefs.sendShortcut}
              options={[
                { value: "enter", label: "Enter" },
                { value: "mod-enter", label: modEnter },
              ]}
              onChange={(v) => setComposerPrefs({ sendShortcut: normalizeSendShortcut(v) })}
            />
          }
        >
          <ChoiceNotes
            items={[
              { label: "Enter", text: "sends, Shift+Enter adds a line (Enter adds one inside an open code block)", chosen: prefs.sendShortcut === "enter" },
              { label: modEnter, text: "sends, Enter adds a line", chosen: prefs.sendShortcut === "mod-enter" },
            ]}
          />
        </Row>
        <Row
          title="While a turn is running"
          changed={runningChanged}
          onReset={() => setComposerPrefs({ whileRunning: DEFAULT_COMPOSER_PREFS.whileRunning })}
          description="What sending does while Claude is still working. Codex sessions are not affected."
          control={
            <SegmentedChoice
              label="While a turn is running"
              value={prefs.whileRunning}
              options={[
                { value: "queue", label: "Queue" },
                { value: "send-now", label: "Send now" },
              ]}
              onChange={(v) => setComposerPrefs({ whileRunning: normalizeWhileRunning(v) })}
            />
          }
        >
          <ChoiceNotes
            items={[
              { label: "Queue", text: "sends it when the turn ends", chosen: prefs.whileRunning === "queue" },
              { label: "Send now", text: "inserts it into the running turn", chosen: prefs.whileRunning === "send-now" },
            ]}
            footer={`${other} does the opposite of the choice.`}
          />
        </Row>
      </SettingsSection>

      <SettingsSection
        title="View"
        headerAction={
          <Button
            size="xs"
            variant="ghost-muted"
            disabled={!viewChanged}
            onClick={() => setTerminalPrefs({ defaultMode: DEFAULT_TERMINAL_PREFS.defaultMode })}
          >
            Reset
          </Button>
        }
      >
        <Row
          title="Default view mode"
          changed={viewChanged}
          onReset={() => setTerminalPrefs({ defaultMode: DEFAULT_TERMINAL_PREFS.defaultMode })}
          description="What a session opens in until you pick a view for it."
          control={
            <SegmentedChoice
              label="Default view mode"
              value={term.defaultMode}
              options={[
                { value: "chat", label: "Chat" },
                { value: "terminal", label: "Terminal" },
              ]}
              onChange={(v) => setTerminalPrefs({ defaultMode: v === "terminal" ? "terminal" : "chat" })}
            />
          }
        />
      </SettingsSection>
    </SettingsPageContainer>
  );
}
