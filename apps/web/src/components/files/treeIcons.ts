// The tree's icon sprite in the page (see treeIconKind.ts for the rules of which icon a file name gets).
import { TREE_ICON_SPRITE } from "./treeIconData.ts";

export {
  TREE_MUTED_COLOR,
  resolveFileIcon,
  treeIconColor,
  type TreeIcon,
} from "./treeIconKind.ts";

const SPRITE_ID = "maru-tree-icon-sprite";

/** Puts the sprite in the document once; every row's `<use>` points into it. */
export function ensureTreeIconSprite(): void {
  if (typeof document === "undefined" || !document.body || document.getElementById(SPRITE_ID)) return;
  const container = document.createElement("div");
  container.id = SPRITE_ID;
  container.setAttribute("aria-hidden", "true");
  container.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none";
  container.innerHTML = TREE_ICON_SPRITE;
  document.body.prepend(container);
}
