// Where a select's popup goes (components/ui/Fields.tsx SelectField). React Native-free.
import { TOUCH_TARGET } from "./metrics.ts";

/** The popup's tallest size, and the gap and margin it keeps from its trigger and the screen's edges. */
export const POPUP_MAX = 320;
const POPUP_GAP = 4;
const POPUP_MARGIN = 8;
/** An option row: Material's menu item. */
export const OPTION_HEIGHT = TOUCH_TARGET;
/** The popup's padding around its rows. */
export const POPUP_PAD = 4;

export type PopupPlacement = { side: "down"; top: number; maxHeight: number } | { side: "up"; bottom: number; maxHeight: number };

/**
 * Under the trigger when the options fit there (or there is more room below than above), else over
 * it, and never taller than the room on its side (the list scrolls inside). `top` is the popup's top
 * edge when it opens down; `bottom` is the distance from the popup's bottom edge to the window's
 * bottom when it opens up.
 */
export function popupPlacement(input: {
  trigger: { y: number; h: number };
  windowHeight: number;
  insetTop: number;
  insetBottom: number;
  options: number;
}): PopupPlacement {
  const t = input.trigger;
  const below = input.windowHeight - input.insetBottom - POPUP_MARGIN - (t.y + t.h + POPUP_GAP);
  const above = t.y - POPUP_GAP - POPUP_MARGIN - input.insetTop;
  const wanted = Math.min(POPUP_MAX, input.options * OPTION_HEIGHT + POPUP_PAD * 2);
  const clamp = (room: number) => Math.max(OPTION_HEIGHT, Math.min(POPUP_MAX, room));
  if (below >= wanted || below >= above) return { side: "down", top: t.y + t.h + POPUP_GAP, maxHeight: clamp(below) };
  return { side: "up", bottom: input.windowHeight - t.y + POPUP_GAP, maxHeight: clamp(above) };
}
