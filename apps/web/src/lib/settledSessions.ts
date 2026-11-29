import type { SessionSummary } from "@maru/shared";

/**
 * How far `updatedAt` may move before a summary counts as changed for the sidebar and the open
 * conversation. Their relative times step every 30 s (App's clock), so they show the same text.
 */
export const SETTLE_UPDATED_MS = 30_000;

/**
 * A streaming session's index entry changes on every transcript write, but only in `updatedAt` and
 * `sizeBytes`. Neither the sidebar nor the conversation draws those, so such an upsert is quiet: it
 * keeps the earlier object and nothing re-renders for it. A summary without `position` is ordered
 * by recency (model.ts compareSessionOrder), so its new time is quiet only when it passes no other
 * such summary (`passes`: another one's time lies between the old and the new one).
 */
export function quietChange(
  prev: SessionSummary,
  next: SessionSummary,
  passes: (from: number, to: number) => boolean = () => false,
): boolean {
  if (prev === next) return true;
  if (Math.abs(next.updatedAt - prev.updatedAt) >= SETTLE_UPDATED_MS) return false;
  const a = prev as unknown as Record<string, unknown>;
  const b = next as unknown as Record<string, unknown>;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (k === "updatedAt" || k === "sizeBytes") continue;
    if (!Object.is(a[k], b[k])) return false;
  }
  return next.position != null || prev.updatedAt === next.updatedAt || !passes(prev.updatedAt, next.updatedAt);
}

/**
 * The list with every quiet change dropped: unchanged summaries keep their objects, and the map
 * itself is the earlier one when nothing else moved.
 */
export function settleSessions(
  prev: ReadonlyMap<string, SessionSummary> | null,
  next: ReadonlyMap<string, SessionSummary>,
): ReadonlyMap<string, SessionSummary> {
  if (!prev) return next;
  const out = new Map<string, SessionSummary>();
  let same = prev.size === next.size;
  for (const [key, s] of next) {
    const old = prev.get(key);
    const passes = (from: number, to: number) => {
      const lo = Math.min(from, to);
      const hi = Math.max(from, to);
      for (const [k, o] of next) if (k !== key && o.position == null && o.updatedAt >= lo && o.updatedAt <= hi) return true;
      return false;
    };
    const keep = old !== undefined && quietChange(old, s, passes) ? old : s;
    if (keep !== old) same = false;
    out.set(key, keep);
  }
  return same ? prev : out;
}
