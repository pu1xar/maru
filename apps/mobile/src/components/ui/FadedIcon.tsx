// An icon drawn at a lower opacity as one picture, as the web's CSS `opacity` on an svg does. An
// opacity on the svg itself is applied to each of its strokes on Android, so the places where the
// icon's paths meet show brighter spots and the whole glyph comes out dimmer than the web's. The
// view composites its child off screen first (needsOffscreenAlphaCompositing), then fades it.
import type { ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";

export function FadedIcon(props: { opacity: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  return (
    <View needsOffscreenAlphaCompositing style={[{ opacity: props.opacity }, props.style]}>
      {props.children}
    </View>
  );
}
