// The icon a file row of the Files panel's tree draws. Which kind of file a name is, and the hue of
// that kind, are the web's (treeIcons.ts: the file name and extension rules and Pierre's icon colors);
// the web draws a colored sprite glyph per kind, and the app a lucide glyph per group of kinds in the
// same hue. React Native-free, so a node test reads it.
import { resolveFileIcon, treeIconColor } from "../../../web/src/components/files/treeIconKind.ts";

export type TreeGlyph = "code" | "terminal" | "json" | "config" | "text" | "image" | "archive" | "table" | "database" | "file";

/** The glyph of each of the web's color tokens; a token missing here draws the plain file glyph. */
const GLYPH_OF_TOKEN: Readonly<Record<string, TreeGlyph>> = {
  astro: "code", babel: "code", c: "code", cpp: "code", css: "code", go: "code", graphql: "code", html: "code",
  javascript: "code", python: "code", react: "code", ruby: "code", rust: "code", sass: "code", svelte: "code",
  swift: "code", typescript: "code", vue: "code", zig: "code", wasm: "code", postcss: "code", tailwind: "code",
  bash: "terminal",
  json: "json",
  yml: "config", biome: "config", eslint: "config", prettier: "config", vite: "config", webpack: "config",
  vscode: "config", bootstrap: "config", browserslist: "config", npm: "config", bun: "config", docker: "config",
  terraform: "config", git: "config", claude: "config", mcp: "config", oxc: "config", svgo: "config",
  markdown: "text", text: "text",
  image: "image", svg: "image",
  zip: "archive",
  table: "table",
  database: "database",
};

export interface FileGlyph {
  glyph: TreeGlyph;
  /** The icon's hue for the light or the dark theme. */
  color: string;
}

/** The pair of colors a web value `light-dark(#a, #b)` names, light first; a plain color is both. */
export function lightDark(value: string, light: boolean): string {
  const m = /^light-dark\(\s*([^,]+?)\s*,\s*([^)]+?)\s*\)$/.exec(value);
  return m ? (light ? m[1]! : m[2]!) : value;
}

/** The glyph and the color of the row of the file `name`. */
export function fileGlyph(name: string, light: boolean): FileGlyph {
  const icon = resolveFileIcon(name);
  return { glyph: (icon.token && GLYPH_OF_TOKEN[icon.token]) || "file", color: lightDark(treeIconColor(icon), light) };
}
