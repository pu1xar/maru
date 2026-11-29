// The provider marks' colors (web components/Icons.tsx: Claude in fill #d97757, OpenAI in the text
// color) and CSS `grayscale(1)`, which the web puts on a closed session's mark
// (SessionSidebar.tsx: `opacity-50 grayscale`). Both marks are one color, so tinting the image with
// the gray of that color draws what the filter draws.
// React Native-free, by path, so a node test reads it.

/** The Claude mark's fill on the web. */
export const CLAUDE_MARK_COLOR = "#d97757";

/**
 * A `#rrggbb` color through CSS `grayscale(1)` (Filter Effects: each channel becomes
 * 0.2126 R + 0.7152 G + 0.0722 B, on the sRGB values). Any other form comes back as it is.
 */
export function grayscaleOf(color: string): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (!m) return color;
  const [r, g, b] = [m[1]!, m[2]!, m[3]!].map((h) => parseInt(h, 16)) as [number, number, number];
  const y = Math.round(Math.min(255, Math.max(0, 0.2126 * r + 0.7152 * g + 0.0722 * b)));
  const h = y.toString(16).padStart(2, "0");
  return `#${h}${h}${h}`;
}
