// The running state of a live line. The web sweeps a light band across the label (index.css
// live-tool-shine, live-activity-focus); a band needs a gradient mask, which React Native has only
// through a native module, so the label breathes between 45% and full strength instead. With the
// phone's reduce motion on there is no animation at all, as the web's live-tool-shine only runs under
// prefers-reduced-motion: no-preference: the label stays in its plain color.
import { useEffect, useRef, type ReactNode } from "react";
import { Animated, type StyleProp, type ViewStyle } from "react-native";
import { useReduceMotion } from "../../lib/useReduceMotion.ts";

export function Shine({ active, children, style }: { active: boolean; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const opacity = useRef(new Animated.Value(1)).current;
  const reduce = useReduceMotion();
  useEffect(() => {
    if (!active || reduce) {
      opacity.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.45, duration: 1000, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 1000, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [active, reduce, opacity]);
  return <Animated.View style={[{ opacity }, style]}>{children}</Animated.View>;
}
