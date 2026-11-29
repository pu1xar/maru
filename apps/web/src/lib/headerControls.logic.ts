// The icons at the right end of a conversation header (the single view, a split pane, a lean window,
// the Android app) share one box, one glyph size and one gap (DESIGN.md 6l). The numbers live here so
// the web classes and the Android styles read the same values. React-free so the Android app reads
// this file by path.

/** The box of every header icon, pressable or not: the state glyph sits in one too (px). */
export const HEADER_CONTROL_PX = 28;
/** The glyph inside the box (px). */
export const HEADER_ICON_PX = 16;
/** Between neighbouring boxes (px). */
export const HEADER_CONTROL_GAP_PX = 4;
/** From the window edge to the outermost box, on both sides (the sidebar toggle at the left is 13 too). */
export const HEADER_EDGE_PX = 13;

/** Tailwind spelling of the three numbers above (4px per step); headerControls.test.ts keeps them equal. */
export const HEADER_BOX_CLASS = "inline-flex size-7 shrink-0 items-center justify-center";
export const HEADER_ICON_CLASS = "size-4";
export const HEADER_GROUP_CLASS = "flex shrink-0 items-center gap-1";
