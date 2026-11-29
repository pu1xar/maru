// The picker maru opens for /model, /effort, /permissions, /mcp, /output-style and /fast (the web's
// SessionPicker.tsx, DESIGN.md 6m), in the place of the `/` menu above the composer and with its
// looks: a card with the title and the current value, the list with the current row checked, and
// for /model an effort slider under it (stops for auto and the levels). Claude's model rows are
// grouped by family with version chips (groupModelRows, DESIGN.md 6m). Rows come from
// the web's pickerView, so the 1M rows, the disabled rows with their reason and the Codex display
// names are the web's. Phone adaptations: a tap on a chip or row only stages it (the staged chip is
// filled, the session's own keeps an outline and a dot) and the check button in the header applies the
// staged choice; the system back key, a tap outside and typing discard it. A long press highlights a
// row (the web's hover) and the reason of a disabled row or level shows as a toast (the web's tooltip).
import { useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { ActivityIndicator, PanResponder, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { Text } from "./ui/Text.tsx";
import { CheckIcon, ChevronRightIcon } from "lucide-react-native";
import type { ModelOption, ProviderId } from "@maru/shared";
import {
  effortSlider, sliderFraction, sliderNamesFit, sliderStopAt, type ModelChip, type ModelGroups, type PickerRow,
} from "../../../web/src/lib/sessionPicker.logic.ts";
import { effectiveRow, isSelectedCell } from "../../../web/src/lib/sessionPicker.stage.ts";
import { addToast } from "../lib/toast.ts";
import { withAlpha } from "./markdownModel.ts";
import type { SessionPicker } from "../lib/useSessionPicker.ts";
import { usePalette } from "../theme.ts";
import { type } from "../typography.ts";
import { Press } from "./Press.tsx";
import { useChrome } from "./ui/useChrome.ts";
import { slopTo, ui } from "./ui/metrics.ts";
import { useComposerColors } from "./useComposerColors.ts";

/** The reason a disabled row cannot be picked, said where the web has a tooltip. */
function explain(reason: string): void {
  addToast({ type: "info", title: reason });
}

export function ComposerPicker(props: { picker: SessionPicker; provider: ProviderId }) {
  const { picker, provider } = props;
  const p = usePalette();
  const chrome = useChrome();
  const c = useComposerColors();
  const { height: windowHeight } = useWindowDimensions();
  const rows = picker.list?.rows ?? [];
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const offsets = useRef(new Map<number, number>());
  // The slider belongs to the staged model, else the session's (the hook picks it: `effortStep` is -1 when there is none).
  const option = picker.kind === "model" ? (picker.confirm ? effectiveRow(rows, picker.stage)?.option : picker.list?.rows[picker.active]?.option) : undefined;
  // Codex's model rows are stacked as ChatGPT's (the display name, its description under it).
  const stacked = provider === "codex" && picker.kind === "model";
  // Claude's model list: the Default row, a row per family with its versions as chips, then the rest.
  const groups = picker.kind === "model" ? picker.list?.groups : undefined;
  const title = picker.list?.title ?? picker.view?.title ?? "";
  const top = picker.list !== null && picker.list.title === picker.view?.title;

  // Keeps the highlighted row in view (the current model can sit below the first rows).
  useEffect(() => {
    const y = offsets.current.get(picker.active);
    if (y !== undefined) scroll.current?.scrollTo({ y: Math.max(0, y - 8), animated: false });
  }, [picker.active, picker.list]);

  // The pending badge and the check button that applies the staged choice (dimmed while nothing differs from
  // the session). The model picker has no header line: they sit at the end of its slider row.
  const showApply = picker.confirm && !picker.loading && !picker.error && rows.length > 0;
  const compactModel = picker.kind === "model" && picker.confirm;
  const pending = picker.view?.pending === true && top;
  const applyEnd =
    pending || showApply ? (
      <>
        {pending ? (
          // Claude keeps it for the session's next start, Codex for this server's next turn/start.
          <View style={[styles.badge, { backgroundColor: chrome.muted }]}>
            <Text style={[ui.xs, { color: p.text, fontWeight: "500", lineHeight: 12 }]}>{provider === "codex" ? "Next turn" : "Next start"}</Text>
          </View>
        ) : null}
        {showApply ? <ApplyButton enabled={picker.canApply} onPress={picker.apply} /> : null}
      </>
    ) : null;

  return (
    <View style={[styles.card, { backgroundColor: p.surface, borderColor: p.border }]} accessibilityLabel={title}>
      {compactModel ? null : (
        <View style={[styles.head, { borderBottomColor: p.border }]}>
          <Text style={[type.small, { color: p.text, fontWeight: "500", flexShrink: 0 }]}>{title}</Text>
          {picker.view?.current && top ? (
            <Text style={[type.small, { color: p.muted, flexShrink: 1 }]} numberOfLines={1}>{picker.view.current}</Text>
          ) : null}
          {applyEnd ? <View style={styles.headEnd}>{applyEnd}</View> : null}
        </View>
      )}
      {picker.loading ? (
        <View style={styles.status}>
          <ActivityIndicator size="small" color={p.muted} />
          <Text style={[type.small, { color: p.muted }]}>Loading</Text>
        </View>
      ) : picker.error ? (
        <Text accessibilityRole="alert" style={[type.small, styles.statusText, { color: c.errorText }]}>{picker.error}</Text>
      ) : rows.length === 0 ? (
        <Text style={[type.small, styles.statusText, { color: p.muted }]}>{picker.kind === "mcp" ? "No MCP servers" : "Nothing to choose"}</Text>
      ) : (
        <ScrollView
          ref={scroll}
          style={[styles.listScroll, { maxHeight: Math.min(320, windowHeight * 0.5) }]}
          contentContainerStyle={compactModel ? styles.listModel : styles.list}
          keyboardShouldPersistTaps="handled"
          nestedScrollEnabled
          accessibilityRole="list"
        >
          {groups ? (
            <GroupedModelRows picker={picker} groups={groups} offsets={offsets.current} />
          ) : (
            rows.map((row, index) => (
              <PickerRowView
                key={row.id}
                row={row}
                active={picker.active === index}
                selected={picker.confirm ? isSelectedCell(rows, undefined, picker.stage, index) : row.current}
                stacked={stacked}
                onLayout={(y) => offsets.current.set(index, y)}
                onPick={() => (row.disabled ? explain(row.disabled) : picker.pick(index))}
                onHighlight={() => picker.highlight(index)}
              />
            ))
          )}
        </ScrollView>
      )}
      {picker.kind === "model" && !picker.loading && !picker.error && rows.length > 0 && (option || compactModel) ? (
        <EffortStrip picker={picker} provider={provider} option={option} end={compactModel ? applyEnd : null} />
      ) : null}
    </View>
  );
}

/**
 * The check button that applies the staged choice: a 28dp square with a hitSlop that makes the touch
 * target 44dp. No fill or border either way (user request 2026-11-27): nothing to apply is a faint
 * muted check, something staged turns the check to the text color.
 */
function ApplyButton(props: { enabled: boolean; onPress: () => void }) {
  const p = usePalette();
  return (
    <Press
      onPress={props.onPress}
      disabled={!props.enabled}
      hitSlop={slopTo(APPLY_SIZE)}
      accessibilityRole="button"
      accessibilityLabel="Apply"
      accessibilityState={{ disabled: !props.enabled }}
      android_ripple={{ color: p.border, foreground: true }}
      style={styles.apply}
    >
      <CheckIcon size={14} strokeWidth={2} color={props.enabled ? p.text : p.muted} style={props.enabled ? undefined : { opacity: 0.4 }} />
    </Press>
  );
}

/**
 * Claude's model rows as the web draws them (groupModelRows): a row per family with its versions as
 * chips, then the rows that are no Claude family. A tap on a chip stages it (the check button applies);
 * a disabled chip says its reason on a tap.
 */
function GroupedModelRows(props: { picker: SessionPicker; groups: ModelGroups; offsets: Map<number, number> }) {
  const { picker, groups, offsets } = props;
  const p = usePalette();
  const rowFor = (row: PickerRow, index: number, text?: { label: string; description: string }) => (
    <PickerRowView
      key={row.id}
      row={row}
      text={text}
      active={picker.active === index}
      selected={picker.confirm ? isSelectedCell(picker.list?.rows ?? [], undefined, picker.stage, index) : row.current}
      stacked={false}
      onLayout={(y) => offsets.set(index, y)}
      onPick={() => (row.disabled ? explain(row.disabled) : picker.pick(index))}
      onHighlight={() => picker.highlight(index)}
    />
  );
  return (
    <>
      {groups.families.map((family) => (
        <View
          key={family.family}
          accessibilityRole="list"
          accessibilityLabel={family.name}
          style={styles.family}
          onLayout={(e) => {
            for (const chip of family.chips) offsets.set(chip.index, e.nativeEvent.layout.y);
          }}
        >
          <Text style={[type.small, styles.familyName, { color: p.muted }]} numberOfLines={1}>{family.name}</Text>
          <View style={styles.chips}>
            {family.chips.map((chip) => (
              <ModelChipView
                key={chip.row.id}
                chip={chip}
                selected={picker.confirm ? isSelectedCell(picker.list?.rows ?? [], groups, picker.stage, chip.index) : chip.current}
                active={chip.indexes.includes(picker.active)}
                onPick={() => (chip.disabled ? explain(chip.disabled) : picker.pick(chip.index))}
                onHighlight={() => picker.highlight(chip.index)}
              />
            ))}
          </View>
        </View>
      ))}
      {groups.others.map((other) => rowFor(other.row, other.index))}
    </>
  );
}

/**
 * A version chip: 32dp tall, 36dp wide at least, with a hitSlop that makes the touch target 44dp. The
 * staged chip is filled; the session's own, while another is staged, keeps a hairline outline.
 */
function ModelChipView(props: { chip: ModelChip; selected: boolean; active: boolean; onPick: () => void; onHighlight: () => void }) {
  const p = usePalette();
  const chrome = useChrome();
  const { chip, active, selected } = props;
  const markedCurrent = chip.current && !selected;
  return (
    <Press
      onPress={props.onPick}
      onLongPress={props.onHighlight}
      hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled: chip.disabled !== null }}
      accessibilityLabel={`${chip.row.option?.label ?? chip.version}${chip.current ? ", current" : ""}${chip.disabled ? `, ${chip.disabled}` : ""}`}
      style={[
        styles.chip,
        markedCurrent && { borderColor: withAlpha(p.text, 0.35) },
        active && !selected && { backgroundColor: chrome.accent },
        selected && { backgroundColor: p.text, borderColor: p.text },
        chip.disabled !== null && { opacity: 0.5 },
      ]}
    >
      <Text style={[ui.sm, { color: selected ? p.bg : p.text, fontWeight: selected || markedCurrent ? "500" : "400", fontVariant: ["tabular-nums"] }]} numberOfLines={1}>{chip.version}</Text>
    </Press>
  );
}

function PickerRowView(props: {
  row: PickerRow;
  /** Words for the row in place of its own (the grouped Default row). */
  text?: { label: string; description: string };
  active: boolean;
  /** The row that is staged, else the session's current one: it carries the check; the session's own, while another is staged, a dot. */
  selected: boolean;
  stacked: boolean;
  onLayout: (y: number) => void;
  onPick: () => void;
  onHighlight: () => void;
}) {
  const p = usePalette();
  const chrome = useChrome();
  const row = props.text ? { ...props.row, label: props.text.label, description: props.text.description } : props.row;
  return (
    <Press
      onPress={props.onPick}
      onLongPress={props.onHighlight}
      onLayout={(e) => props.onLayout(e.nativeEvent.layout.y)}
      accessibilityRole="button"
      accessibilityState={{ selected: props.active, disabled: row.disabled !== null }}
      accessibilityLabel={`${row.label}${row.current ? ", current" : ""}${row.disabled ? `, ${row.disabled}` : ""}`}
      style={[styles.row, props.active && { backgroundColor: chrome.accent }, row.disabled !== null && { opacity: 0.5 }]}
    >
      <View style={styles.check}>
        {props.selected ? <CheckIcon size={14} color={p.text} /> : row.current ? <View style={[styles.currentDot, { backgroundColor: p.muted }]} /> : null}
      </View>
      {props.stacked ? (
        // ChatGPT's menu row: the name, the one-line description under it. A row without a description is the name alone.
        <View style={styles.stack}>
          <Text style={[type.row, { color: p.text, fontWeight: "500", lineHeight: 20 }]} numberOfLines={1}>{row.label}</Text>
          {row.description ? <Text style={[type.small, { color: p.muted }]} numberOfLines={1}>{row.description}</Text> : null}
        </View>
      ) : (
        <>
          <Text style={[type.small, styles.label, { color: p.text }]} numberOfLines={1}>{row.label}</Text>
          <Text style={[type.small, styles.desc, { color: p.muted }]} numberOfLines={1}>{row.description}</Text>
        </>
      )}
      {row.next ? <ChevronRightIcon size={14} color={p.muted} /> : null}
    </Press>
  );
}

/** Half the thumb's width: the first and last stops sit this far in from the track's ends, so the thumb's edges line up with the chips' column. */
const SLIDER_PAD = 7;
const THUMB = 14;
/** The slider's height; its hitSlop brings the touch area to 44dp. */
const SLIDER_TOUCH = 36;
/** The apply button's side; its hitSlop brings the target to 44dp. */
const APPLY_SIZE = 28;
/** The label row under the track, and its distance from it. */
const NAMES_HEIGHT = 16;

/**
 * The model picker's effort slider, right under the chips and as wide as they are (no label: the
 * stops' names under it say what it is): it shows the state only, the chosen stop's name
 * emphasized, with the pending badge and the check button at its end. The stops are auto and the shown model's levels (Codex: the model's own);
 * a model that takes none gets a line saying so. A tap or drag snaps to the nearest stop and stages
 * it when the finger lifts; the session's own stop keeps a hollow mark while another is staged.
 * Plain JavaScript (PanResponder), no native slider module, so it ships over the air.
 */
function EffortStrip(props: { picker: SessionPicker; provider: ProviderId; option: ModelOption | undefined; end: ReactNode }) {
  const { picker, provider, option, end } = props;
  const p = usePalette();
  // The stop under the finger while it is down.
  const [drag, setDrag] = useState<number | null>(null);
  const [width, setWidth] = useState(0);
  const slider = effortSlider(provider, option, drag ?? picker.effortStep);
  const count = slider.stops.length;
  const inner = Math.max(0, width - SLIDER_PAD * 2);
  const mark = picker.effortCurrent >= 0 && picker.effortCurrent !== slider.index ? picker.effortCurrent : -1;
  // The responder is made once; it reads what changes through this ref.
  const live = useRef({ stops: slider.stops, inner, pickEffort: picker.pickEffort });
  live.current = { stops: slider.stops, inner, pickEffort: picker.pickEffort };

  const responder = useMemo(() => {
    let startX = 0;
    const stopAt = (x: number) => sliderStopAt(x - SLIDER_PAD, live.current.inner, live.current.stops.length);
    return PanResponder.create({
      onStartShouldSetPanResponder: () => live.current.stops.length > 0,
      onMoveShouldSetPanResponder: () => live.current.stops.length > 0,
      // The drag stays in the slider: the picker's list and the conversation's swipes do not take it over.
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        startX = e.nativeEvent.locationX;
        setDrag(stopAt(startX));
      },
      onPanResponderMove: (_e, g) => setDrag(stopAt(startX + g.dx)),
      onPanResponderRelease: (_e, g) => {
        const level = live.current.stops[stopAt(startX + g.dx)];
        setDrag(null);
        // One stage for the gesture, not one per stop passed.
        if (level !== undefined) live.current.pickEffort(level);
      },
      onPanResponderTerminate: () => setDrag(null),
    });
  }, []);

  const allNames = sliderNamesFit(slider.stops, inner, 7);
  const x = (i: number) => SLIDER_PAD + sliderFraction(i, count) * inner;
  const track = (
    <View
      {...responder.panHandlers}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessibilityRole="adjustable"
      accessibilityLabel="Effort"
      accessibilityValue={{ min: 0, max: Math.max(0, count - 1), now: Math.max(0, slider.index), text: slider.label }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => {
        const to = slider.index + (e.nativeEvent.actionName === "increment" ? 1 : -1);
        const level = slider.stops[to];
        if (level !== undefined) picker.pickEffort(level);
      }}
      hitSlop={{ top: 4, bottom: 4 }}
      style={styles.sliderTouch}
    >
      {/* The children let touches through so locationX stays the track's. */}
      <View pointerEvents="none" style={[styles.sliderRail, { left: SLIDER_PAD, right: SLIDER_PAD, backgroundColor: p.border }]} />
      <View pointerEvents="none" style={[styles.sliderRail, { left: SLIDER_PAD, width: sliderFraction(slider.index, count) * inner, backgroundColor: withAlpha(p.text, 0.7) }]} />
      {slider.stops.map((stop, i) =>
        i === mark ? (
          <View key={stop} pointerEvents="none" style={[styles.sliderMark, { left: x(i) - 5, borderColor: withAlpha(p.text, 0.6), backgroundColor: p.surface }]} />
        ) : (
          <View
            key={stop}
            pointerEvents="none"
            style={[styles.sliderStop, { left: x(i) - 2, backgroundColor: i <= slider.index ? withAlpha(p.text, 0.7) : withAlpha(p.muted, 0.4) }]}
          />
        ),
      )}
      <View pointerEvents="none" style={[styles.sliderThumb, { left: x(slider.index) - THUMB / 2, backgroundColor: p.text, borderColor: p.surface }]} />
    </View>
  );

  return (
    <View style={styles.strip}>
      <View style={styles.effortBody}>
        {count > 0 ? (
          <>
            {track}
            <View style={styles.sliderNames} pointerEvents="none">
              {slider.stops.map((stop, i) =>
                allNames || i === slider.index ? (
                  <Text
                    key={stop}
                    style={[
                      ui.xs,
                      styles.sliderName,
                      i === 0 ? { left: 0, textAlign: "left" } : i === count - 1 ? { right: 0, textAlign: "right" } : { left: x(i) - 24, textAlign: "center" },
                      { color: i === slider.index ? p.text : p.muted, fontWeight: i === slider.index ? "500" : "400" },
                    ]}
                    numberOfLines={1}
                  >
                    {stop}
                  </Text>
                ) : null,
              )}
            </View>
          </>
        ) : (
          <Press onPress={() => (slider.disabled ? explain(slider.disabled) : undefined)} style={styles.effortNone}>
            <Text style={[type.small, { color: p.muted }]} numberOfLines={1}>{slider.disabled}</Text>
          </Press>
        )}
      </View>
      {end ? <View style={styles.stripEnd}>{end}</View> : null}
    </View>
  );
}

const CHIP_HEIGHT = 32;

const styles = StyleSheet.create({
  // web: rounded-2xl border border-border bg-card, with a shadow under it
  // Right-aligned, under the model button it opens from (user request 2026-11-28).
  card: { alignSelf: "flex-end", minWidth: 288, maxWidth: "100%", borderRadius: 16, borderWidth: 1, overflow: "hidden", elevation: 3 },
  // web: gap-2 border-b px-4 py-2
  head: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 4, minHeight: 36, borderBottomWidth: 1 },
  headEnd: { marginLeft: "auto", flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 0 },
  apply: { width: APPLY_SIZE, height: APPLY_SIZE, borderRadius: 6, borderWidth: 1, borderColor: "transparent", alignItems: "center", justifyContent: "center" },
  badge: { height: 20, minWidth: 20, borderRadius: 4, paddingHorizontal: 3, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  status: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  statusText: { paddingHorizontal: 16, paddingVertical: 12 },
  // web: p-2
  list: { paddingHorizontal: 12, paddingVertical: 6 },
  // A ScrollView grows by default; the list must hug its rows and scroll only past its maxHeight
  listScroll: { flexGrow: 0, flexShrink: 1 },
  // The model picker's list: 12 above, 8 to the slider
  listModel: { paddingHorizontal: 12, paddingTop: 12, paddingBottom: 8 },
  // web: min-h-8 gap-2 rounded-lg px-2 py-1.5; 40 for a finger
  row: { minHeight: 40, flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6 },
  currentDot: { width: 6, height: 6, borderRadius: 3, opacity: 0.6 },
  check: { width: 16, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  stack: { flex: 1, minWidth: 0 },
  // web: max-w-[45%] shrink-0 truncate font-medium text-xs, then the description flex-1 truncate
  label: { maxWidth: "45%", flexShrink: 0, fontWeight: "500" },
  desc: { flex: 1, minWidth: 0 },
  // web: flex gap-2 px-3 pb-1.5, right under the chips
  strip: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingHorizontal: 12, paddingBottom: 12 },
  stripEnd: { height: SLIDER_TOUCH, flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 0 },
  effortBody: { flex: 1, minWidth: 0 },
  effortNone: { height: SLIDER_TOUCH, justifyContent: "center" },
  // The slider: a 36dp touch area (hitSlop to 44dp), a 2dp rail, 4dp stop dots, a 10dp mark and a 14dp thumb, centred on the rail
  sliderTouch: { height: SLIDER_TOUCH, justifyContent: "center" },
  sliderRail: { position: "absolute", top: SLIDER_TOUCH / 2 - 1, height: 2, borderRadius: 1 },
  sliderStop: { position: "absolute", top: SLIDER_TOUCH / 2 - 2, width: 4, height: 4, borderRadius: 2 },
  sliderMark: { position: "absolute", top: SLIDER_TOUCH / 2 - 5, width: 10, height: 10, borderRadius: 5, borderWidth: 1.5 },
  sliderThumb: { position: "absolute", top: (SLIDER_TOUCH - THUMB) / 2, width: THUMB, height: THUMB, borderRadius: THUMB / 2, borderWidth: 2 },
  sliderNames: { height: NAMES_HEIGHT, marginTop: 2 },
  sliderName: { position: "absolute", top: 0, width: 48 },
  // web: gap-2 py-px around the family name and its chips (a 2dp gap between rows)
  family: { flexDirection: "row", alignItems: "flex-start", gap: 8, paddingVertical: 1 },
  familyName: { width: 56, height: CHIP_HEIGHT, flexShrink: 0, fontWeight: "500", textAlignVertical: "center", lineHeight: CHIP_HEIGHT },
  // No flex-grow or zero basis: the card is as wide as its widest row (Opus, five chips), so no row wraps; the chips wrap only when the screen is narrower than that
  chips: { flexShrink: 1, minWidth: 0, flexDirection: "row", flexWrap: "wrap", gap: 4 },
  // web: h-8 min-w-9 rounded-md px-2 (32dp; the hitSlop makes the touch target 44dp)
  // One width for every version chip ("5" and "5.5" alike), as the web's w-10.
  chip: { minHeight: CHIP_HEIGHT, width: 40, borderRadius: 6, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "transparent" },
});
