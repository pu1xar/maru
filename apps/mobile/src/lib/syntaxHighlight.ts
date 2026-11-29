// The app's syntax highlighter: highlight.js core with the web's grammars (the web's
// `syntaxLanguages.ts` names them, 33 of them, each imported on its own so the rest of the library
// stays out of the bundle). The scope-to-role map, the token reading and the cache are the web's
// (`syntaxScopes.ts`); only the grammar imports are repeated here, because Metro resolves
// packages from this app's node_modules. `components/SyntaxText.tsx` loads this module the first
// time some code needs it, so a conversation without code never evaluates it.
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

import { SYNTAX_LANGUAGES, type SyntaxLanguage } from "../../../web/src/lib/syntaxLanguages.ts";
import { cachedHighlighter, tokensOfResult } from "../../../web/src/lib/syntaxScopes.ts";
import type { SyntaxToken } from "../../../web/src/lib/syntaxTokens.ts";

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

/** `highlightSyntax` through the web's cache: rows that mount again reuse their tokens. */
export const highlightSyntaxCached = cachedHighlighter(highlightSyntax);
