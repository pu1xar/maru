// The open thread's conversation: the rows the web would draw (lib/useTimeline), oldest first with
// the newest at the bottom. The list is not inverted (Android draws an inverted list by flipping
// the scroll view and each cell, which mirrors the selection handles and the copy menu), so the
// end is followed by hand (lib/timelineEnd.ts); scrolling up near the oldest row asks for the
// previous page, and maintainVisibleContentPosition keeps the reader's place when it arrives.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import { FlatList, StyleSheet, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { Text } from "../ui/Text.tsx";
import { ChevronDownIcon } from "lucide-react-native";
import type { ThreadSnapshot } from "@maru/shared";
import { splitLiveTail, type MessagesTimelineRow } from "../../lib/timeline.ts";
import { sendMovedList, showJumpToEnd, withAlpha } from "../../lib/timelineView.ts";
import { FOLLOW_FRAMES, JUMP_SETTLE_MS, KEEP_PLACE_LINGER_MS, distanceFromEnd, endOffset, followTarget, isAtEnd, nearStart, sizeChanged } from "../../lib/timelineEnd.ts";
import { useTimeline } from "../../lib/useTimeline.ts";
import { usePalette } from "../../theme.ts";
import { type } from "../../typography.ts";
import { Press } from "../Press.tsx";
import { NO_BACKGROUND, TimelineCtx, type BackgroundOffer, type TimelineCtxValue } from "./TimelineContext.ts";
import { FindRow } from "./FindRow.tsx";
import { useFindScroll } from "./useFindScroll.ts";
import type { FindVisible, TimelineFind } from "../../lib/threadFind.ts";

export function Timeline(props: {
  snapshot: ThreadSnapshot;
  cwd: string | null;
  loadingOlder: boolean;
  onLoadOlder: () => void;
  onOpenThread: (threadId: string) => void;
  /** Under the newest row: the messages still waiting in the queue (QueuedRows). */
  tail?: ReactNode;
  /** Counts the messages the reader sent; a new value brings the list back to its end (DESIGN.md 4.4, sending brings the end). */
  sendTick?: number;
  /** The conversation find (DESIGN.md 6u): the query to paint and the step to bring on screen. */
  find?: TimelineFind | null;
  /** Written with what is on screen, for a find that starts at the reader's place. */
  visibleRef?: MutableRefObject<FindVisible>;
  /** The "Background" buttons' offer (web BackgroundOfferContext); none without it. */
  background?: BackgroundOffer;
}) {
  const p = usePalette();
  const view = useTimeline(props.snapshot);
  const subagents = props.snapshot.subagents;
  const subagentsById = useMemo(() => new Map(subagents.map((a) => [a.id, a] as const)), [subagents]);
  const { onOpenThread } = props;
  const find = props.find ?? null;
  const background = props.background ?? NO_BACKGROUND;
  // Built from stable parts only, so a streamed update re-renders the rows that changed, not all.
  const isWorking = view?.isWorking ?? false;
  const latestRunId = view?.latestRunId ?? null;
  const toggleRun = view?.toggleRun;
  const toggleGroup = view?.toggleGroup;
  const toggleAttempt = view?.toggleAttempt;
  const ctx = useMemo<TimelineCtxValue | null>(
    () =>
      toggleRun && toggleGroup && toggleAttempt
        ? { workspaceRoot: props.cwd ?? undefined, subagentsById, isWorking, latestRunId, toggleRun, toggleGroup, toggleAttempt, openThread: onOpenThread, find, background }
        : null,
    [props.cwd, subagentsById, isWorking, latestRunId, toggleRun, toggleGroup, toggleAttempt, onOpenThread, find, background],
  );
  const listRef = useRef<FlatList<MessagesTimelineRow>>(null);
  const [away, setAway] = useState(false);
  const seenTick = useRef(props.sendTick);
  // What the list last measured. `following` is true while the reader sits at the end: new content
  // and a shrunk viewport (the composer growing) then keep the end in view. Only the reader's
  // finger changes it (lib/timelineEnd.ts): `dragging` while the finger is down, `flinging` for
  // the fling that can follow. `jumpUntil` is when an animated jump the list started is left alone.
  const metrics = useRef(freshMetrics());
  const frame = useRef<number | null>(null);
  const jumpTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopFollowing = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
  }, []);
  useEffect(
    () => () => {
      stopFollowing();
      if (jumpTimer.current) clearTimeout(jumpTimer.current);
    },
    [stopFollowing],
  );
  // Scrolls down to the end of the content when the list follows it and the end is below the
  // current offset; never up. The content height is the layout's (onContentSizeChange), which the
  // native view can take a frame or more later: a scroll sent before then stops at the old end, so
  // the list asks again on the next frames until the offset reached the end (FOLLOW_FRAMES).
  const scrollDown = useCallback(() => {
    const m = metrics.current;
    if (!m.following || m.dragging || m.flinging || Date.now() < m.jumpUntil) return false;
    const target = followTarget(m.offset, m.content, m.layout);
    if (target === null) return false;
    listRef.current?.scrollToOffset({ offset: target, animated: false });
    return true;
  }, []);
  const follow = useCallback(() => {
    stopFollowing();
    if (!scrollDown()) return;
    let frames = FOLLOW_FRAMES;
    const next = () => {
      frame.current = null;
      if (scrollDown() && --frames > 0) frame.current = requestAnimationFrame(next);
    };
    frame.current = requestAnimationFrame(next);
  }, [scrollDown, stopFollowing]);
  const goToEnd = useCallback(
    (animated: boolean) => {
      const m = metrics.current;
      // A fling the reader started is cut by this scroll, and no momentum end event is sent for it.
      Object.assign(m, { following: true, dragging: false, flinging: false });
      setAway(false);
      stopFollowing();
      if (jumpTimer.current) clearTimeout(jumpTimer.current);
      if (!animated) {
        m.jumpUntil = 0;
        follow();
        return;
      }
      // The smooth scroll keeps its target while it runs and overrides scrolls sent meanwhile, so the
      // list leaves it alone and catches up with what arrived meanwhile when it ends.
      m.jumpUntil = Date.now() + JUMP_SETTLE_MS;
      listRef.current?.scrollToOffset({ offset: endOffset(m.content, m.layout), animated: true });
      jumpTimer.current = setTimeout(() => {
        m.jumpUntil = 0;
        follow();
      }, JUMP_SETTLE_MS);
    },
    [follow, stopFollowing],
  );
  // Sending while reading far up returns to the end, where the waiting bubble and the sent message sit.
  useEffect(() => {
    const moved = sendMovedList(seenTick.current, props.sendTick);
    seenTick.current = props.sendTick;
    if (moved) goToEnd(true);
  }, [props.sendTick, goToEnd]);
  // A switched thread opens at its newest row.
  useEffect(() => {
    metrics.current = freshMetrics();
    setAway(false);
  }, [props.snapshot.threadId]);
  const { hasMoreBefore } = props.snapshot;
  const { loadingOlder, onLoadOlder } = props;
  // maintainVisibleContentPosition is on only while an older page is loading, and for a moment after
  // it landed: left on, a long press that starts a text selection moves the list (the native helper
  // re-anchors on that commit and scrolls by the difference).
  const [keepPlace, setKeepPlace] = useState(false);
  useEffect(() => {
    if (loadingOlder) {
      setKeepPlace(true);
      return;
    }
    const t = setTimeout(() => setKeepPlace(false), KEEP_PLACE_LINGER_MS);
    return () => clearTimeout(t);
  }, [loadingOlder]);
  const askOlder = useCallback(() => {
    if (hasMoreBefore && !loadingOlder) onLoadOlder();
  }, [hasMoreBefore, loadingOlder, onLoadOlder]);
  // Where the list is, from a scroll event. The content height stays the one onContentSizeChange
  // gave: the event's can be an older one while the native view catches up.
  const readScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const m = metrics.current;
    m.offset = e.nativeEvent.contentOffset.y;
    m.layout = e.nativeEvent.layoutMeasurement.height;
  }, []);
  // A scroll that is not the reader's and still leaves the end below (one that stopped at an old
  // end) is followed up here.
  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      readScroll(e);
      const m = metrics.current;
      setAway(!m.following && showJumpToEnd(distanceFromEnd(m.offset, m.content, m.layout)));
      if (m.following && frame.current === null) scrollDown();
      if (m.settled && nearStart(m.offset, m.layout)) askOlder();
    },
    [askOlder, readScroll, scrollDown],
  );
  // The reader's finger: a drag stops following, and where the drag or its fling ends decides
  // whether the list follows again.
  const settleFinger = useCallback(() => {
    const m = metrics.current;
    m.following = isAtEnd(m.offset, m.content, m.layout);
    setAway(!m.following && showJumpToEnd(distanceFromEnd(m.offset, m.content, m.layout)));
    if (m.following) follow();
  }, [follow]);
  const onScrollBeginDrag = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      readScroll(e);
      Object.assign(metrics.current, { dragging: true, flinging: false, following: false, jumpUntil: 0 });
      stopFollowing();
      if (jumpTimer.current) clearTimeout(jumpTimer.current);
    },
    [readScroll, stopFollowing],
  );
  const onScrollEndDrag = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      readScroll(e);
      const m = metrics.current;
      m.dragging = false;
      // A release with speed flings on (the momentum events follow); without, the drag ends here.
      if (Math.abs(e.nativeEvent.velocity?.y ?? 0) > FLING_VELOCITY) m.flinging = true;
      else settleFinger();
    },
    [readScroll, settleFinger],
  );
  const onMomentumScrollBegin = useCallback(() => {
    const m = metrics.current;
    // Android also sends momentum events for the list's own animated jump; only a fling is the reader's.
    if (Date.now() >= m.jumpUntil) m.flinging = true;
  }, []);
  const onMomentumScrollEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      readScroll(e);
      const m = metrics.current;
      if (!m.flinging) return;
      m.flinging = false;
      settleFinger();
    },
    [readScroll, settleFinger],
  );
  const onContentSizeChange = useCallback(
    (_w: number, h: number) => {
      const m = metrics.current;
      const changed = sizeChanged(m.content, h);
      m.content = h;
      if (changed && m.following) {
        follow();
        if (m.layout > 0 && h >= m.layout) m.settled = true;
      }
      // A page that does not fill the screen has nothing to scroll up through: ask for more.
      if (m.layout > 0 && h < m.layout) askOlder();
    },
    [askOlder, follow],
  );
  const onLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const m = metrics.current;
      const changed = sizeChanged(m.layout, e.nativeEvent.layout.height);
      m.layout = e.nativeEvent.layout.height;
      if (changed && m.following) follow();
    },
    [follow],
  );
  const rows = view?.rows;
  // The running turn's live rows sit under the list's cells (lib/timeline.ts splitLiveTail).
  const { listed: data, live } = useMemo(() => splitLiveTail(rows ?? []), [rows]);
  const findScroll = useFindScroll({ listRef, data, view, find, visibleRef: props.visibleRef });
  if (!view || !ctx) return null;
  if (data.length === 0 && live.length === 0 && !view.isWorking && !props.snapshot.hasMoreBefore && !props.tail) {
    return (
      <View style={styles.empty}>
        <Text style={[type.row, { color: p.muted }]}>No conversation to show</Text>
      </View>
    );
  }
  return (
    <TimelineCtx.Provider value={ctx}>
      <View style={styles.fill}>
      <FlatList
        ref={listRef}
        // One list per thread, so a switch starts at the newest row (as the web keys its list).
        key={props.snapshot.threadId}
        data={data}
        keyExtractor={keyOf}
        renderItem={renderRow}
        contentContainerStyle={styles.content}
        // The reader's place holds when an older page lands above it.
        maintainVisibleContentPosition={keepPlace ? KEEP_PLACE : undefined}
        // Android detaches clipped cells, and a detached cell loses its text selection and handles.
        removeClippedSubviews={false}
        onContentSizeChange={onContentSizeChange}
        onLayout={onLayout}
        ListHeaderComponent={
          props.snapshot.hasMoreBefore ? (
            <HistoryControl loading={props.loadingOlder} onLoad={props.onLoadOlder} color={p.muted} rule={withAlpha(p.border, 0.7)} />
          ) : undefined
        }
        // The running turn's live rows and the tail (queued messages) sit under the newest row.
        ListFooterComponent={live.length > 0 || props.tail ? <LiveRows rows={live} tail={props.tail} /> : undefined}
        keyboardShouldPersistTaps="handled"
        onScroll={onScroll}
        onScrollBeginDrag={onScrollBeginDrag}
        onScrollEndDrag={onScrollEndDrag}
        onMomentumScrollBegin={onMomentumScrollBegin}
        onMomentumScrollEnd={onMomentumScrollEnd}
        scrollEventThrottle={100}
        {...findScroll}
      />
      {away ? (
        <View pointerEvents="box-none" style={styles.jumpFrame}>
          <Press
            onPress={() => goToEnd(true)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Jump to bottom"
            style={[styles.jump, { backgroundColor: withAlpha(p.bg, 0.8), borderColor: withAlpha(p.border, 0.6) }]}
          >
            <ChevronDownIcon size={14} color={p.muted} style={styles.jumpIcon} />
            <Text style={[type.row, { color: p.text, fontWeight: "500" }]}>Jump to bottom</Text>
          </Press>
        </View>
      ) : null}
      </View>
    </TimelineCtx.Provider>
  );
}

/**
 * The running turn's live rows under the list's cells, then the tail. They change one render after
 * the list's data: rows arriving at the end are drawn by the list in the render that follows the
 * data change (VirtualizedList adds cells past its window in componentDidUpdate), and this render
 * goes with that one, so a live row that shrinks while rows arrive (a running tool folding into
 * its group) does not shorten the content for a frame and pull a list at its end up.
 */
function LiveRows({ rows, tail }: { rows: readonly MessagesTimelineRow[]; tail?: ReactNode }) {
  const [shown, setShown] = useState(rows);
  useLayoutEffect(() => {
    setShown(rows);
  }, [rows]);
  return (
    <>
      {shown.map((row) => (
        <FindRow key={row.id} row={row} />
      ))}
      {tail}
    </>
  );
}

/** "Load earlier history" between two rules at the top of the list (web TimelineHistoryControl); the list also asks on its own near the top (Timeline's onScroll). */
function HistoryControl({ loading, onLoad, color, rule }: { loading: boolean; onLoad: () => void; color: string; rule: string }) {
  return (
    <Press onPress={onLoad} disabled={loading} hitSlop={8} accessibilityRole="button" accessibilityLabel="Load earlier history" style={styles.history}>
      <View style={[styles.rule, { backgroundColor: rule }]} />
      <Text style={[type.small, { color }]}>{loading ? "Loading earlier history" : "Load earlier history"}</Text>
      <View style={[styles.rule, { backgroundColor: rule }]} />
    </Press>
  );
}

const freshMetrics = () => ({ offset: 0, content: 0, layout: 0, following: true, settled: false, dragging: false, flinging: false, jumpUntil: 0 });
/** A drag released faster than this (Android's velocity, px per ms) goes on as a fling. */
const FLING_VELOCITY = 0.05;
const KEEP_PLACE = { minIndexForVisible: 0 } as const;
const keyOf = (row: MessagesTimelineRow) => row.id;
const renderRow = ({ item }: { item: MessagesTimelineRow }) => <FindRow row={item} />;

const styles = StyleSheet.create({
  empty: { flex: 1, alignItems: "center", justifyContent: "center" },
  fill: { flex: 1 },
  // The list's top and bottom space is 12 (web TIMELINE_LIST_HEADER h-3, the footer's h-3).
  // A conversation shorter than the screen sits at the bottom, by the composer, as the inverted list
  // drew it (flexGrow fills the viewport, flex-end puts the rows at its foot). The plain list would
  // otherwise start them at the top, and with nothing to scroll the end-following cannot move them.
  content: { paddingVertical: 12, flexGrow: 1, justifyContent: "flex-end" },
  history: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 6, marginBottom: 8 },
  rule: { flex: 1, height: 1 },
  jumpIcon: { marginHorizontal: -2 },
  jumpFrame: { position: "absolute", left: 0, right: 0, bottom: 8, paddingVertical: 6, alignItems: "center" },
  // web: Button size xs, variant glass: h-7 text-sm below the sm width (the 24 and text-xs are the wide screen's), the icon muted with -mx-0.5
  jump: { flexDirection: "row", alignItems: "center", gap: 4, height: 28, paddingHorizontal: 7, borderRadius: 999, borderWidth: 1, elevation: 1 },
});
