// The web's Checkbox (ui/checkbox.tsx) at phone width: size-4.5 (18), rounded .25rem, an outline on
// the field fill, the primary fill with a check when on, 64% opacity while disabled. The outline is
// the control's own edge, so it is `controlBorder` (3:1 on the canvas, WCAG 1.4.11) where the web
// uses the quieter --input. The touch target is 48 around it (hitSlop), the web's pointer-coarse
// hit area at Material's size.
import { StyleSheet, View } from "react-native";
import { CheckIcon } from "lucide-react-native";
import { usePalette } from "../../theme.ts";
import { Press } from "../Press.tsx";
import { slopTo } from "./metrics.ts";
import { useChrome } from "./useChrome.ts";

export function Checkbox(props: { checked: boolean; disabled?: boolean; label: string; onChange: (on: boolean) => void }) {
  const p = usePalette();
  const c = useChrome();
  return (
    <Press
      onPress={() => props.onChange(!props.checked)}
      disabled={props.disabled}
      hitSlop={slopTo(18)}
      accessibilityRole="checkbox"
      accessibilityLabel={props.label}
      accessibilityState={{ checked: props.checked, disabled: !!props.disabled }}
      android_ripple={{ color: c.accent, borderless: true, radius: 24 }}
      style={[
        styles.box,
        { borderColor: props.checked ? p.accent : c.controlBorder, backgroundColor: props.checked ? p.accent : c.inputFill, opacity: props.disabled ? 0.64 : 1 },
      ]}
    >
      <View style={styles.mark}>{props.checked ? <CheckIcon size={14} strokeWidth={3} color={p.onAccent} /> : null}</View>
    </Press>
  );
}

const styles = StyleSheet.create({
  box: { width: 18, height: 18, borderRadius: 4, borderWidth: 1, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  mark: { alignItems: "center", justifyContent: "center" },
});
