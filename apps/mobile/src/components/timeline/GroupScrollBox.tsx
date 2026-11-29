// The expanded tool group's own scroll box (web TimelineWorkGroupRows ExpandedWorkGroupEntries):
// the group's entries in a box at most min(18rem, half the screen) tall plus the room opened rows
// take, with a fade at each edge that has more, the reader's place remembered per group, and the
// end followed when an entry arrives while the box sits at its end.
//
// Touch: the box is a nested ScrollView (`nestedScrollEnabled`, as the app's other scrolling boxes
// are: a diff, a tool's output, a thought). It takes vertical drags only while its content is taller
// than the box; a box that fits has `scrollEnabled` off and leaves the drag to the timeline, so the
// page never stops scrolling under a short group. The timeline's own end following is not touched.
import { createContext, type ComponentRef, useCallback, useContext, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ScrollView, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { shouldFollowWorkGroupAppend } from "../../../../web/src/components/chat/MessagesTimeline.logic.ts";
import {
  GROUP_FADE_SIZE,
  groupBoxMaxHeight,
  groupFades,
  groupOverflows,
  openedExtraHeight,
  recalledGroupScroll,
  rememberGroupScroll,
} from "../../lib/groupScroll.logic.ts";
import { usePalette } from "../../theme.ts";

/** Reports a nested row's measured height to the box that holds it (the box adds what opened rows take). */
export const GroupBoxCtx = createContext<((entryId: string, height: number) => void) | null>(null);

/** A row's `onLayout` for the box above it, or undefined outside one. */
export function useGroupEntryLayout(entryId: string): ((e: LayoutChangeEvent) => void) | undefined {
  const report = useContext(GroupBoxCtx);
  return report ? (e) => report(entryId, e.nativeEvent.layout.height) : undefined;
}

function VerticalFade({ edge, color }: { edge: "top" | "bottom"; color: string }) {
  const id = `gfade${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const top = edge === "top";
  return (
    <View pointerEvents="none" style={[styles.fade, top ? { top: 0 } : { bottom: 0 }]}>
      <Svg width="100%" height={GROUP_FADE_SIZE}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color} stopOpacity={top ? 1 : 0} />
            <Stop offset="1" stopColor={color} stopOpacity={top ? 0 : 1} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

export function GroupScrollBox({ anchorKey, entries, children }: { anchorKey: string; entries: ReadonlyArray<{ readonly id: string }>; children: ReactNode }) {
  const p = usePalette();
  const { height: windowHeight } = useWindowDimensions();
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const heights = useRef(new Map<string, number>());
  const [extra, setExtra] = useState(0);
  const [view, setView] = useState({ top: false, bottom: false, overflows: false });
  // What the box last measured, and what the next content size should do about it.
  const m = useRef({ offset: 0, content: 0, viewport: 0, restored: false, follow: false, entries });

  const publish = useCallback(() => {
    const { offset, content, viewport } = m.current;
    const fades = groupFades(offset, content, viewport);
    const overflows = groupOverflows(content, viewport);
    setView((v) => (v.top === fades.top && v.bottom === fades.bottom && v.overflows === overflows ? v : { ...fades, overflows }));
  }, []);

  // Decides, before the new layout arrives, whether an appended entry is followed: only from the end (web shouldFollowWorkGroupAppend).
  useLayoutEffect(() => {
    const s = m.current;
    if (s.entries === entries) return;
    s.follow = s.viewport > 0 && shouldFollowWorkGroupAppend(s.entries, entries, s.content - s.viewport - s.offset);
    s.entries = entries;
  }, [entries]);

  const report = useCallback((entryId: string, height: number) => {
    if (heights.current.get(entryId) === height) return;
    heights.current.set(entryId, height);
    const next = openedExtraHeight(heights.current.values());
    setExtra((current) => (current === next ? current : next));
  }, []);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    m.current.offset = e.nativeEvent.contentOffset.y;
    rememberGroupScroll(anchorKey, m.current.offset);
    publish();
  };
  const onLayout = (e: LayoutChangeEvent) => {
    m.current.viewport = e.nativeEvent.layout.height;
    publish();
  };
  const onContentSizeChange = (_w: number, h: number) => {
    const s = m.current;
    s.content = h;
    if (!s.restored && s.viewport > 0) {
      // The place the reader left: once, when the content is tall enough to hold it.
      const saved = recalledGroupScroll(anchorKey);
      if (saved > 0 && h - s.viewport >= saved) {
        s.restored = true;
        s.offset = saved;
        ref.current?.scrollTo({ y: saved, animated: false });
      } else if (saved === 0 || h > s.viewport) s.restored = true;
    }
    if (s.follow) {
      s.follow = false;
      ref.current?.scrollToEnd({ animated: false });
    }
    publish();
  };

  return (
    <GroupBoxCtx.Provider value={report}>
      <View style={styles.box}>
        <ScrollView
          ref={ref}
          nestedScrollEnabled
          scrollEnabled={view.overflows}
          showsVerticalScrollIndicator={view.overflows}
          overScrollMode="never"
          scrollEventThrottle={32}
          onScroll={onScroll}
          onLayout={onLayout}
          onContentSizeChange={onContentSizeChange}
          accessibilityLabel="Tool call"
          style={{ maxHeight: groupBoxMaxHeight(windowHeight, extra) }}
        >
          {children}
        </ScrollView>
        {view.top ? <VerticalFade edge="top" color={p.bg} /> : null}
        {view.bottom ? <VerticalFade edge="bottom" color={p.bg} /> : null}
      </View>
    </GroupBoxCtx.Provider>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: 6, overflow: "hidden" },
  fade: { position: "absolute", left: 0, right: 0, height: GROUP_FADE_SIZE },
});
