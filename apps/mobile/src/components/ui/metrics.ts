// The web's text sizes outside the conversation (Tailwind's text-xs to text-xl at the 1rem root, with
// its line heights), for the header, sheets, settings and toasts. The conversation area scales them
// by the conversation text size (index.css [data-chat-text]); `chat` holds that scale at the default
// 15pt (15 over the theme's 14), used by what the web draws inside the conversation canvas: the
// find bar, the banners, the empty states. On a phone-wide web the controls use text-base (16)
// where a wider screen uses text-sm, so `base` is the control size here.
export const ui = {
  xs: { fontSize: 12, lineHeight: 16 },
  sm: { fontSize: 14, lineHeight: 20 },
  base: { fontSize: 16, lineHeight: 24 },
  xl: { fontSize: 20, lineHeight: 28 },
} as const;

export const chat = {
  xs: { fontSize: 13, lineHeight: 18 },
  sm: { fontSize: 15, lineHeight: 22 },
  base: { fontSize: 17, lineHeight: 24 },
  xl: { fontSize: 21, lineHeight: 30 },
} as const;

/**
 * The top margin that centers an icon of `size` on the first line of text beside it (a row aligned
 * to its top so the text can wrap): half of what the line is taller than the icon.
 */
export function iconLineInset(line: { lineHeight: number }, size: number): number {
  return (line.lineHeight - size) / 2;
}

/** The web's control radius (--control-radius, rounded-lg: 0.5rem). */
export const CONTROL_RADIUS = 8;

/**
 * The web's Badge at size sm below the `sm` breakpoint, which a phone is (ui/badge.tsx: h-5, min-w-5,
 * rounded-[.25rem], px-[3px]); the sidebar's Badge and the header's count badges share it.
 */
export const BADGE_SM = { height: 20, minWidth: 20, borderRadius: 4, paddingHorizontal: 3 } as const;

/** Material's touch target: every tappable thing reaches this many dp in both directions. */
export const TOUCH_TARGET = 48;

/**
 * The hitSlop that brings a control of `width` by `height` up to the touch target. The control keeps
 * its look; the slop lies outside it (a neighbor's own box wins where two overlap).
 */
export function slopTo(width: number, height: number = width): { top: number; bottom: number; left: number; right: number } {
  const x = Math.max(0, (TOUCH_TARGET - width) / 2);
  const y = Math.max(0, (TOUCH_TARGET - height) / 2);
  return { top: y, bottom: y, left: x, right: x };
}
