// The provider marks the web's sidebar shows (components/Icons.tsx: Claude in its orange, OpenAI in
// the foreground color), as images made from those same paths (assets/providers). An image is an
// asset the over-the-air update carries.
import { Image } from "react-native";
import type { ProviderId } from "@maru/shared";
import { CLAUDE_MARK_COLOR, grayscaleOf } from "../../lib/providerMark.ts";
import { usePalette } from "../../theme.ts";

const CLAUDE = require("../../../assets/providers/claude.png") as number;
const OPENAI = require("../../../assets/providers/openai.png") as number;

/**
 * `recede`: a closed session's mark, the web's `opacity-50 grayscale` (SessionSidebar.tsx). Both
 * marks are one color, so the image takes that color's gray as its tint.
 */
export function ProviderIcon(props: { provider: ProviderId; size: number; recede?: boolean }) {
  const p = usePalette();
  const { provider, size } = props;
  // The OpenAI mark is one color; it takes the text color, as the web's `text-foreground`.
  const color = provider === "codex" ? p.text : CLAUDE_MARK_COLOR;
  const tint = props.recede ? grayscaleOf(color) : provider === "codex" ? p.text : undefined;
  return (
    <Image
      source={provider === "claude" ? CLAUDE : OPENAI}
      style={[{ width: size, height: size, opacity: props.recede ? 0.5 : 1 }, tint ? { tintColor: tint } : null]}
      resizeMode="contain"
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}
