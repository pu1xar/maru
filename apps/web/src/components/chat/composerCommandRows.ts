// The rows of the composer's `/` menu as plain data, for the web's drawer and the Android menu: a
// command, or a value or flag offered for the argument being typed (commandArgumentHint.ts).
import type { SessionCommand } from "@maru/shared";
import type { OptionKind } from "./commandArgumentHint.ts";

export interface CommandMenuRow {
  key: string;
  /** The name, sigil included for a command. */
  name: string;
  /** The argument hint after the name; "" for none. */
  hint: string;
  description: string;
  /** A Codex `$skill` gets a badge. */
  skill: boolean;
  /** Why maru cannot run it; the row is dimmed and says so while highlighted. */
  unsupported: string | null;
}

export function commandRow(item: SessionCommand): CommandMenuRow {
  return {
    key: `${item.sigil}${item.name}`,
    name: `${item.sigil}${item.name}`,
    hint: item.argumentHint,
    description: item.description,
    skill: item.sigil === "$",
    unsupported: item.handling?.kind === "unsupported" ? item.handling.reason : null,
  };
}

/** A value or flag of `/command`'s argument, as a row. */
export function optionRow(command: string, option: string, kind: OptionKind): CommandMenuRow {
  return {
    key: option,
    name: option,
    hint: "",
    description: kind === "flag" ? `Flag of ${command}` : `Value for ${command}`,
    skill: false,
    unsupported: null,
  };
}
