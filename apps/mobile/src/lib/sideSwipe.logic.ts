// The rules of the two side panels' swipes (components/Drawer.tsx): the session list slides in from the
// left and the Files panel from the right, both opened by a horizontal swipe anywhere on the
// conversation and closed by a swipe back. One set of rules serves both sides; a side only flips the sign
// of the drag. React Native-free, so node tests run it.

export type Side = "left" | "right";

/** A touch held this long before it moves is a long press (a selection), not a swipe. */
export const LONG_PRESS_MS = 350;
/** The drag that starts an opening swipe, in dp. */
export const OPEN_SLOP = 16;
/** The drag that starts a closing swipe, in dp. */
export const CLOSE_SLOP = 12;
/** A fling at least this fast (dp per ms) opens or closes whatever the distance. */
export const FLING_VELOCITY = 0.5;

/** The width of the panel of a side: the session list's 86% up to 380, the Files panel's 88% up to 24rem (the web's sheet). */
/** The session drawer's share of the screen width (user request 2026-11-24: 86% was too wide, half too narrow). */
export const DRAWER_SHARE = 0.7;

export function panelWidth(side: Side, screen: number): number {
  return side === "left" ? Math.min(screen * DRAWER_SHARE, 380) : Math.min(screen * 0.88, 384);
}

/** Where the panel rests while closed, as a translation: off the screen on its own side. */
export function closedX(side: Side, width: number): number {
  return side === "left" ? -width : width;
}

/**
 * The side an opening swipe belongs to, or null while the touch is not one: horizontal at least
 * twice the vertical, past the slop, started less than a long press ago, toward a side that can open.
 * A swipe to the right opens the left panel, a swipe to the left the right panel.
 */
export function openingSide(g: { dx: number; dy: number }, heldMs: number, enabled: Readonly<Record<Side, boolean>>): Side | null {
  if (heldMs >= LONG_PRESS_MS) return null;
  if (Math.abs(g.dx) <= OPEN_SLOP || Math.abs(g.dx) <= Math.abs(g.dy) * 2) return null;
  const side: Side = g.dx > 0 ? "left" : "right";
  return enabled[side] ? side : null;
}

/** The panel's translation while a swipe of `dx` opens it: it follows the finger and never passes its resting place. */
export function openingX(side: Side, width: number, dx: number): number {
  const toward = side === "left" ? dx : -dx;
  const shown = Math.min(width, Math.max(0, toward));
  return closedX(side, width) + (side === "left" ? shown : -shown);
}

/** Whether releasing an opening swipe opens the panel: a third of its width, or a fling toward it. */
export function opensOnRelease(side: Side, width: number, g: { dx: number; vx: number }): boolean {
  return side === "left" ? g.dx > width / 3 || g.vx > FLING_VELOCITY : -g.dx > width / 3 || -g.vx > FLING_VELOCITY;
}

/** Whether a drag on the open panel is a closing swipe: toward its own edge, horizontal by 1.5 to 1, past the slop. */
export function closingClaim(side: Side, g: { dx: number; dy: number }): boolean {
  const toward = side === "left" ? -g.dx : g.dx;
  return toward > CLOSE_SLOP && Math.abs(g.dx) > Math.abs(g.dy) * 1.5;
}

/** The open panel's translation while a closing swipe of `dx` drags it: toward its own edge only. */
export function closingX(side: Side, dx: number): number {
  return side === "left" ? Math.min(0, dx) : Math.max(0, dx);
}

/** Whether releasing a closing swipe closes the panel: a third of its width, or a fling toward its edge. */
export function closesOnRelease(side: Side, width: number, g: { dx: number; vx: number }): boolean {
  return side === "left" ? g.dx < -width / 3 || g.vx < -FLING_VELOCITY : g.dx > width / 3 || g.vx > FLING_VELOCITY;
}
