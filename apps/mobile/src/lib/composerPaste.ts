// Telling a paste from typing: a paste adds a block of text in one change, which grows the input
// (up to its cap) in one frame and pushes the list above it. The composer eases that one change.

/** A single change that adds at least this many characters is treated as a paste. */
export const PASTE_CHARS = 40;

export function isPasteSized(previous: string, next: string): boolean {
  if (next.length - previous.length >= PASTE_CHARS) return true;
  const lines = (s: string) => s.split("\n").length;
  return lines(next) - lines(previous) >= 2;
}
