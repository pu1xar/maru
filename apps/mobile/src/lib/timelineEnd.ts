// The end of the conversation list as plain arithmetic. The list runs oldest to newest (not
// inverted: Android draws an inverted list by flipping the scroll view and every cell, which
// puts text selection handles and the copy menu at mirrored places), so "the end" is the
// bottom of the content and has to be followed by hand when rows grow.
//
// Following the end (measured on the emulator, DESIGN.md "끝 따라가기"):
// - only the reader's finger turns following off or on. The list's own scrolls can land short
//   of the end (the native view may not have taken the new height yet), and judging following
//   from where they land turned it off for good
// - the list scrolls to an explicit offset (content less viewport), never with scrollToEnd,
//   which aims at the end the list knew before the new rows were measured
// - it never scrolls up: a target above the current offset is not sent (a shrink needs no
//   scroll, the native view clamps), so the list cannot be pulled up by its own commands

/** Within this many dp of the content's bottom the reader counts as at the end and the list follows new content. */
export const END_SLACK = 48;

/** Size changes smaller than this (dp) are measurement noise: they move nothing. */
export const SIZE_EPSILON = 1;

/** How many frames the list keeps asking for the end after a size change while the native view catches up. */
export const FOLLOW_FRAMES = 12;

/** An animated jump to the end is left alone this long (ms) before the list corrects it. */
export const JUMP_SETTLE_MS = 700;

/** The distance from the visible bottom edge to the content's bottom edge, never negative. */
export function distanceFromEnd(offsetY: number, contentHeight: number, layoutHeight: number): number {
  return Math.max(0, contentHeight - layoutHeight - offsetY);
}

/** Whether the reader sits at the end (follow new content, keep the end when the viewport shrinks). */
export function isAtEnd(offsetY: number, contentHeight: number, layoutHeight: number): boolean {
  return distanceFromEnd(offsetY, contentHeight, layoutHeight) <= END_SLACK;
}

/** Whether a height changed by more than measurement noise. */
export function sizeChanged(previous: number, next: number): boolean {
  return Math.abs(next - previous) >= SIZE_EPSILON;
}

/** The offset that shows the end of the content, never negative. */
export function endOffset(contentHeight: number, layoutHeight: number): number {
  return Math.max(0, contentHeight - layoutHeight);
}

/**
 * The offset to scroll to so the end shows, or null when no scroll is due: the target is not
 * below the current offset by more than noise (a scroll there would move the list up, or not at all).
 */
export function followTarget(offsetY: number, contentHeight: number, layoutHeight: number): number | null {
  const target = endOffset(contentHeight, layoutHeight);
  return target - offsetY >= SIZE_EPSILON ? target : null;
}

/** Within this share of the viewport from the top the list asks for the previous page. */
export const START_REACH = 0.4;

export function nearStart(offsetY: number, layoutHeight: number): boolean {
  return offsetY <= layoutHeight * START_REACH;
}

/** How long the list keeps the reader's place after an older page finished loading, so the page's rows are anchored while they mount. */
export const KEEP_PLACE_LINGER_MS = 400;
