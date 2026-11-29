// The input at the bottom, laid out as the web's ThreadComposer: a rounded glass box with the text on
// top (two lines to start) and a footer row under it (the clip, the model, the stop and send round
// buttons). Above the box, Codex's goal line and the errors. A session this view cannot send to
// gets the web's one-line bar in the box's place (DESIGN.md 4.2); a dropped connection stops only
// the send, the field stays open (lib/composerState.ts). The clip attaches pictures and files
// (DESIGN.md 6n); they upload at once and wait as tiles and rows inside the box, and the send waits
// for the uploads. The model button opens the model picker (ComposerPicker.tsx) and a lone `/word`
// opens the command menu (ComposerCommandMenu.tsx) above the box, both as the web's (DESIGN.md 6m);
// a send in flight shows a spinner on the send button. The context use sits in the footer's free middle, where the web shows the
// connection note (an addition the phone keeps by request; the web's chat input has no context figure).
import { useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode, createElement } from "react";
import { ActivityIndicator, BackHandler, Keyboard, LayoutAnimation, Modal, Platform, Pressable, StyleSheet, UIManager, View, useWindowDimensions } from "react-native";
import { Text, TextInput } from "./ui/Text.tsx";
import { ArrowUpLeftIcon, BotIcon, LockIcon, PaperclipIcon, TargetIcon, TerminalIcon, WifiOffIcon, type LucideIcon } from "lucide-react-native";
import { SendArrowIcon } from "./ui/AppIcons.tsx";
import type { SessionCommand, SessionSummary, ThreadSnapshot } from "@maru/shared";
import { interceptMessage, type PickerChange } from "../../../web/src/lib/sessionPicker.logic.ts";
import type { Pairing } from "../lib/api.ts";
import { pickFiles, pickPhotos, takePhoto } from "../lib/attachmentPickers.ts";
import { clearAttachments, useAttachmentActions, useAttachments } from "../lib/composerAttachments.ts";
import type { PickedFile } from "../lib/composerAttachments.logic.ts";
import { isPasteSized } from "../lib/composerPaste.ts";
import { argumentGuide, commandRow, commandTap, completeOption, menuIsLoading, optionRow, searchSlashCommands, slashQuery } from "../lib/composerCommands.logic.ts";
import { useWhileRunning } from "../lib/composerPrefs.ts";
import { composerState, OFFLINE_NOTE, sendLabels, sendWay } from "../lib/composerState.ts";
import { composerStatus, goalOf, goalText } from "../lib/composerStatus.ts";
import { useDraft } from "../lib/drafts.ts";
import { useSessionCommands } from "../lib/sessionCommandsStore.ts";
import { useSessionPicker } from "../lib/useSessionPicker.ts";
import { usePalette } from "../theme.ts";
import { type } from "../typography.ts";
import { AttachMenu, AttachmentStrip, UploadingLine, type AttachChoice } from "./ComposerAttachments.tsx";
import { UPLOADING, uploadsShare } from "../../../web/src/lib/composerAttachments.logic.ts";
import { ComposerCacheClock } from "./ComposerCacheClock.tsx";
import { ComposerArgumentLine } from "./ComposerArgumentLine.tsx";
import { ComposerCommandMenu } from "./ComposerCommandMenu.tsx";
import { ComposerModelButton } from "./ComposerModelButton.tsx";
import { ComposerPicker } from "./ComposerPicker.tsx";
import { ComposerError } from "./ComposerNotice.tsx";
import { Press } from "./Press.tsx";
import { Btn } from "./ui/Btn.tsx";
import { useComposerColors } from "./useComposerColors.ts";

// Android needs the flag before LayoutAnimation moves anything (a no-op where it is already on).
if (Platform.OS === "android") UIManager.setLayoutAnimationEnabledExperimental?.(true);

/** The short ease a pasted block gets, so the box grows and the list above it follows over a few frames. */
const PASTE_EASE = { duration: 140, update: { type: LayoutAnimation.Types.easeInEaseOut } } as const;

/** The 1px outline of the box; the web draws it over the box's edge, so the paddings below take it off. */
const OUTLINE = 1;

export function Composer(props: {
  session: SessionSummary | null;
  /** The open thread's snapshot (model, context use, goal); null for a subagent's thread. */
  snapshot: ThreadSnapshot | null;
  /** Set when the open thread is a subagent's and no listed session stands for it. */
  readOnly?: string | null;
  /** Back to the conversation one level up, for a subagent's read-only bar (web onOpenParent). */
  onOpenParent?: (() => void) | undefined;
  online: boolean;
  /** The pairing the attachments upload through (device token, device listener). */
  pairing: Pairing;
  bottomInset: number;
  /** What the web draws between the goal line and the errors: the question and approval cards, the
   * screen's error and notice (ThreadComposer's order: goal, questions, errors, the box). */
  above?: ReactNode;
  /** `now` asks the server to run the message at once (thread.send now, the Send now way). */
  onSend: (text: string, attachmentIds: string[], now?: boolean) => void;
  onStop: () => void;
  /** Sends `thread.configure` (a pick of the model picker); false when the connection is down. */
  onConfigure: (change: PickerChange) => boolean;
  /** The notice and error areas above the box, which the screen owns (a command maru does not support, a failed pick). */
  onNotice: (notice: string | null) => void;
  onError: (message: string | null) => void;
  /** A send is in flight (a closed session being resumed): the send button shows a spinner. */
  sending?: boolean;
}) {
  const p = usePalette();
  const c = useComposerColors();
  const { height: windowHeight } = useWindowDimensions();
  // The session's draft, where queued messages taken back also land (lib/drafts.ts).
  const [text, setText] = useDraft(props.session?.key ?? "");
  const s = props.session;
  const key = s?.key ?? "";
  const items = useAttachments(key);
  const attach = useAttachmentActions(key, props.pairing);
  const state = composerState({ session: s, readOnly: props.readOnly, online: props.online, text, attachments: items });
  const canSend = state.send !== null && props.sending !== true;
  const [menu, setMenu] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pickError, setPickError] = useState<string | null>(null);
  const sending = props.sending === true;
  // The `/` menu: open while the message is a lone `/word` and the input has the focus (a phone has no Esc to hide it).
  const query = s !== null && state.block === null ? slashQuery(text) : null;
  const menuOpen = query !== null && focused;
  // Past `/name ` the menu is closed and the command's argument hint guides the typing instead
  // (the web's commandArgumentHint.ts): a usage line over the box, and the literal values or flags of
  // the part the caret is in as the menu's rows, a tap completing the word.
  const inArguments = s !== null && state.block === null && focused && /^\/\S+\s/.test(text);
  const [caret, setCaret] = useState(0);
  // Where the caret goes after a completion; the input's next selection report ends it.
  const [placed, setPlaced] = useState<{ start: number; end: number } | null>(null);
  const commandList = useSessionCommands(props.pairing, key, menuOpen || inArguments);
  const commands = useMemo(
    () => (menuOpen && commandList.commands ? searchSlashCommands(commandList.commands, query ?? "") : []),
    [menuOpen, commandList.commands, query],
  );
  const picker = useSessionPicker(props.pairing, s, props.snapshot?.state, { configure: props.onConfigure, onError: props.onError, confirm: true });
  const guide = useMemo(
    () => (inArguments && !menuOpen && picker.kind === null ? argumentGuide(commandList.commands, text, caret) : null),
    [inArguments, menuOpen, picker.kind, commandList.commands, text, caret],
  );
  const optionsOpen = guide !== null && guide.options.length > 0;
  const rows = useMemo(
    () => (menuOpen ? commands.map(commandRow) : optionsOpen && guide ? guide.options.map((o) => optionRow(guide.command, o, guide.optionKind)) : []),
    [menuOpen, commands, optionsOpen, guide],
  );
  const closePicker = picker.close;
  // Where the picker's layer sits: just above the input box, measured in the window when the picker opens.
  const boxRef = useRef<ComponentRef<typeof View>>(null);
  const [pickerBottom, setPickerBottom] = useState<number | null>(null);
  useEffect(() => {
    if (picker.kind === null) return;
    boxRef.current?.measureInWindow((_x, y) => setPickerBottom(Math.max(0, windowHeight - y + 8)));
  }, [picker.kind, windowHeight]);
  // The system back key closes the picker first.
  useEffect(() => {
    if (picker.kind === null) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      closePicker();
      return true;
    });
    return () => sub.remove();
  }, [picker.kind, closePicker]);
  /** The model button: the same picker `/model` opens; the keyboard goes down so the rows have the room. */
  const toggleModelPicker = () => {
    if (picker.kind === "model") return picker.close();
    props.onNotice(null);
    Keyboard.dismiss();
    picker.open("model");
  };
  /**
   * `/model` alone opens its picker; a CLI screen maru does not have only gets the notice, and the
   * text stays for the user to change (the web's intercept). True when handled.
   */
  const intercept = (body: string): boolean => {
    if (s === null) return false;
    const hit = interceptMessage(s.provider, body, commandList.commands);
    if (!hit) return false;
    props.onError(null);
    if (hit.kind === "unsupported") {
      props.onNotice(hit.notice);
      return true;
    }
    setText("");
    props.onNotice(null);
    Keyboard.dismiss();
    picker.open(hit.picker);
    return true;
  };
  const tapCommand = (item: SessionCommand) => {
    const tap = commandTap(item);
    if (tap.kind === "intercept") intercept(tap.text);
    else setText(tap.text);
  };
  /** A tap on a row of the menu: a command, or a value or flag of the argument (put in with a space after it). */
  const tapRow = (index: number) => {
    const command = commands[index];
    if (menuOpen) {
      if (command) tapCommand(command);
      return;
    }
    const option = guide?.options[index];
    if (!guide || option === undefined) return;
    const done = completeOption(text, guide.replace, option);
    setText(done.text);
    setCaret(done.caret);
    setPlaced({ start: done.caret, end: done.caret });
  };
  const edit = (next: string) => {
    // Typing goes on as a message: the picker gives way.
    if (picker.kind) picker.close();
    if (isPasteSized(text, next)) LayoutAnimation.configureNext(PASTE_EASE);
    setText(next);
  };
  const choose = (choice: AttachChoice) => {
    setMenu(false);
    setPickError(null);
    const pick: Promise<PickedFile[]> = choice === "photos" ? pickPhotos() : choice === "camera" ? takePhoto() : pickFiles();
    pick.then(attach.add, (e: unknown) => setPickError(e instanceof Error ? e.message : String(e)));
  };
  // While a Claude turn runs, a tap follows the While a turn is running setting and a long press does the other one.
  const whileRunning = useWhileRunning();
  const tapWay = sendWay(s, props.readOnly, whileRunning);
  const tapLabels = sendLabels(tapWay);
  const send = (other = false) => {
    if (state.send === null || sending) return;
    // maru's picker for `/model` and its kin, or the notice for a CLI screen it does not have (not with attachments).
    if (state.send !== "" && state.attachmentIds.length === 0 && intercept(state.send)) return;
    props.onSend(state.send, state.attachmentIds, sendWay(s, props.readOnly, whileRunning, other) === "send-now");
    setText("");
    clearAttachments(key);
  };
  const status = useMemo(() => composerStatus(props.snapshot), [props.snapshot]);
  const goal = goalOf(props.snapshot);
  const boxStyle = { backgroundColor: c.box, borderColor: focused ? c.outlineFocus : c.outline };
  // web: pb-[max(0.75rem,env(safe-area-inset-bottom))]
  const paddingBottom = Math.max(12, props.bottomInset);
  return (
    <View style={[styles.wrap, { paddingBottom, backgroundColor: p.bg }]}>
      {goal ? <GoalLine goal={goal} running={state.running} /> : null}
      {props.above}
      {pickError ? <ComposerError text={pickError} /> : null}
      {state.blocked === UPLOADING ? <UploadingLine share={uploadsShare(items)} /> : state.blocked ? <ComposerError text={state.blocked} /> : null}
      {state.block || s === null ? (
        <View style={[styles.blockedBar, boxStyle]} accessibilityLabel={state.reason ?? undefined}>
          {createElement(blockIcon(state.block?.kind), { size: 16, color: p.muted })}
          <Text style={[type.row, { color: p.muted, flex: 1 }]}>{state.reason}</Text>
          {props.onOpenParent ? (
            <Btn
              size="sm"
              variant="ghost"
              label="Back to parent conversation"
              icon={<ArrowUpLeftIcon size={18} color={p.muted} />}
              onPress={props.onOpenParent}
              style={styles.parentButton}
            />
          ) : null}
          {state.running ? <StopButton onStop={props.onStop} /> : null}
        </View>
      ) : (
        <>
        {picker.kind ? (
          // A layer above the screen (user request 2026-11-28): the conversation keeps its size, a tap outside or back closes it.
          <Modal transparent visible animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={picker.close}>
            <Pressable style={StyleSheet.absoluteFill} onPress={picker.close} accessibilityLabel="Close the picker" />
            <View pointerEvents="box-none" style={[styles.pickerLayer, { bottom: pickerBottom ?? windowHeight / 3 }]}>
              <ComposerPicker picker={picker} provider={s.provider} />
            </View>
          </Modal>
        ) : menuOpen || optionsOpen ? (
          <ComposerCommandMenu
            items={rows}
            label={menuOpen ? "Commands" : guide?.optionKind === "flag" ? "Flags" : "Values"}
            loading={menuIsLoading(commandList)}
            error={commandList.error}
            onSelect={tapRow}
          />
        ) : null}
        {guide && picker.kind === null ? <ComposerArgumentLine guide={guide} /> : null}
        <View ref={boxRef} style={[styles.box, boxStyle]}>
          <View style={styles.top}>
            {items.length > 0 ? (
              <View style={styles.strip}>
                <AttachmentStrip items={items} onRemove={attach.remove} onRetry={attach.retry} />
              </View>
            ) : null}
            <TextInput
              value={text}
              onChangeText={edit}
              onFocus={() => {
                setFocused(true);
                // Typing again: the picker gives way.
                picker.close();
              }}
              onBlur={() => setFocused(false)}
              onSelectionChange={(event) => {
                setCaret(event.nativeEvent.selection.start);
                setPlaced(null);
              }}
              selection={placed ?? undefined}
              multiline
              placeholder="Message"
              placeholderTextColor={p.muted}
              accessibilityLabel="Message"
              textAlignVertical="top"
              style={[styles.input, { color: p.text, maxHeight: windowHeight * 0.4 }]}
            />
          </View>
          <View style={styles.footer}>
            <Press onPress={() => setMenu(true)} style={styles.clip} hitSlop={6} accessibilityLabel="Attach file">
              {/* web: the clip's weight sits in its upper loop; 1px down reads as centered on the row */}
              <PaperclipIcon size={18} color={p.muted} style={styles.clipIcon} />
            </Press>
            <View style={styles.free}>
              {state.offline ? (
                <>
                  <WifiOffIcon size={14} color={p.muted} />
                  <Text style={[type.small, { color: p.muted, flexShrink: 1 }]} numberOfLines={1}>{OFFLINE_NOTE}</Text>
                </>
              ) : status.context ? (
                <Text style={[type.small, { color: p.muted, flexShrink: 1 }]} numberOfLines={1}>{status.context}</Text>
              ) : null}
            </View>
            <ComposerCacheClock cache={props.snapshot?.tokenUsage?.promptCache} running={state.running} />
            {/* web: the button shows for any open thread, "Model" until the thread names one */}
            {props.snapshot !== null && s !== null ? (
              <ComposerModelButton
                pairing={props.pairing}
                state={props.snapshot.state}
                provider={s.provider}
                sessionKey={s.key}
                open={picker.kind === "model"}
                onToggle={toggleModelPicker}
              />
            ) : null}
            {state.running ? <StopButton onStop={props.onStop} /> : null}
            <Press
              onPress={() => send()}
              onLongPress={tapWay === "send" ? undefined : () => send(true)}
              disabled={!canSend}
              style={[styles.round, { backgroundColor: canSend ? p.accent : c.chip }]}
              hitSlop={6}
              accessibilityLabel={sending ? "Sending" : tapLabels.label}
              accessibilityHint={tapLabels.hint}
            >
              {/* web: a Spinner replaces the arrow until the run takes the message */}
              {sending ? <ActivityIndicator size="small" color={p.muted} /> : <SendArrowIcon size={14} color={canSend ? p.onAccent : p.muted} />}
            </Press>
          </View>
        </View>
        </>
      )}
      <AttachMenu open={menu} onChoose={choose} onClose={() => setMenu(false)} />
    </View>
  );
}

function blockIcon(kind: "subagent" | "terminal" | "other-client" | undefined): LucideIcon {
  return kind === "subagent" ? BotIcon : kind === "terminal" ? TerminalIcon : LockIcon;
}

/** The web's stop button: a neutral round button with a rounded square. */
function StopButton(props: { onStop: () => void }) {
  const p = usePalette();
  const c = useComposerColors();
  return (
    <Press onPress={props.onStop} style={[styles.round, { backgroundColor: c.chip }]} hitSlop={6} accessibilityLabel="Stop">
      <View style={[styles.stopSquare, { backgroundColor: p.text }]} />
    </Press>
  );
}

/**
 * The thread's goal (/goal): "Goal active (1m)" and what it works toward. While a Codex goal is
 * active and a turn runs the time counts on from the later of this screen's first sight of the goal
 * and of the turn (the web's GoalStatusText); the daemon's own count moves only when a tool call or
 * turn ends. A Claude goal ("Goal active (5m, 2 checks)") counts the time since it was set.
 */
function GoalLine(props: { goal: NonNullable<ReturnType<typeof goalOf>>; running: boolean }) {
  const p = usePalette();
  const { goal, running } = props;
  const observedAt = useMemo(() => Date.now(), [goal]);
  const runningSince = useMemo(() => (running ? Date.now() : null), [running]);
  const ticking = goal.status === "active" && (running || goal.claude !== undefined);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!ticking) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [ticking]);
  const baseline = Math.max(observedAt, runningSince ?? 0);
  return (
    <View style={styles.goal}>
      <TargetIcon size={14} color={p.muted} />
      <Text style={[type.small, { color: p.text, fontWeight: "500", flexShrink: 0, fontVariant: ["tabular-nums"] }]}>{goalText(goal, ticking, (now - baseline) / 1000, now)}</Text>
      <Text style={[type.small, { color: p.muted, flex: 1 }]} numberOfLines={1}>{goal.objective}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  // web: the lane is pt-1.5 with the rows 8 apart (gap-2), and its sides 12
  wrap: { paddingHorizontal: 12, paddingTop: 6, gap: 8 },
  pickerLayer: { position: "absolute", left: 12, right: 12, alignItems: "flex-end" },
  goal: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 4 },
  // web: rounded-2xl; px-4 pt-3.5 pb-2 above, px-2 pb-2 for the footer row
  box: { borderRadius: 16, borderWidth: OUTLINE },
  top: { paddingHorizontal: 16 - OUTLINE, paddingTop: 14 - OUTLINE, paddingBottom: 8 },
  strip: { marginBottom: 12 },
  // web: rows={2}, text-sm with leading-relaxed, no padding of its own
  input: { ...type.body, minHeight: 2 * type.body.lineHeight, padding: 0 },
  footer: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 8 - OUTLINE, paddingBottom: 8 - OUTLINE },
  // web: icon-sm is size-8 below the sm width, radius var(--control-radius)
  clip: { width: 32, height: 32, borderRadius: 8, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  clipIcon: { transform: [{ translateY: 1 }] },
  free: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 6 },
  // web: the bar's button is shrink-0
  parentButton: { flexShrink: 0, alignSelf: "center" },
  round: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  // web: the svg's rect is 8 of its 12 box, rx 1.5
  stopSquare: { width: 8, height: 8, borderRadius: 1.5 },
  // web: min-h-12 items-center gap-2.5 py-2 ps-4 pe-2 text-sm text-muted-foreground
  blockedBar: { minHeight: 48, borderRadius: 16, borderWidth: OUTLINE, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 - OUTLINE, paddingLeft: 16 - OUTLINE, paddingRight: 8 - OUTLINE },
});
