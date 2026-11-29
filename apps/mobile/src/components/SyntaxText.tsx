// Syntax colors for code in the conversation: markdown code blocks, and the commands, JSON
// arguments and output and diffs an opened tool row shows (web components/chat/SyntaxHighlight.tsx).
// The highlighter (lib/syntaxHighlight.ts, highlight.js with the web's grammars) is loaded the
// first time some code needs it; until then the same text draws plain, so nothing moves when the
// colors arrive. Colors are lib/syntaxColors.ts, the web's --syntax-* tokens.
import { Fragment, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { Text } from "./ui/Text.tsx";
import type { SyntaxLanguage } from "../../../web/src/lib/syntaxLanguages.ts";
import type { SyntaxToken } from "../../../web/src/lib/syntaxTokens.ts";
import { syntaxStylesFor } from "../lib/syntaxColors.ts";
import { isLightPalette } from "../lib/timelineTones.ts";
import { usePalette } from "../theme.ts";

type SyntaxEngine = typeof import("../lib/syntaxHighlight.ts");

/** Code past this many characters stays plain: a phone should not parse a whole log for its colors. */
export const SYNTAX_MAX_CHARS = 60_000;

let engine: SyntaxEngine | null = null;
let loading = false;
const listeners = new Set<() => void>();

function loadSyntaxEngine() {
  if (loading) return;
  loading = true;
  // After the frame that asked, so the first paint of a conversation never waits for the grammars.
  setTimeout(() => {
    try {
      engine = require("../lib/syntaxHighlight.ts") as SyntaxEngine;
    } catch (error) {
      // A grammar that fails to load leaves code plain; the next code block to mount asks again.
      loading = false;
      console.warn("syntax highlighter failed to load", error);
      return;
    }
    for (const listener of listeners) listener();
  }, 0);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const readEngine = () => engine;

/** The highlighter once loaded; `wanted` starts the load. Null before it arrives. */
export function useSyntaxEngine(wanted: boolean): SyntaxEngine | null {
  const loaded = useSyncExternalStore(subscribe, readEngine, readEngine);
  useEffect(() => {
    if (wanted && engine === null) loadSyntaxEngine();
  }, [wanted]);
  return wanted ? loaded : null;
}

/** The tokens of `code`, or null while the highlighter loads, for plain text and for code too long to color. */
export function useSyntaxTokens(code: string, language: SyntaxLanguage | null): ReadonlyArray<SyntaxToken> | null {
  const wanted = language !== null && code.length > 0 && code.length <= SYNTAX_MAX_CHARS;
  const loaded = useSyntaxEngine(wanted);
  return useMemo(() => (loaded === null || language === null ? null : loaded.highlightSyntaxCached(code, language)), [loaded, code, language]);
}

/**
 * Draws tokens as colored runs. Whether the colors are the light or dark scheme's follows the
 * palette unless the caller names the surface (`light`), as a code block on a custom code background does.
 */
export function SyntaxTokens({ tokens, light }: { tokens: ReadonlyArray<SyntaxToken>; light?: boolean }) {
  const p = usePalette();
  const styles = syntaxStylesFor(light ?? isLightPalette(p));
  return (
    <>
      {tokens.map((token, index): ReactNode =>
        token.role === null ? (
          // Positions are stable for one token list.
          <Fragment key={index}>{token.text}</Fragment>
        ) : (
          <Text key={index} style={styles[token.role]}>
            {token.text}
          </Text>
        ),
      )}
    </>
  );
}

/** `code` in `language`, colored once the highlighter is loaded and plain before that. */
export function HighlightedText({ code, language, light }: { code: string; language: SyntaxLanguage | null; light?: boolean }) {
  const tokens = useSyntaxTokens(code, language);
  return tokens === null ? <>{code}</> : <SyntaxTokens tokens={tokens} {...(light === undefined ? {} : { light })} />;
}
