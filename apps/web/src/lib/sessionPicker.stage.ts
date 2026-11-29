// The chat picker's staged choice (DESIGN.md 6m): tapping a chip or moving the slider only stages
// it, the check button sends one `thread.configure` with what changed. Pure functions; the hooks
// are sessionPicker.ts (web) and the app's useSessionPicker.ts. The terminal mode's picker keeps
// the CLI's pick-at-once and does not use this.
import type { ModelOption, ProviderId, SessionPickerKind } from "@maru/shared";
import {
  effortStart, effortSteps, initialRow,
  type GridCell, type ModelGroups, type PickerChange, type PickerRow,
} from "./sessionPicker.logic.ts";

export interface PickerStage {
  /** The staged row's id (a model value, or an /effort level) when it is not the current one; null when none is staged. */
  row: string | null;
  /** The staged effort stop ("auto" or a level) when the slider was moved; null when untouched. */
  effort: string | null;
}

export const NO_STAGE: PickerStage = { row: null, effort: null };

/** The pickers that stage a choice: the model picker and the /effort list. */
export function stagesChoice(kind: SessionPickerKind | null): boolean {
  return kind === "model" || kind === "effort";
}

/** The model row the effort slider belongs to: the staged one, else the session's current one, else the first that can be picked. */
export function effectiveRow(rows: readonly PickerRow[], stage: PickerStage): PickerRow | undefined {
  return (stage.row !== null ? rows.find((r) => r.id === stage.row) : undefined) ?? rows.find((r) => r.current) ?? rows[initialRow(rows)];
}

/** The rows a cell stands for: a chip's alias and pinned id, else the row alone. */
function cellRows(groups: ModelGroups | undefined, index: number): number[] {
  const cells: GridCell[] = groups ? groups.grid.flat() : [];
  return cells.find((c) => c.indexes.includes(index))?.indexes ?? [index];
}

/** Whether the row at `index` is the session's current one, or stands for it (an alias and its pinned id share a chip). */
export function isCurrentCell(rows: readonly PickerRow[], groups: ModelGroups | undefined, index: number): boolean {
  return cellRows(groups, index).some((i) => rows[i]?.current === true);
}

/** Whether the cell holding row `index` is the staged one (before anything is staged, the current one). */
export function isSelectedCell(rows: readonly PickerRow[], groups: ModelGroups | undefined, stage: PickerStage, index: number): boolean {
  if (stage.row === null) return isCurrentCell(rows, groups, index);
  return cellRows(groups, index).some((i) => rows[i]?.id === stage.row);
}

/** The slider stop shown: the staged one when it is a stop of the effective model, else where the session's effort sits for it. */
export function stagedEffortStep(provider: ProviderId, option: ModelOption | null | undefined, stage: PickerStage, effort: string | null): number {
  const steps = effortSteps(provider, option);
  const i = stage.effort === null ? -1 : steps.indexOf(stage.effort);
  return i >= 0 ? i : effortStart(provider, option, effort);
}

/** Stages the row at `index` (a chip tap, Space): the current one clears the model choice. The staged effort stays while the new model has that stop. */
export function stageRowAt(
  kind: SessionPickerKind,
  provider: ProviderId,
  rows: readonly PickerRow[],
  groups: ModelGroups | undefined,
  stage: PickerStage,
  index: number,
): PickerStage {
  const row = rows[index];
  if (!row || row.disabled) return stage;
  if (kind === "effort") return { row: row.current ? null : row.id, effort: null };
  const next: PickerStage = { row: isCurrentCell(rows, groups, index) ? null : row.id, effort: stage.effort };
  const steps = effortSteps(provider, effectiveRow(rows, next)?.option);
  return next.effort !== null && !steps.includes(next.effort) ? { row: next.row, effort: null } : next;
}

/** Stages an effort stop of the effective model (a slider move). */
export function stageEffort(provider: ProviderId, rows: readonly PickerRow[], stage: PickerStage, level: string): PickerStage {
  return effortSteps(provider, effectiveRow(rows, stage)?.option).includes(level) ? { ...stage, effort: level } : stage;
}

/**
 * What the check button sends, only what differs from the session: the model when another one is
 * staged, the effort when the slider sits on a stop other than the session's. null while nothing
 * changed (the button is disabled). `effort` is the session's effort as `currentEffort` reads it.
 */
export function stagedChange(
  kind: SessionPickerKind,
  provider: ProviderId,
  rows: readonly PickerRow[],
  stage: PickerStage,
  effort: string | null,
): PickerChange | null {
  if (kind === "effort") {
    const row = stage.row === null ? undefined : rows.find((r) => r.id === stage.row);
    return row && !row.current && !row.disabled ? row.change : null;
  }
  if (kind !== "model") return null;
  const staged = stage.row === null ? undefined : rows.find((r) => r.id === stage.row);
  const change: PickerChange = {};
  if (staged?.option && !staged.current && !staged.disabled) change.model = staged.option.value;
  const option = effectiveRow(rows, stage)?.option;
  if (stage.effort !== null && option && effortSteps(provider, option).includes(stage.effort)) {
    const now = effort ?? (provider === "claude" ? "auto" : option.defaultEffort ?? null);
    if (stage.effort !== now) change.effort = stage.effort === "auto" ? null : stage.effort;
  }
  return change.model !== undefined || change.effort !== undefined ? change : null;
}
