// A strip at the edge of a sideways scrolling row that fades into the surface behind it, to say
// "more this way" (a row of tabs or chips has no scroll bar). `color` is the opaque color of that
// surface; the strip does not take touches.
import { useId } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

export const EDGE_FADE_WIDTH = 32;

export function EdgeFade(props: { side: "left" | "right"; color: string }) {
  const id = `fade${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const right = props.side === "right";
  return (
    <View pointerEvents="none" style={[styles.strip, right ? { right: 0 } : { left: 0 }]}>
      <Svg width={EDGE_FADE_WIDTH} height="100%">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={props.color} stopOpacity={right ? 0 : 1} />
            <Stop offset="1" stopColor={props.color} stopOpacity={right ? 1 : 0} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { position: "absolute", top: 0, bottom: 0, width: EDGE_FADE_WIDTH },
});
