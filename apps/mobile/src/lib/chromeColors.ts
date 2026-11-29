// The colors of the app's screen chrome (header, sheets, forms, toasts, settings rows) that the web
// takes from tokens the palette has no role for: --accent, --input, --muted, --popover, the
// -foreground status texts and the surfaces tinted from them. They come from the same source as the
// palette (packages/shared themeColors.ts), by the web token's name, with the web's strengths
// (index.css dialog-glass, dropdown-glass, ui/button, ui/input, settingsLayout). React Native-free,
// by path, so a node test reads it.
import { themeColors, withAlpha, type ThemeColors } from "../../../../packages/shared/src/themeColors.ts";

/** `color` with its opacity multiplied by `k` (a rgba() string or a #rrggbb). */
export function scaleAlpha(color: string, k: number): string {
  const m = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(color);
  if (!m) return withAlpha(color, k);
  const alpha = Math.round(Number(m[4]) * k * 10000) / 10000;
  return `rgba(${m[1]}, ${m[2]}, ${m[3]}, ${alpha})`;
}

// ---- Contrast (Android-only values derived from the shared tokens, so a retuned token keeps passing) ----

type Rgb = [number, number, number];

/** A #rrggbb or rgba() color composited over `over` (an opaque color), as opaque sRGB. */
function opaque(color: string, over: Rgb): Rgb {
  const hex = /^#([0-9a-f]{6})$/i.exec(color);
  if (hex) {
    const n = parseInt(hex[1] as string, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(color);
  if (!m) throw new Error(`Unreadable color: ${color}`);
  const a = m[4] === undefined ? 1 : Number(m[4]);
  return [0, 1, 2].map((i) => Math.round(Number(m[i + 1]) * a + over[i]! * (1 - a))) as Rgb;
}

function luminance([r, g, b]: Rgb): number {
  const lin = (v: number) => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG contrast ratio of two colors; a color with alpha is composited over `over` first. */
export function contrast(a: string, b: string, over = "#000000"): number {
  const under = opaque(over, [0, 0, 0]);
  const la = luminance(opaque(a, under));
  const lb = luminance(opaque(b, under));
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** White or near black, whichever reads better on `fill` (laid over `over` when it has alpha). */
export function readableOn(fill: string, over = "#000000"): string {
  return contrast("#ffffff", fill, over) >= contrast("#18181b", fill, over) ? "#ffffff" : "#18181b";
}

const toHex = (c: Rgb): string => `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;

/** A color with alpha laid over an opaque `over`, as the opaque #rrggbb the eye sees. */
export function flatColor(color: string, over: string): string {
  return toHex(opaque(color, opaque(over, [0, 0, 0])));
}

/** `from` moved toward `to` by `k` (0 to 1), as #rrggbb. */
function mix(from: Rgb, to: Rgb, k: number): Rgb {
  return [0, 1, 2].map((i) => Math.round(from[i]! + (to[i]! - from[i]!) * k)) as Rgb;
}

/**
 * The fill of a destructive button: the error color, darkened only as far as white text needs to
 * reach `min` (4.5:1, WCAG 1.4.3). The dark theme's error fill is a bright red meant for dots and
 * icons (3.5:1 under white), so only the Android button wears the darker one.
 */
export function destructiveFillFor(error: string, min = 4.5): string {
  const base = opaque(error, [0, 0, 0]);
  for (let k = 0; k <= 1; k += 0.01) {
    const c = mix(base, [0, 0, 0], k);
    // White has luminance 1.
    if (1.05 / (luminance(c) + 0.05) >= min) return toHex(c);
  }
  return "#000000";
}

export interface ChromeColors {
  /** Hover, pressed and selected fill under controls (--accent). */
  accent: string;
  /** Control outlines (--input). */
  input: string;
  /** The field's fill: --background in light, --input at 32% in dark. */
  inputFill: string;
  /** An outline button's fill (--popover in light, --input at 32% in dark). */
  outlineFill: string;
  /** Quiet fills (--muted): zinc-50 in light, white at 3% in dark. */
  muted: string;
  /** The segmented ToggleGroup's track (--input at 40%). */
  segmentTrack: string;
  /** The shown item of the segmented ToggleGroup (data-pressed: --control-surface, in dark --input at 72%) and its ring (foreground at 10%). */
  segmentOn: string;
  segmentOnRing: string;
  /** The dialog footer's band (--muted at 72%). */
  footerFill: string;
  /** A sheet's top edge (dialog-glass): the foreground at 10% in light, white at 8% in dark. */
  sheetBorder: string;
  /** A popup's outline (dropdown-glass): the foreground at 10%. */
  popupBorder: string;
  /** The layer behind a sheet (dialog-backdrop): the canvas at 60% in light, 64% in dark. */
  backdrop: string;
  /** Status texts and the fills tinted from their base (error-surface, warning-surface: 8% light, 16% dark). */
  errorForeground: string;
  errorSurface: string;
  warningForeground: string;
  /** A warning notice's fill (bg-warning/10). */
  warningNotice: string;
  successForeground: string;
  /** The green fill (--success): an upload's progress bar. */
  success: string;
  /** Toast icons (--destructive, --success, --info, --warning). */
  toastIcon: { error: string; success: string; info: string; warning: string };
  /** A settings group (settingsLayout): --card at 40%, its outline --border at 60%, its dividers at 50%. */
  groupFill: string;
  groupBorder: string;
  groupDivider: string;
  /** The text on a destructive button. */
  onDestructive: string;
  /** A destructive button's fill: the error color, as dark as white text needs for 4.5:1. */
  destructiveFill: string;
  /** A field, select, checkbox and switch edge, 3:1 on the canvas and on the field fill (WCAG 1.4.11). */
  controlBorder: string;
  /** A found text in the all-session search results (ConversationSearchResults mark). */
  hitMark: { bg: string; fg: string };
}

export function chromeColorsFrom(c: ThemeColors, dark: boolean): ChromeColors {
  const tint = dark ? 0.16 : 0.08;
  const muted = dark ? "rgba(255, 255, 255, 0.03)" : c.sidebar;
  const inputFill = dark ? scaleAlpha(c.input, 0.32) : c.background;
  return {
    accent: c.accent,
    input: c.input,
    inputFill,
    outlineFill: dark ? scaleAlpha(c.input, 0.32) : c.card,
    muted,
    segmentTrack: scaleAlpha(c.input, 0.4),
    segmentOn: dark ? scaleAlpha(c.input, 0.72) : inputFill,
    segmentOnRing: withAlpha(c.foreground, 0.1),
    footerFill: scaleAlpha(muted, 0.72),
    sheetBorder: dark ? "rgba(255, 255, 255, 0.08)" : withAlpha(c.foreground, 0.1),
    popupBorder: withAlpha(c.foreground, 0.1),
    backdrop: withAlpha(c.background, dark ? 0.64 : 0.6),
    errorForeground: c.errorForeground,
    errorSurface: withAlpha(c.error, tint),
    warningForeground: c.warningForeground,
    warningNotice: withAlpha(c.warning, 0.1),
    successForeground: c.successForeground,
    success: c.success,
    toastIcon: { error: c.error, success: c.success, info: c.info, warning: c.warning },
    groupFill: withAlpha(c.card, 0.4),
    groupBorder: scaleAlpha(c.border, 0.6),
    groupDivider: scaleAlpha(c.border, 0.5),
    onDestructive: "#ffffff",
    destructiveFill: destructiveFillFor(c.error),
    // The shared token the web uses for field, select, checkbox and switch edges (3:1).
    controlBorder: c.controlBorder,
    // oklch(0.915 0.11 85) with oklch(0.216 0.028 77), and in dark oklch(0.55 0.1 85) with oklch(0.97 0 0).
    hitMark: dark ? { bg: "#8c6c1f", fg: "#f5f5f5" } : { bg: "#ffde8b", fg: "#21180a" },
  };
}

export const darkChrome: ChromeColors = chromeColorsFrom(themeColors.dark, true);
export const lightChrome: ChromeColors = chromeColorsFrom(themeColors.light, false);
