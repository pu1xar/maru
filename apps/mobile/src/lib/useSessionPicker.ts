// The composer's pickers for /model and its kin (web lib/sessionPicker.ts, DESIGN.md 6m) as one hook
// both composers use: the chat composer (components/ComposerPicker.tsx) and the terminal mode's
// (components/terminal/TerminalSessionPicker.tsx). The rows, effort steps and what a pick sends are
// the web's pure functions (sessionPicker.logic.ts); a phone has no keys, so a tap picks a row,
// a long press highlights it. With `confirm` (the chat composer) the model and /effort pickers only
// stage a tap on a chip, row or slider stop and the check button sends the staged choice as one
// configure (web lib/sessionPicker.stage.ts); the terminal mode's picks at once. Sending is `thread.configure`;
// the server answers with `command.result` (a notice) or `command.error`, which MainScreen shows.
import type { SessionPickerKind, SessionSummary, ThreadProjectionState } from "@maru/shared";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  INITIAL_PICKER_LOAD, currentEffort, effortStart, effortSteps, initialRow, modelChange, pickerDataFor, pickerLoadReducer, pickerNeeds, pickerView,
  type ModelGroups, type PickerChange, type PickerRow, type PickerView,
} from "../../../web/src/lib/sessionPicker.logic.ts";
import {
  NO_STAGE, effectiveRow, stageEffort, stageRowAt, stagedChange, stagedEffortStep, stagesChoice, type PickerStage,
} from "../../../web/src/lib/sessionPicker.stage.ts";
import type { Pairing } from "./api.ts";
import { fetchSessionMcp, fetchSessionModels } from "./composerPickerApi.ts";
import { storeModelOptions } from "./modelOptionsStore.ts";

export interface SessionPicker {
  /** The open picker, or null. */
  kind: SessionPickerKind | null;
  view: PickerView | null;
  /** The list on screen: the picker's rows, or a row's second list (an MCP server's actions). */
  list: { title: string; rows: PickerRow[]; groups?: ModelGroups } | null;
  loading: boolean;
  error: string | null;
  /** The highlighted row. */
  active: number;
  /** The model picker's effort stop shown (effortSteps of the staged model), -1 when it takes none. */
  effortStep: number;
  /** The stop the session's effort sits on for the shown model, to mark it while another is staged; -1 when none. */
  effortCurrent: number;
  /** The model and /effort pickers stage a choice that `apply` sends (the chat composer); false: a pick sends at once. */
  confirm: boolean;
  /** The staged choice (confirm mode). */
  stage: PickerStage;
  /** Whether `apply` has something to send. */
  canApply: boolean;
  /** Sends the staged choice as one configure and closes; nothing when nothing changed. */
  apply(): void;
  open(kind: SessionPickerKind): void;
  close(): void;
  /** Back from a row's second list to the first; closes from the first. */
  back(): void;
  highlight(index: number): void;
  pick(index: number): void;
  stepEffort(delta: 1 | -1): void;
  /** Stages this effort step for the shown model without sending. */
  setEffortStep(step: number): void;
  /** Stages this effort level (a tap on the slider); without `confirm` it applies the highlighted model with it at once. */
  pickEffort(level: string): void;
}

export function useSessionPicker(
  pairing: Pairing,
  session: SessionSummary | null,
  state: ThreadProjectionState | null | undefined,
  hooks: {
    /** Sends `thread.configure`; false when the connection is down. */
    configure: (change: PickerChange) => boolean;
    onError: (message: string) => void;
    /** The model and /effort pickers stage a choice and a check button applies it. */
    confirm?: boolean;
  },
): SessionPicker {
  const key = session?.key ?? "";
  const provider = session?.provider ?? "claude";
  const [kind, setKind] = useState<SessionPickerKind | null>(null);
  const [load, dispatch] = useReducer(pickerLoadReducer, INITIAL_PICKER_LOAD);
  const seq = useRef(0);
  const [active, setActive] = useState(0);
  const [level, setLevel] = useState<{ title: string; rows: PickerRow[]; from: number } | null>(null);
  const [effort, setEffort] = useState<{ row: string | null; step: number; touched: boolean }>({ row: null, step: -1, touched: false });
  const [stage, setStage] = useState<PickerStage>(NO_STAGE);
  const threadState = state ?? null;

  const close = useCallback(() => {
    setKind(null);
    setLevel(null);
    setStage(NO_STAGE);
  }, []);

  // Another session: nothing stays open.
  useEffect(() => close(), [key, close]);

  const open = useCallback(
    (next: SessionPickerKind) => {
      if (!key) return;
      setKind(next);
      setLevel(null);
      setActive(-1);
      setEffort({ row: null, step: -1, touched: false });
      setStage(NO_STAGE);
      const need = pickerNeeds(next);
      const n = ++seq.current;
      dispatch({ type: "open", seq: n, key, need });
      if (!need) return;
      const read = need === "models" ? fetchSessionModels(pairing, key) : fetchSessionMcp(pairing, key);
      read.then(
        (body) => {
          if (need === "models" && provider === "codex") storeModelOptions(pairing, key, (body as Awaited<ReturnType<typeof fetchSessionModels>>).options);
          dispatch({ type: "loaded", seq: n, need, body });
        },
        (err: unknown) => dispatch({ type: "failed", seq: n, need, error: err instanceof Error ? err.message : String(err) }),
      );
    },
    [pairing, key, provider],
  );

  const loading = kind !== null && load.key === key && load.loading;
  const error = kind !== null && load.key === key ? load.error : null;
  const data = pickerDataFor(load, key);
  const view = useMemo(() => (kind && data ? pickerView(kind, provider, threadState, data) : null), [kind, data, provider, threadState]);
  const list: SessionPicker["list"] = level ?? (view ? { title: view.title, rows: view.rows, groups: view.groups } : null);
  const index = list && list.rows.length ? (active < 0 ? initialRow(list.rows) : Math.min(active, list.rows.length - 1)) : 0;
  const row = list?.rows[index];
  const confirm = hooks.confirm === true && stagesChoice(kind) && !level;
  const sessionEffort = currentEffort(threadState);
  // Confirm mode: the slider belongs to the staged model (else the session's); otherwise to the highlighted row.
  const option = kind === "model" && !level ? (confirm ? effectiveRow(list?.rows ?? [], stage)?.option : row?.option) : undefined;
  const effortStep = option
    ? confirm
      ? stagedEffortStep(provider, option, stage, sessionEffort)
      : effort.row === option.value ? effort.step : effortStart(provider, option, sessionEffort)
    : -1;
  const effortCurrent = option && confirm ? effortStart(provider, option, sessionEffort) : -1;
  const staged = confirm && kind ? stagedChange(kind, provider, list?.rows ?? [], stage, sessionEffort) : null;

  const send = useCallback(
    (change: PickerChange) => {
      if (!hooks.configure(change)) hooks.onError("Disconnected from server, could not change");
    },
    [hooks],
  );

  const pick = useCallback(
    (i: number) => {
      const r = list?.rows[i];
      if (!r || r.disabled) return;
      if (r.next) {
        setLevel({ ...r.next, from: i });
        setActive(-1);
        return;
      }
      if (confirm && kind) {
        setStage((st) => stageRowAt(kind, provider, list?.rows ?? [], list?.groups, st, i));
        return;
      }
      if (!r.change) return;
      const change =
        kind === "model" && r.option
          ? modelChange(
              provider,
              r.option,
              effort.row === r.option.value ? effort.step : effortStart(provider, r.option, currentEffort(threadState)),
              effort.row === r.option.value && effort.touched,
            )
          : r.change;
      send(change);
      close();
    },
    [list, kind, confirm, provider, effort, threadState, send, close],
  );

  const stepEffort = useCallback(
    (delta: 1 | -1) => {
      if (!option) return;
      const steps = effortSteps(provider, option);
      if (steps.length === 0) return;
      const from = effortStep < 0 ? 0 : effortStep;
      if (confirm) {
        setStage((st) => stageEffort(provider, list?.rows ?? [], st, steps[(from + delta + steps.length) % steps.length]!));
        return;
      }
      setEffort({ row: option.value, step: (from + delta + steps.length) % steps.length, touched: true });
    },
    [option, provider, effortStep, confirm, list],
  );

  const setEffortStep = useCallback(
    (step: number) => {
      if (!option) return;
      const n = effortSteps(provider, option).length;
      if (n === 0) return;
      const at = Math.max(0, Math.min(n - 1, step));
      if (confirm) setStage((st) => stageEffort(provider, list?.rows ?? [], st, effortSteps(provider, option)[at]!));
      else setEffort({ row: option.value, step: at, touched: true });
    },
    [option, provider, confirm, list],
  );

  const pickEffort = useCallback(
    (levelName: string) => {
      if (!option) return;
      const step = effortSteps(provider, option).indexOf(levelName);
      if (step < 0) return;
      if (confirm) {
        setStage((st) => stageEffort(provider, list?.rows ?? [], st, levelName));
        return;
      }
      send(modelChange(provider, option, step, true));
      close();
    },
    [option, provider, confirm, list, send, close],
  );

  const apply = useCallback(() => {
    if (!staged) return;
    send(staged);
    close();
  }, [staged, send, close]);

  const back = useCallback(() => {
    if (!level) return close();
    setActive(level.from);
    setLevel(null);
  }, [level, close]);

  return { kind, view, list, loading, error, active: index, effortStep, effortCurrent, confirm, stage, canApply: staged !== null, apply, open, close, back, highlight: setActive, pick, stepEffort, setEffortStep, pickEffort };
}
