// The web's form parts at phone width: Label (ui/label.tsx), Input and Textarea (ui/input.tsx,
// textarea.tsx: border-input, the field fill, radius 8, text-base, focus border in the primary),
// Select (ui/select.tsx: a trigger with a chevron, a popup of --popover under it) and the segmented
// ToggleGroup (ui/toggle-group.tsx). The web's 3px focus ring and inner top highlight are left out.
// A single-line field and a select trigger are 48 tall (Material's touch target; the web's 32 is for
// a pointer), and the select's popup opens up when the room below is short.
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type TextInputProps } from "react-native";
import { Text, TextInput } from "./Text.tsx";
import { CheckIcon, ChevronDownIcon } from "lucide-react-native";
import { FadedIcon } from "./FadedIcon.tsx";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scaleAlpha } from "../../lib/chromeColors.ts";
import { usePalette } from "../../theme.ts";
import { Press } from "../Press.tsx";
import { EdgeFade } from "./EdgeFade.tsx";
import { CONTROL_RADIUS, TOUCH_TARGET, slopTo, ui } from "./metrics.ts";
import { OPTION_HEIGHT, POPUP_PAD, popupPlacement } from "./popupPlacement.ts";
import { useChrome } from "./useChrome.ts";

/** Label: text-base/4.5 on a phone, font-medium, the foreground. */
export function FieldLabel(props: { children: string }) {
  const p = usePalette();
  return <Text style={{ fontSize: 16, lineHeight: 18, fontWeight: "500", color: p.text }}>{props.children}</Text>;
}

/** A field's label over its control, gap-1.5 (the dialog's field group). */
export function Field(props: { label: string; children: ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <FieldLabel>{props.label}</FieldLabel>
      {props.children}
    </View>
  );
}

/** Input (48 with its border, px 9) or Textarea with `rows`. */
export function TextField(props: Omit<TextInputProps, "style"> & { rows?: number; mono?: boolean; numeric?: boolean; invalid?: boolean }) {
  const p = usePalette();
  const c = useChrome();
  const [focused, setFocused] = useState(false);
  const { rows, mono, numeric, editable, invalid, ...rest } = props;
  const multiline = rows !== undefined;
  return (
    <TextInput
      {...rest}
      multiline={multiline}
      editable={editable}
      onFocus={(e) => {
        setFocused(true);
        props.onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        props.onBlur?.(e);
      }}
      placeholderTextColor={p.muted}
      style={[
        styles.input,
        ui.base,
        {
          color: p.text,
          backgroundColor: c.inputFill,
          // aria-invalid: border-destructive at 36%, 64% while focused (ui/input.tsx).
          borderColor: invalid ? scaleAlpha(c.toastIcon.error, focused ? 0.64 : 0.36) : focused ? p.accent : c.controlBorder,
          opacity: editable === false ? 0.64 : 1,
        },
        multiline
          ? // field-sizing: content, min-h = rows lines + 2 * (6 - 1), max-h-64, plus the border.
            { minHeight: rows * 24 + 10 + 2, maxHeight: 256, paddingHorizontal: 11, paddingVertical: 5, textAlignVertical: "top" }
          : { minHeight: TOUCH_TARGET, paddingHorizontal: 9, paddingVertical: 0 },
        mono ? { fontFamily: "monospace" } : null,
        numeric ? { textAlign: "center" } : null,
      ]}
    />
  );
}

/** Select: a trigger showing the value, and a popup list of the options over or under it. */
export function SelectField(props: {
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  empty?: string;
  /** Only the trigger, for a settings row whose title is the label; as wide as the row so a long value fits. */
  bare?: boolean;
  /** Leaves out the check on the chosen option (the web dialog selects pass hideIndicator). */
  hideIndicator?: boolean;
  onChange: (value: string) => void;
}) {
  const p = usePalette();
  const c = useChrome();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const trigger = useRef<ComponentRef<typeof View>>(null);
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const [at, setAt] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const shown = props.options.find((o) => o.value === props.value)?.label ?? props.value;
  const open = () => {
    trigger.current?.measureInWindow((x, y, w, h) => setAt({ x, y, w, h }));
  };
  const place = at ? popupPlacement({ trigger: at, windowHeight, insetTop: insets.top, insetBottom: insets.bottom, options: props.options.length }) : null;
  return (
    <View style={[{ gap: 6, minWidth: 0 }, props.bare ? { width: "100%" } : null]}>
      {props.bare ? null : <FieldLabel>{props.label}</FieldLabel>}
      <View ref={trigger} collapsable={false}>
        <Press
          onPress={open}
          accessibilityRole="combobox"
          accessibilityLabel={props.label}
          accessibilityValue={{ text: shown }}
          style={[styles.trigger, { backgroundColor: c.inputFill, borderColor: c.controlBorder }]}
        >
          <Text style={[ui.base, styles.triggerText, { color: p.text }]} numberOfLines={1}>{shown}</Text>
          <FadedIcon opacity={0.7}><ChevronDownIcon size={14} color={p.muted} /></FadedIcon>
        </Press>
      </View>
      <Modal visible={at !== null} transparent animationType="fade" onRequestClose={() => setAt(null)}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setAt(null)} accessibilityLabel="Close" />
        {at && place ? (
          <View
            style={[
              styles.popup,
              place.side === "down" ? { top: place.top } : { bottom: place.bottom },
              { left: at.x, minWidth: at.w, backgroundColor: p.surface, borderColor: p.border },
            ]}
          >
            <ScrollView ref={list} style={{ maxHeight: place.maxHeight }} contentContainerStyle={{ padding: POPUP_PAD }} persistentScrollbar>
              {props.options.length === 0 && props.empty ? <Text style={[ui.xs, { color: p.muted, padding: 8 }]}>{props.empty}</Text> : null}
              {props.options.map((o) => {
                const on = o.value === props.value;
                return (
                  <Press
                    key={o.value || "-"}
                    onPress={() => {
                      setAt(null);
                      props.onChange(o.value);
                    }}
                    onLayout={
                      on
                        ? (e: LayoutChangeEvent) => {
                            // The list opens with the current value in view (a long list opens at its top otherwise).
                            list.current?.scrollTo({ y: Math.max(0, e.nativeEvent.layout.y - OPTION_HEIGHT), animated: false });
                          }
                        : undefined
                    }
                    accessibilityRole="menuitem"
                    accessibilityState={{ selected: on }}
                    style={[styles.item, on ? { backgroundColor: scaleAlpha(p.text, 0.08) } : null]}
                  >
                    <Text style={[ui.base, { color: p.text, flex: 1, minWidth: 0, fontWeight: on ? "500" : "400" }]} numberOfLines={1}>{o.label}</Text>
                    {on && !props.hideIndicator ? <CheckIcon size={16} color={p.text} /> : null}
                  </Press>
                );
              })}
            </ScrollView>
          </View>
        ) : null}
      </Modal>
    </View>
  );
}

/** The segmented ToggleGroup: a --input at 40% track with 2 around, items of 24 with the shown one on the control surface and a 10% ring. */
export function Segmented(props: {
  label: string;
  items: readonly { value: string; label: string; icon?: ReactNode }[];
  value: string;
  onPick: (value: string) => void;
  /** One row that scrolls sideways (chips with 48 tall tap targets) instead of the fixed track. */
  scroll?: boolean;
  /** The opaque color behind a scrolling row, for the fade at its edges (the sheet's canvas by default). */
  fadeColor?: string;
}) {
  const p = usePalette();
  const c = useChrome();
  if (props.scroll) return <ScrollChips {...props} fadeColor={props.fadeColor ?? p.bg} />;
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={props.label}
      style={[styles.segTrack, { backgroundColor: c.segmentTrack }]}
    >
      {props.items.map((it) => {
        const on = it.value === props.value;
        return (
          <Press
            key={it.value}
            onPress={() => props.onPick(it.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            hitSlop={slopTo(TOUCH_TARGET, 24)}
            style={[styles.segItem, on ? { backgroundColor: c.segmentOn, borderColor: c.segmentOnRing } : null]}
          >
            {it.icon}
            <Text style={[ui.xs, { color: on ? p.text : p.muted, fontWeight: "500" }]}>{it.label}</Text>
          </Press>
        );
      })}
    </View>
  );
}

/**
 * A row of chips that scrolls sideways when its items do not fit: each tap target is 48 tall, the
 * pill inside is 30. A row has no scroll bar, so the edge that has more behind it fades out, and
 * the picked chip is scrolled into view when it changes.
 */
function ScrollChips(props: {
  label: string;
  items: readonly { value: string; label: string; icon?: ReactNode }[];
  value: string;
  onPick: (value: string) => void;
  fadeColor: string;
}) {
  const p = usePalette();
  const c = useChrome();
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const chipAt = useRef(new Map<string, { x: number; w: number }>());
  const [metrics, setMetrics] = useState({ x: 0, viewW: 0, contentW: 0 });
  const more = { left: metrics.x > 1, right: metrics.x + metrics.viewW < metrics.contentW - 1 };
  const bring = (value: string, viewW: number) => {
    const at = chipAt.current.get(value);
    if (!at || viewW === 0) return;
    // Centered when it can be: the neighbors on both sides show that the row goes on.
    scroller.current?.scrollTo({ x: Math.max(0, at.x + at.w / 2 - viewW / 2), animated: true });
  };
  // The picked chip comes into view when the value changes from outside too (a remembered view read after the first draw).
  useEffect(() => bring(props.value, metrics.viewW), [props.value, metrics.viewW]);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
    setMetrics({ x: contentOffset.x, viewW: layoutMeasurement.width, contentW: contentSize.width });
  };
  return (
    <View>
      <ScrollView
        ref={scroller}
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityRole="radiogroup"
        accessibilityLabel={props.label}
        contentContainerStyle={styles.chips}
        scrollEventThrottle={32}
        onScroll={onScroll}
        onLayout={(e) => {
          const viewW = e.nativeEvent.layout.width;
          setMetrics((m) => ({ ...m, viewW }));
          bring(props.value, viewW);
        }}
        onContentSizeChange={(contentW) => setMetrics((m) => ({ ...m, contentW }))}
      >
        {props.items.map((it) => {
          const on = it.value === props.value;
          return (
            <Press
              key={it.value}
              onPress={() => {
                props.onPick(it.value);
                bring(it.value, metrics.viewW);
              }}
              onLayout={(e: LayoutChangeEvent) => {
                const { x, width } = e.nativeEvent.layout;
                chipAt.current.set(it.value, { x, w: width });
                if (on) bring(it.value, metrics.viewW);
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              style={styles.chipHit}
            >
              <View style={[styles.chip, on ? { backgroundColor: c.segmentTrack } : null]}>
                {it.icon}
                <Text style={[ui.sm, { color: on ? p.text : p.muted, fontWeight: "500" }]}>{it.label}</Text>
              </View>
            </Press>
          );
        })}
      </ScrollView>
      {more.left ? <EdgeFade side="left" color={props.fadeColor} /> : null}
      {more.right ? <EdgeFade side="right" color={props.fadeColor} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  input: { borderWidth: 1, borderRadius: CONTROL_RADIUS, width: "100%" },
  trigger: { minHeight: TOUCH_TARGET, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6, borderWidth: 1, borderRadius: CONTROL_RADIUS, paddingHorizontal: 9, overflow: "hidden" },
  triggerText: { flex: 1, minWidth: 0 },
  popup: { position: "absolute", borderWidth: 1, borderRadius: CONTROL_RADIUS, elevation: 8, maxWidth: "92%" },
  item: { minHeight: OPTION_HEIGHT, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, borderRadius: 4 },
  chips: { flexDirection: "row", alignItems: "center", gap: 4 },
  chipHit: { height: TOUCH_TARGET, justifyContent: "center" },
  chip: { height: 30, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, borderRadius: 15 },
  segTrack: { flexDirection: "row", alignSelf: "flex-start", gap: 2, padding: 2, borderRadius: CONTROL_RADIUS },
  segItem: { height: 24, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10, borderRadius: 6, borderWidth: 1, borderColor: "transparent" },
});
