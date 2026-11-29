// Glyphs the terminal mode's text uses that Android's system fonts do not draw (they show as an empty
// box, "tofu"), and the nearest ones that every Android font set has. The CLI's footer writes
// "⏵⏵ accept edits on" with U+23F5, which neither the app's mono fonts nor the system fallbacks
// (Roboto, Noto Sans Symbols) carry; the black right pointing triangle U+25B6 is in Noto Sans Symbols.
// React Native-free.
import { Children, type ReactNode } from "react";

const SUBSTITUTES: Readonly<Record<string, string>> = {
  "⏵": "▶",
};
const PATTERN = new RegExp(`[${Object.keys(SUBSTITUTES).join("")}]`, "g");

/** `text` with each glyph the fonts lack replaced by its substitute. */
export function drawable(text: string): string {
  return text.replace(PATTERN, (g) => SUBSTITUTES[g] ?? g);
}

/** The same for the strings among a run's children (elements are left as they are; Children.map keys the list). */
export function drawableChildren(children: ReactNode): ReactNode {
  if (typeof children === "string") return drawable(children);
  if (!Array.isArray(children)) return children;
  return Children.map(children, (c: ReactNode) => (typeof c === "string" ? drawable(c) : c));
}
