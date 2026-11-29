// The syntax highlighter: highlight.js core with the grammars `syntaxLanguages.ts` lists, read
// back as flat tokens that carry one color role each (`syntaxTokens.ts`). The colors are theme
// tokens, so nothing here knows a color. Components load this module on demand
// (`components/chat/SyntaxHighlight.tsx`), so a page without code never fetches it.
import hljs from "highlight.js/lib/core";
import type { LanguageFn } from "highlight.js";
import bash from "highlight.js/lib/languages/bash";
import c from "highlight.js/lib/languages/c";
import cpp from "highlight.js/lib/languages/cpp";
import csharp from "highlight.js/lib/languages/csharp";
import css from "highlight.js/lib/languages/css";
import diff from "highlight.js/lib/languages/diff";
import dockerfile from "highlight.js/lib/languages/dockerfile";
import dos from "highlight.js/lib/languages/dos";
import go from "highlight.js/lib/languages/go";
import graphql from "highlight.js/lib/languages/graphql";
import groovy from "highlight.js/lib/languages/groovy";
import http from "highlight.js/lib/languages/http";
import ini from "highlight.js/lib/languages/ini";
import java from "highlight.js/lib/languages/java";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import kotlin from "highlight.js/lib/languages/kotlin";
import lua from "highlight.js/lib/languages/lua";
import makefile from "highlight.js/lib/languages/makefile";
import markdown from "highlight.js/lib/languages/markdown";
import nginx from "highlight.js/lib/languages/nginx";
import php from "highlight.js/lib/languages/php";
import powershell from "highlight.js/lib/languages/powershell";
import properties from "highlight.js/lib/languages/properties";
import python from "highlight.js/lib/languages/python";
import ruby from "highlight.js/lib/languages/ruby";
import rust from "highlight.js/lib/languages/rust";
import shell from "highlight.js/lib/languages/shell";
import sql from "highlight.js/lib/languages/sql";
import typescript from "highlight.js/lib/languages/typescript";
import vbscript from "highlight.js/lib/languages/vbscript";
import xml from "highlight.js/lib/languages/xml";
import yaml from "highlight.js/lib/languages/yaml";

import { SYNTAX_LANGUAGES, type SyntaxLanguage } from "./syntaxLanguages.ts";
import { cachedHighlighter, tokensOfResult } from "./syntaxScopes.ts";
import type { SyntaxToken } from "./syntaxTokens.ts";

const GRAMMARS: Readonly<Record<SyntaxLanguage, LanguageFn>> = {
  bash,
  c,
  cpp,
  csharp,
  css,
  diff,
  dockerfile,
  dos,
  go,
  graphql,
  groovy,
  http,
  ini,
  java,
  javascript,
  json,
  kotlin,
  lua,
  makefile,
  markdown,
  nginx,
  php,
  powershell,
  properties,
  python,
  ruby,
  rust,
  shell,
  sql,
  typescript,
  vbscript,
  xml,
  yaml,
};

// Its own instance, so grammars registered elsewhere never change what this one parses.
const highlighter = hljs.newInstance();
for (const name of SYNTAX_LANGUAGES) highlighter.registerLanguage(name, GRAMMARS[name]);

/**
 * The tokens of `code` in `language`, or null when the grammar could not read all of it (the
 * caller then draws the plain text). The tokens' text joins back to exactly `code`.
 */
export function highlightSyntax(code: string, language: SyntaxLanguage): SyntaxToken[] | null {
  return tokensOfResult(highlighter.highlight(code, { language, ignoreIllegals: true }), code);
}

/**
 * `highlightSyntax` through a cache, so virtualized rows that mount again and blocks that render
 * again reuse their tokens (`syntaxScopes.ts` holds the cache).
 */
export const highlightSyntaxCached = cachedHighlighter(highlightSyntax);
