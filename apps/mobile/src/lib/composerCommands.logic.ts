// What the `/` menu does on the phone (web ThreadComposer `pick`, ComposerCommandMenu.tsx). A tap is the
// web's click: a command maru handles (a picker, or one it does not support) goes through the same
// intercept as a typed `/name`, any other command puts `/name ` in the input so an argument can
// follow, and a Codex `$skill` puts `$name `. Pure; the menu's search and ranking are the web's
// (components/chat/composerSlashCommandSearch.ts).
import type { SessionCommand } from "@maru/shared";
import { pickCommand, searchSlashCommands, slashQuery } from "../../../web/src/components/chat/composerSlashCommandSearch.ts";

// A command's argument hint while its arguments are typed: the usage line, and the values or flags
// the caret's part lists (components/chat/commandArgumentHint.ts); the menu's rows as plain data.
export { argumentGuide, completeOption, type ArgumentGuide } from "../../../web/src/components/chat/commandArgumentHint.ts";
export { commandRow, optionRow, type CommandMenuRow } from "../../../web/src/components/chat/composerCommandRows.ts";
export { searchSlashCommands, slashQuery };

export type CommandTap =
  /** Run the text through the composer's intercept (maru's picker, or the "not supported" notice). */
  | { kind: "intercept"; text: string }
  /** Put the text in the input. */
  | { kind: "text"; text: string };

export function commandTap(item: SessionCommand): CommandTap {
  if (item.sigil === "/" && item.handling) return { kind: "intercept", text: `/${item.name}` };
  return { kind: "text", text: pickCommand(item, "click").text };
}

/** A command maru does not support stays in the list, dimmed, with its reason; null for any other row. */
export function unsupportedReason(item: SessionCommand): string | null {
  return item.handling?.kind === "unsupported" ? item.handling.reason : null;
}

/** The menu's one status line while it has no rows, as the web words it. */
export function commandMenuStatus(loading: boolean, error: string | null): string {
  return loading ? "Loading commands" : error ? `Could not load commands: ${error}` : "No matching commands";
}

/** Whether the menu has been asked for yet: the list is neither read nor failed, so "Loading commands" is the honest line. */
export function menuIsLoading(list: { commands: readonly SessionCommand[] | null; loading: boolean; error: string | null }): boolean {
  return list.loading || (list.commands === null && list.error === null);
}

/** How many leading characters of a command's name the query matches, for the terminal menu's bold prefix (0 when it is not a prefix). */
export function nameMatchLength(name: string, query: string): number {
  const q = query.toLowerCase();
  return q && name.toLowerCase().startsWith(q) ? q.length : 0;
}

/** A description on one line, as the terminal menu draws it. */
export function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}
