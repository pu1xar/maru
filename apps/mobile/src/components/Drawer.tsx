// The side panels, as in Claude's app: the session list slides over the conversation from the left
// (the menu button or a swipe to the right anywhere on the conversation) and the Files panel from
// the right (the Files button or a swipe to the left anywhere on the conversation). Each closes on the
// scrim, a swipe back toward its edge, or Android back. The session list's surface is the web
// sidebar's (--sidebar), the Files panel's the same side surface (--side-surface).
//
// The opening swipes are one pan responder on the conversation area (useSideSwipes' `openHandlers`),
// not strips at the screen's edges: Android's back gesture owns the left edge. Horizontal scrollers
// inside (code, tables, diffs) keep their own drags, and a drag that starts after a long press (a text
// selection) is left alone. The rules of both sides are in lib/sideSwipe.logic.ts.
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { Animated, BackHandler, Easing, PanResponder, StyleSheet, useWindowDimensions, type GestureResponderHandlers } from "react-native";
import { TextScopeProvider } from "../appearance.tsx";
import { closedX, closesOnRelease, closingClaim, closingX, openingSide, openingX, opensOnRelease, panelWidth, type Side } from "../lib/sideSwipe.logic.ts";
import type { TextScope } from "../lib/appearance.logic.ts";
import { usePalette } from "../theme.ts";
import { Press } from "./Press.tsx";
import { useSidebarColors } from "./sidebar/useSidebarColors.ts";

export interface SideMotion {
  side: Side;
  x: Animated.Value;
  width: number;
}

export interface SideSwipes {
  left: SideMotion;
  right: SideMotion;
  /** Put on the area a horizontal swipe opens a panel from (while both are closed). */
  openHandlers: GestureResponderHandlers;
}

/**
 * The two panels' positions and the swipe that opens either: to the right for the session list, to the
 * left for the Files panel (`rightEnabled` is false while no session is open, so that swipe does nothing).
 */
export function useSideSwipes(cfg: {
  leftOpen: boolean;
  rightOpen: boolean;
  rightEnabled: boolean;
  onOpenLeft: () => void;
  onOpenRight: () => void;
}): SideSwipes {
  const { width: screen } = useWindowDimensions();
  const leftWidth = panelWidth("left", screen);
  const rightWidth = panelWidth("right", screen);
  const left = useRef(new Animated.Value(cfg.leftOpen ? 0 : closedX("left", leftWidth))).current;
  const right = useRef(new Animated.Value(cfg.rightOpen ? 0 : closedX("right", rightWidth))).current;
  const touchStart = useRef(0);
  const active = useRef<Side | null>(null);
  // Read by the responder at gesture time, so it need not be rebuilt as the state changes.
  const live = useRef(cfg);
  live.current = cfg;
  const motions = { left: { x: left, width: leftWidth }, right: { x: right, width: rightWidth } } as const;

  useEffect(() => {
    Animated.timing(left, { toValue: cfg.leftOpen ? 0 : closedX("left", leftWidth), duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [cfg.leftOpen, leftWidth, left]);
  useEffect(() => {
    Animated.timing(right, { toValue: cfg.rightOpen ? 0 : closedX("right", rightWidth), duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [cfg.rightOpen, rightWidth, right]);

  const openSwipe = useMemo(() => {
    const settle = () => {
      const side = active.current;
      active.current = null;
      if (side === null) return;
      const m = motions[side];
      Animated.timing(m.x, { toValue: closedX(side, m.width), duration: 150, useNativeDriver: true }).start();
    };
    return PanResponder.create({
      // Notes when the touch began and lets it go on to the rows (a tap, a press, a scroll).
      onStartShouldSetPanResponderCapture: (e) => {
        touchStart.current = e.nativeEvent.timestamp;
        return false;
      },
      onMoveShouldSetPanResponder: (e, g) => {
        const c = live.current;
        const free = !c.leftOpen && !c.rightOpen;
        const side = openingSide(g, e.nativeEvent.timestamp - touchStart.current, { left: free, right: free && c.rightEnabled });
        active.current = side;
        return side !== null;
      },
      onPanResponderMove: (_e, g) => {
        const side = active.current;
        if (side !== null) motions[side].x.setValue(openingX(side, motions[side].width, g.dx));
      },
      onPanResponderRelease: (_e, g) => {
        const side = active.current;
        if (side !== null && opensOnRelease(side, motions[side].width, g)) {
          active.current = null;
          if (side === "left") live.current.onOpenLeft();
          else live.current.onOpenRight();
        } else settle();
      },
      onPanResponderTerminate: settle,
    });
    // The widths change with the screen; the animated values and the live config do not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leftWidth, rightWidth, left, right]);

  return { left: { side: "left", ...motions.left }, right: { side: "right", ...motions.right }, openHandlers: openSwipe.panHandlers };
}

export function Drawer(props: {
  motion: SideMotion;
  open: boolean;
  onClose: () => void;
  /** The scrim's accessibility label. */
  label: string;
  /** The text scale the panel's text takes (the session list is the sidebar's, the Files panel the UI's). */
  scope?: TextScope;
  children: ReactNode;
}) {
  const { open, onClose } = props;
  const { x, width, side } = props.motion;
  const p = usePalette();
  const sc = useSidebarColors();

  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [open, onClose]);

  const closeSwipe = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) => closingClaim(side, g),
        onPanResponderMove: (_e, g) => x.setValue(closingX(side, g.dx)),
        onPanResponderRelease: (_e, g) => {
          if (closesOnRelease(side, width, g)) onClose();
          else Animated.spring(x, { toValue: 0, useNativeDriver: true }).start();
        },
      }),
    [onClose, side, width, x],
  );

  const scrim = x.interpolate({ inputRange: side === "left" ? [-width, 0] : [0, width], outputRange: side === "left" ? [0, 1] : [1, 0], extrapolate: "clamp" });
  return (
    <>
      <Animated.View pointerEvents={open ? "auto" : "none"} style={[StyleSheet.absoluteFill, { backgroundColor: p.scrim, opacity: scrim }]}>
        <Press style={StyleSheet.absoluteFill} onPress={onClose} android_ripple={{ color: "transparent" }} accessibilityLabel={props.label} />
      </Animated.View>
      <Animated.View
        {...closeSwipe.panHandlers}
        pointerEvents={open ? "auto" : "none"}
        style={[
          side === "left" ? styles.left : styles.right,
          { width, backgroundColor: sc.bg, borderColor: p.border, transform: [{ translateX: x }] },
        ]}
      >
        <TextScopeProvider scope={props.scope ?? "sidebar"}>{props.children}</TextScopeProvider>
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  left: { position: "absolute", left: 0, top: 0, bottom: 0, borderRightWidth: 1, elevation: 12 },
  right: { position: "absolute", right: 0, top: 0, bottom: 0, borderLeftWidth: 1, elevation: 12 },
});
