// "1 item", "2 items": a count with its noun in the right number. React Native-free.

/** `count` and `noun` (a regular plural: the noun and an s). */
export function counted(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/** The verb form that agrees with `count`: "1 in use is left out", "2 in use are left out". */
export function isAre(count: number): "is" | "are" {
  return count === 1 ? "is" : "are";
}
