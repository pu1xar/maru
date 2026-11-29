// The colors of syntax roles (web index.css --syntax-*: T3's pierre hues, each moved only as far
// as 4.5:1 needs on the lightest dark and the darkest light code surface). One value per scheme;
// the web's `light-dark()` picks by the surface the code sits on, here the caller names the scheme.
// React Native-free, so node tests run it.
import { SYNTAX_ROLES, type SyntaxRole } from "../../../web/src/lib/syntaxTokens.ts";
import { themeColors } from "../../../../packages/shared/src/themeColors.ts";

type RoleColors = Readonly<Record<Exclude<SyntaxRole, "emphasis" | "strong">, string>>;

const LIGHT: RoleColors = {
  comment: "#696969",
  keyword: "#c12659",
  string: "#137931",
  number: "#12718d",
  function: "#693acf",
  type: "#a631be",
  variable: "#9c561a",
  property: "#9c561a",
  attribute: "#11784e",
  tag: "#b34327",
  regexp: "#0f737b",
  meta: "#146aaa",
  heading: "#b34327",
  // --diff-addition-foreground and --diff-deletion-foreground: the theme's success and error text.
  inserted: themeColors.light.successForeground,
  deleted: themeColors.light.errorForeground,
};

const DARK: RoleColors = {
  comment: "#969696",
  keyword: "#ff678d",
  string: "#5ecc71",
  number: "#68cdf2",
  function: "#a87bfb",
  type: "#d568ea",
  variable: "#ffa359",
  property: "#ffa359",
  attribute: "#60d199",
  tag: "#ff855e",
  regexp: "#64d1db",
  meta: "#69b1ff",
  heading: "#ff855e",
  inserted: themeColors.dark.successForeground,
  deleted: themeColors.dark.errorForeground,
};

export interface SyntaxRoleStyle {
  color?: string;
  fontWeight?: "600";
  fontStyle?: "italic";
}

/** The text style of each role in one scheme: a color, or the weight of heading and strong, or italic. */
export function syntaxStyles(light: boolean): Readonly<Record<SyntaxRole, SyntaxRoleStyle>> {
  const colors = light ? LIGHT : DARK;
  const styles = {} as Record<SyntaxRole, SyntaxRoleStyle>;
  for (const role of SYNTAX_ROLES) {
    if (role === "emphasis") styles[role] = { fontStyle: "italic" };
    else if (role === "strong") styles[role] = { fontWeight: "600" };
    else if (role === "heading") styles[role] = { color: colors[role], fontWeight: "600" };
    else styles[role] = { color: colors[role] };
  }
  return styles;
}

const CACHE = { light: syntaxStyles(true), dark: syntaxStyles(false) };

/** `syntaxStyles` held once per scheme, so a render does not rebuild the table. */
export function syntaxStylesFor(light: boolean): Readonly<Record<SyntaxRole, SyntaxRoleStyle>> {
  return light ? CACHE.light : CACHE.dark;
}
