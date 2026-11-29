import { test } from "node:test";
import assert from "node:assert/strict";
import type { ModelOption, ThreadProjectionState } from "@maru/shared";
import { withOneMillionRows } from "@maru/shared";
import { pickerView } from "./sessionPicker.logic.ts";
import {
  NO_STAGE, effectiveRow, isCurrentCell, isSelectedCell, stageEffort, stageRowAt, stagedChange, stagedEffortStep, stagesChoice,
} from "./sessionPicker.stage.ts";

const E5 = ["low", "medium", "high", "xhigh", "max"];
const opt = (value: string, label: string, over: Partial<ModelOption> = {}): ModelOption => ({
  value, resolved: value.startsWith("claude-") ? value : null, label, description: "", efforts: E5, defaultEffort: null, isDefault: false, ...over,
});
const LIVE = withOneMillionRows([
  opt("default", "Default", { resolved: "claude-opus-5-5", isDefault: true }),
  opt("opus", "Opus 5.5", { resolved: "claude-opus-5-5" }),
  opt("claude-opus-4-8", "Opus 4.8"),
  opt("claude-opus-4-6", "Opus 4.6", { efforts: ["low", "medium", "high", "max"] }),
  opt("claude-haiku-4-5-20251001", "Haiku 4.5", { efforts: [] }),
]);
const state = (over: Partial<ThreadProjectionState>): ThreadProjectionState => ({
  ownership: "headless", control: "headless", nameSource: "id",
  stats: { linesRead: 0, parseFailures: 0, partialTail: 0, byKey: {}, displayedByKey: {}, hiddenByKey: {}, unknownByKey: {} },
  ...over,
});
const model = (s: ThreadProjectionState) => pickerView("model", "claude", s, { models: { key: "k", options: LIVE, from: "run" } });
const indexOf = (rows: { id: string }[], id: string) => rows.findIndex((r) => r.id === id);

test("nothing staged: nothing to send, the current row is the effective one", () => {
  const v = model(state({ model: "claude-opus-4-8", effort: "high" }));
  assert.equal(stagedChange("model", "claude", v.rows, NO_STAGE, "high"), null);
  assert.equal(effectiveRow(v.rows, NO_STAGE)?.id, "claude-opus-4-8");
  assert.equal(stagesChoice("model") && stagesChoice("effort"), true);
  assert.equal(stagesChoice("permissions"), false);
});

test("staging another chip sends only the model; staging the current one back clears it", () => {
  const v = model(state({ model: "claude-opus-4-8", effort: "high" }));
  const g = v.groups;
  const to = indexOf(v.rows, "opus");
  const staged = stageRowAt("model", "claude", v.rows, g, NO_STAGE, to);
  assert.equal(staged.row, "opus");
  assert.deepEqual(stagedChange("model", "claude", v.rows, staged, "high"), { model: "opus" });
  assert.equal(isSelectedCell(v.rows, g, staged, to), true);
  assert.equal(isSelectedCell(v.rows, g, staged, indexOf(v.rows, "claude-opus-4-8")), false);
  assert.equal(isCurrentCell(v.rows, g, indexOf(v.rows, "claude-opus-4-8")), true, "the session's model keeps its mark");
  const back = stageRowAt("model", "claude", v.rows, g, staged, indexOf(v.rows, "claude-opus-4-8"));
  assert.deepEqual(back, NO_STAGE);
  assert.equal(stagedChange("model", "claude", v.rows, back, "high"), null);
});

test("moving the slider to another stop sends only the effort; back to the session's stop sends nothing", () => {
  const v = model(state({ model: "claude-opus-4-8", effort: "high" }));
  const moved = stageEffort("claude", v.rows, NO_STAGE, "max");
  assert.deepEqual(stagedChange("model", "claude", v.rows, moved, "high"), { effort: "max" });
  assert.equal(stagedEffortStep("claude", effectiveRow(v.rows, moved)?.option, moved, "high"), 5);
  assert.equal(stagedChange("model", "claude", v.rows, stageEffort("claude", v.rows, moved, "high"), "high"), null);
  // auto is null on the wire; a session on auto (no effort) is already there.
  assert.deepEqual(stagedChange("model", "claude", v.rows, stageEffort("claude", v.rows, NO_STAGE, "auto"), "high"), { effort: null });
  assert.equal(stagedChange("model", "claude", v.rows, stageEffort("claude", v.rows, NO_STAGE, "auto"), null), null);
});

test("a model and an effort together are one change with both", () => {
  const v = model(state({ model: "claude-opus-4-8", effort: "high" }));
  let st = stageRowAt("model", "claude", v.rows, v.groups, NO_STAGE, indexOf(v.rows, "opus"));
  st = stageEffort("claude", v.rows, st, "low");
  assert.deepEqual(stagedChange("model", "claude", v.rows, st, "high"), { model: "opus", effort: "low" });
});

test("a staged effort the newly staged model does not take is dropped; one it takes stays", () => {
  const v = model(state({ model: "claude-opus-4-8", effort: "high" }));
  const xhigh = stageEffort("claude", v.rows, NO_STAGE, "xhigh");
  const to46 = stageRowAt("model", "claude", v.rows, v.groups, xhigh, indexOf(v.rows, "claude-opus-4-6[1m]"));
  assert.equal(to46.effort, null, "Opus 4.6 has no xhigh");
  assert.deepEqual(stagedChange("model", "claude", v.rows, to46, "high"), { model: "claude-opus-4-6[1m]" });
  const max = stageEffort("claude", v.rows, NO_STAGE, "max");
  assert.equal(stageRowAt("model", "claude", v.rows, v.groups, max, indexOf(v.rows, "claude-opus-4-6[1m]")).effort, "max");
  // A stop the effective model lacks cannot be staged at all.
  const on46 = stageRowAt("model", "claude", v.rows, v.groups, NO_STAGE, indexOf(v.rows, "claude-opus-4-6[1m]"));
  assert.deepEqual(stageEffort("claude", v.rows, on46, "xhigh"), on46);
});

test("a disabled row cannot be staged", () => {
  const v = model(state({ model: "claude-opus-4-8" }));
  const rows = v.rows.map((r) => (r.id === "opus" ? { ...r, disabled: "not on this plan" } : r));
  assert.deepEqual(stageRowAt("model", "claude", rows, v.groups, NO_STAGE, indexOf(rows, "opus")), NO_STAGE);
});

test("a session on the Default row: no chip is current, the slider is the Default model's, staging a chip is a change", () => {
  const v = model(state({}));
  assert.equal(effectiveRow(v.rows, NO_STAGE)?.id, "default");
  const st = stageRowAt("model", "claude", v.rows, v.groups, NO_STAGE, indexOf(v.rows, "opus"));
  assert.deepEqual(stagedChange("model", "claude", v.rows, st, null), { model: "opus" });
});

test("an alias and its pinned id share a chip: the session on either has it current, so staging it changes nothing", () => {
  const rows = pickerView("model", "claude", state({ model: "claude-opus-5-5" }), { models: { key: "k", options: LIVE, from: "run" } }).rows;
  const g = pickerView("model", "claude", state({ model: "claude-opus-5-5" }), { models: { key: "k", options: LIVE, from: "run" } }).groups;
  const i = indexOf(rows, "opus");
  assert.equal(isCurrentCell(rows, g, i), rows.some((r) => r.current && (r.option?.resolved === "claude-opus-5-5")));
});

test("/effort: a staged level is the change, the current level is none, a disabled one is refused", () => {
  const v = pickerView("effort", "claude", state({ model: "claude-opus-4-8", effort: "high" }), { models: { key: "k", options: LIVE, from: "run" } });
  const high = indexOf(v.rows, "high");
  const max = indexOf(v.rows, "max");
  assert.equal(stagedChange("effort", "claude", v.rows, NO_STAGE, "high"), null);
  assert.deepEqual(stageRowAt("effort", "claude", v.rows, undefined, NO_STAGE, high), NO_STAGE, "the current level");
  const st = stageRowAt("effort", "claude", v.rows, undefined, NO_STAGE, max);
  assert.deepEqual(stagedChange("effort", "claude", v.rows, st, "high"), { effort: "max" });
  const auto = stageRowAt("effort", "claude", v.rows, undefined, NO_STAGE, indexOf(v.rows, "auto"));
  assert.deepEqual(stagedChange("effort", "claude", v.rows, auto, "high"), { effort: null });
  const haiku = pickerView("effort", "claude", state({ model: "claude-haiku-4-5-20251001" }), { models: { key: "k", options: LIVE, from: "run" } });
  assert.deepEqual(stageRowAt("effort", "claude", haiku.rows, undefined, NO_STAGE, indexOf(haiku.rows, "high")), NO_STAGE);
});

test("Codex has no auto: its effort stop compares with the model's default when none is chosen", () => {
  const rows = pickerView("model", "codex", state({ model: "gpt-6" }), {
    models: { key: "k", options: [opt("gpt-6", "GPT-6", { efforts: ["low", "high"], defaultEffort: "low" })], from: "run" },
  }).rows;
  assert.equal(stagedChange("model", "codex", rows, stageEffort("codex", rows, NO_STAGE, "low"), null), null);
  assert.deepEqual(stagedChange("model", "codex", rows, stageEffort("codex", rows, NO_STAGE, "high"), null), { effort: "high" });
});
