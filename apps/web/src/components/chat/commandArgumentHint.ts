// What a command's argumentHint says while its arguments are typed, with no UI in it so the web and
// the Android app share it. The hint is a free-form string from the CLI (`[interval] [prompt]`,
// `[red|blue|green]`, `[low|high] [--fix] [<pr#>|<path>]`, `What will the next session be used
// for?`). Three steps: parseArgumentHint cuts it into parts, argumentGuide finds the part the caret
// is in (arguments in order, flags by name) and the literal choices that part offers,
// completeOption puts a chosen choice into the message.
import type { SessionCommand } from "@maru/shared";

export interface HintFlag {
  /** `--max-findings` */
  name: string;
  /** The hint shows a `<value>` after the flag, so the next word is its value. */
  takesValue: boolean;
  /** Literal values the hint lists for it (`--max-findings <n>|all` lists `all`). */
  values: string[];
}

export interface HintPart {
  /** As the hint writes it, brackets included: `[interval]`, `<pr#>`, `What will the next session be used for?`. */
  text: string;
  /** Literal choices of a positional part: `[red|blue]` gives red and blue, `[auto|<tokens>]` gives auto. */
  choices: string[];
  /** The flags this part names; a part with flags is not positional (`[--fix]`, `[--max-findings <n>|all]`). */
  flags: HintFlag[];
}

const OPENERS: Record<string, string> = { "[": "]", "<": ">", "(": ")" };

/** The index of the closer matching the opener at `from`, or -1. Only the same kind of bracket nests. */
function matchingCloser(s: string, from: number): number {
  const open = s[from] ?? "";
  const close = OPENERS[open];
  if (!close) return -1;
  let depth = 0;
  for (let i = from; i < s.length; i += 1) {
    if (s[i] === open) depth += 1;
    else if (s[i] === close) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** Splits at `sep` outside any bracket. */
function splitTop(s: string, sep: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i] as string;
    if (OPENERS[ch]) depth += 1;
    else if (ch === "]" || ch === ">" || ch === ")") depth = Math.max(0, depth - 1);
    else if (ch === sep && depth === 0) {
      out.push(s.slice(start, i));
      start = i + 1;
    }
  }
  out.push(s.slice(start));
  return out;
}

/** Whitespace-separated words outside any bracket. */
function topWords(s: string): string[] {
  const words: string[] = [];
  let i = 0;
  while (i < s.length) {
    if (/\s/.test(s[i] as string)) {
      i += 1;
      continue;
    }
    let end = i;
    if (OPENERS[s[i] as string]) {
      const close = matchingCloser(s, i);
      end = close === -1 ? s.length : close + 1;
    } else {
      while (end < s.length && !/\s/.test(s[end] as string)) end += 1;
    }
    words.push(s.slice(i, end));
    i = end;
  }
  return words;
}

const LITERAL = /^([^\s<>()[\]|=…]+)(?:\s+[[(<].*)?$/;

/** A literal choice of an alternative: a bare word, alone or followed by its own bracketed argument. */
function literalOf(alt: string): string | null {
  const m = LITERAL.exec(alt.trim());
  return m && !m[1]?.startsWith("--") ? (m[1] as string) : null;
}

function flagsOf(alternatives: readonly string[]): HintFlag[] {
  const flags: HintFlag[] = [];
  for (const alt of alternatives) {
    const words = topWords(alt);
    if (!words.some((w) => w.startsWith("--"))) {
      // A bare alternative in a flag group is a value of the flag before it (`--max-findings <n>|all`).
      const value = literalOf(alt);
      const last = flags[flags.length - 1];
      if (value !== null && last) last.values.push(value);
      continue;
    }
    words.forEach((w, i) => {
      const m = /^--[\w-]+/.exec(w);
      if (m) flags.push({ name: m[0], takesValue: (words[i + 1] ?? "").startsWith("<"), values: [] });
    });
  }
  return flags;
}

function partOf(text: string): HintPart {
  const open = text[0] ?? "";
  const closed = OPENERS[open] !== undefined && matchingCloser(text, 0) === text.length - 1;
  const inner = closed ? text.slice(1, -1) : text;
  const alternatives = splitTop(inner, "|").map((a) => a.trim());
  if (alternatives.some((a) => topWords(a).some((w) => w.startsWith("--")))) return { text, choices: [], flags: flagsOf(alternatives) };
  const choices = alternatives.map(literalOf).filter((v): v is string => v !== null);
  // `[name]` names a placeholder; one literal counts only when it opens an argument of its own (`[prompt-audit [<path>]]`).
  const single = alternatives.length === 1;
  const nested = single && choices.length === 1 && /\s[[(<]/.test(alternatives[0] as string);
  return { text, choices: single && !nested ? [] : choices, flags: [] };
}

/** The parts of a hint, in the order it writes them. A hint with no brackets and several words is one free-text part. */
export function parseArgumentHint(hint: string): HintPart[] {
  const s = hint.trim();
  if (s === "") return [];
  const words = topWords(s);
  if (!/[[<(]/.test(s) && words.length > 1 && !words.some((w) => w.startsWith("--"))) return [{ text: s, choices: [], flags: [] }];
  return words.filter((w) => w !== "|").map(partOf);
}

export type OptionKind = "value" | "flag";

export interface ArgumentGuide {
  /** The command as typed, sigil included: `/loop`. */
  command: string;
  parts: readonly HintPart[];
  /** Index into parts of the part the caret is in, null when it is in none. */
  active: number | null;
  /** The values or flags the caret's word can be completed to; empty when none. */
  options: readonly string[];
  optionKind: OptionKind;
  /** Where in the message a chosen option goes (the word under the caret). */
  replace: { start: number; end: number };
}

interface Word {
  start: number;
  end: number;
  text: string;
}

/** The words of the arguments, a double-quoted stretch staying inside one word. */
function wordsOf(args: string): Word[] {
  const out: Word[] = [];
  let i = 0;
  while (i < args.length) {
    if (/\s/.test(args[i] as string)) {
      i += 1;
      continue;
    }
    let end = i;
    let quoted = false;
    while (end < args.length && (quoted || !/\s/.test(args[end] as string))) {
      if (args[end] === '"') quoted = !quoted;
      end += 1;
    }
    out.push({ start: i, end, text: args.slice(i, end) });
    i = end;
  }
  return out;
}

const NO_OPTIONS: Pick<ArgumentGuide, "options" | "optionKind"> = { options: [], optionKind: "value" };

function flagNamed(parts: readonly HintPart[], name: string): { flag: HintFlag; part: number } | null {
  for (let part = 0; part < parts.length; part += 1) {
    const flag = parts[part]?.flags.find((f) => f.name === name);
    if (flag) return { flag, part };
  }
  return null;
}

/**
 * The guide for a message that is `/name ` and then arguments, with the caret somewhere in it; null
 * when the message is not that (the name unknown, no argumentHint, no space after the name yet).
 */
export function argumentGuide(commands: readonly SessionCommand[] | null, text: string, caret: number): ArgumentGuide | null {
  const head = /^\/(\S+)\s/.exec(text);
  if (!head || !commands) return null;
  const typed = (head[1] as string).toLowerCase();
  const item = commands.find((c) => c.sigil === "/" && [c.name, ...c.aliases].some((n) => n.toLowerCase() === typed));
  if (!item || item.argumentHint.trim() === "") return null;
  const parts = parseArgumentHint(item.argumentHint);
  if (parts.length === 0) return null;
  const base = { command: `/${head[1]}`, parts };
  const prefix = head[0].length;
  const at = Math.min(text.length, Math.max(0, caret));
  if (at < prefix) return { ...base, active: null, ...NO_OPTIONS, replace: { start: at, end: at } };

  const args = text.slice(prefix);
  const rel = at - prefix;
  const all = wordsOf(args);
  const current = all.find((w) => w.start <= rel && rel <= w.end) ?? null;
  const done = all.filter((w) => w !== current && w.end < rel);
  const used = new Set(all.filter((w) => w !== current).map((w) => w.text.split("=")[0] as string));
  const replace = current ? { start: prefix + current.start, end: prefix + current.end } : { start: at, end: at };
  const typedWord = current ? args.slice(current.start, rel) : "";

  // Completed words: a flag the hint names takes its value from the next one; every other word fills the next positional part.
  let position = 0;
  let awaiting: { flag: HintFlag; part: number } | null = null;
  for (const w of done) {
    if (awaiting) {
      awaiting = null;
    } else if (w.text.startsWith("--")) {
      const hit = flagNamed(parts, w.text.split("=")[0] as string);
      if (hit?.flag.takesValue && !w.text.includes("=")) awaiting = hit;
    } else {
      position += 1;
    }
  }
  const positional = parts.flatMap((p, i) => (p.flags.length === 0 ? [i] : []));
  const overrun = position >= positional.length;
  const positionalActive = positional.length === 0 ? null : (positional[Math.min(position, positional.length - 1)] as number);
  const matching = (values: readonly string[]) => {
    const w = typedWord.toLowerCase();
    const hits = values.filter((v) => v.toLowerCase().startsWith(w));
    // A word already complete needs no menu.
    return hits.length === 1 && hits[0]?.toLowerCase() === w ? [] : hits;
  };

  if (typedWord.startsWith("--")) {
    const names = parts.flatMap((p) => p.flags.map((f) => f.name)).filter((n) => !used.has(n));
    const options = matching(names);
    const first = options[0];
    const active = first !== undefined ? (flagNamed(parts, first)?.part ?? positionalActive) : positionalActive;
    return { ...base, active, options, optionKind: "flag", replace };
  }
  if (awaiting) return { ...base, active: awaiting.part, options: matching(awaiting.flag.values), optionKind: "value", replace };
  const options = overrun || positionalActive === null ? [] : matching(parts[positionalActive]?.choices ?? []);
  return { ...base, active: positionalActive, options, optionKind: "value", replace };
}

/** The message and caret after the option replaces the word under the caret, with a space after it. */
export function completeOption(text: string, replace: { start: number; end: number }, option: string): { text: string; caret: number } {
  const after = text.slice(replace.end);
  const gap = /^\s/.test(after) ? "" : " ";
  return { text: `${text.slice(0, replace.start)}${option}${gap}${after}`, caret: replace.start + option.length + 1 };
}
