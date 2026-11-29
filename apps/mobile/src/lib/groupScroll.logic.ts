// The expanded tool group's own scroll box (web TimelineWorkGroupRows ExpandedWorkGroupEntries): at
// most min(18rem, half the screen) tall plus the room the opened rows take, fades at the edge that
// has more, the place the reader left remembered per group. The rules, React Native-free so node
// tests run them; components/timeline/GroupScrollBox.tsx draws the box.

/** 18rem, the box's cap before opened rows add their room (web `min(18rem, 50dvh)`). */
export const GROUP_BOX_MAX = 288;
/** A closed nested row's height (web compactWorkEntryHeight): what an opened row's height is measured against. */
export const COMPACT_ENTRY_HEIGHT = 24;
/** The edge fades' size (web --fade-size 1.5rem). */
export const GROUP_FADE_SIZE = 24;

/** The box's tallest height: the cap (or half the window when that is less) and the extra height of opened rows. */
export function groupBoxMaxHeight(windowHeight: number, openedExtra: number): number {
  return Math.min(GROUP_BOX_MAX, Math.floor(windowHeight / 2)) + openedExtra;
}

/** What opened rows add: each row's measured height beyond a closed row's (web updateExpandedContentHeight). */
export function openedExtraHeight(heights: Iterable<number>): number {
  let extra = 0;
  for (const height of heights) extra += Math.max(0, Math.round(height) - COMPACT_ENTRY_HEIGHT);
  return extra;
}

export interface GroupFades {
  top: boolean;
  bottom: boolean;
}

/** Which edges have more to scroll to (web updateScrollFades: more than 1 away). */
export function groupFades(offset: number, content: number, viewport: number): GroupFades {
  return { top: offset > 1, bottom: content - viewport - offset > 1 };
}

/** Whether the content is taller than the box, so the box scrolls (a box that fits leaves vertical drags to the page). */
export function groupOverflows(content: number, viewport: number): boolean {
  return content - viewport > 1;
}

const REMEMBERED_MAX = 200;
const remembered = new Map<string, number>();

/** Keeps where the reader scrolled a group's box to, by group (the newest 200 are kept). */
export function rememberGroupScroll(key: string, offset: number): void {
  remembered.delete(key);
  if (offset > 1) remembered.set(key, Math.round(offset));
  if (remembered.size > REMEMBERED_MAX) {
    const oldest = remembered.keys().next().value;
    if (oldest !== undefined) remembered.delete(oldest);
  }
}

/** Where the reader left a group's box (0 when they never scrolled it). */
export function recalledGroupScroll(key: string): number {
  return remembered.get(key) ?? 0;
}

/** Clears the memory (tests). */
export function forgetGroupScrolls(): void {
  remembered.clear();
}
