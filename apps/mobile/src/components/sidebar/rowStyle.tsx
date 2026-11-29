// The look of a chosen sidebar row, as the web draws it. A row of the list (a session, a shell) is
// `bg-sidebar-row-active` with, in the light theme, `ring-1 ring-inset ring-sidebar-border/70`; a menu
// button (Terminal while its screen shows, the filter while one is set) is `bg-sidebar-row-selected`
// alone. The ring is inset, so the
// row always holds a transparent 1px border and its paddings are one less: choosing a row moves nothing.
import type { ViewStyle } from "react-native";
import type { SidebarColors } from "../../lib/sidebarColors.ts";

/** The ring's width (ring-1); a row's paddings give it up so the ring sits inside the row's box. */
export const RING = 1;

/** A list row's surface: chosen or not, the border is always there. */
export function rowSurface(sc: SidebarColors, active: boolean): ViewStyle {
  return {
    borderWidth: RING,
    borderColor: active && sc.rowActiveRing ? sc.rowActiveRing : "transparent",
    ...(active ? { backgroundColor: sc.rowActive } : null),
  };
}

/** A menu button's surface: `fill` is what a press or an open menu shows in the hover's place. */
export function buttonSurface(sc: SidebarColors, active: boolean, fill?: string): ViewStyle {
  return {
    borderWidth: RING,
    borderColor: "transparent",
    overflow: "hidden",
    ...(active ? { backgroundColor: sc.rowSelected } : fill ? { backgroundColor: fill } : null),
  };
}

