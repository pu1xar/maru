import { test } from "node:test";
import assert from "node:assert/strict";
import type { ModelOption, ThreadProjectionState } from "@maru/shared";
import { withOneMillionRows } from "@maru/shared";
import {
  effortSlider, gridMove, groupModelRows, hidePlainOfOneMillion, pickerKey, pickerView, sliderFraction, sliderNamesFit, sliderStopAt,
} from "./sessionPicker.logic.ts";

const E5 = ["low", "medium", "high", "xhigh", "max"];
const opt = (value: string, label: string, over: Partial<ModelOption> = {}): ModelOption => ({
  value, resolved: value.startsWith("claude-") ? value : null, label, description: `${label} text`, efforts: E5, defaultEffort: null, isDefault: false, ...over,
});

// The list a Claude account gives (the CLI's order), as maru adds the 1M rows.
const LIVE: ModelOption[] = withOneMillionRows([
  opt("default", "Default (recommended)", { resolved: "claude-opus-5-5", isDefault: true }),
  opt("opus", "Opus 5.5", { resolved: "claude-opus-5-5" }),
  opt("fable", "Fable 5.2", { resolved: "claude-fable-5-2" }),
  opt("sonnet", "Sonnet 5.5", { resolved: "claude-sonnet-5-5" }),
  opt("claude-haiku-5-5", "Haiku 5.5"),
  opt("claude-fable-5-1", "Fable 5.1"),
  opt("claude-haiku-4-5-20251001", "Haiku 4.5", { efforts: [] }),
  opt("claude-sonnet-5", "Sonnet 5"),
  opt("claude-opus-5", "Opus 5"),
  opt("claude-fable-5", "Fable 5"),
  opt("claude-opus-4-8", "Opus 4.8"),
  opt("claude-opus-4-7", "Opus 4.7"),
  opt("claude-opus-4-6", "Opus 4.6", { efforts: ["low", "medium", "high", "max"] }),
  opt("claude-sonnet-4-6", "Sonnet 4.6", { efforts: ["low", "medium", "high", "max"] }),
  opt("claude-mythos-5-2", "Mythos 5.2", { description: "" }),
  opt("claude-mythos-5-1", "Mythos 5.1", { description: "" }),
]);
const state = (over: Partial<ThreadProjectionState>): ThreadProjectionState => ({
  ownership: "headless", control: "headless", nameSource: "id",
  stats: { linesRead: 0, parseFailures: 0, partialTail: 0, byKey: {}, displayedByKey: {}, hiddenByKey: {}, unknownByKey: {} },
  ...over,
});
const view = (s: ThreadProjectionState, options = LIVE, provider: "claude" | "codex" = "claude") =>
  pickerView("model", provider, s, { models: { key: "k", options, from: "run" } });
const chipsOf = (g: ReturnType<typeof groupModelRows>, family: string) => g.families.find((f) => f.family === family)?.chips.map((c) => c.version);

test("the plain row of a model with a 1M row is hidden in the flat rows, the 1M row stays", () => {
  const v = view(state({ model: "claude-opus-5-5" }));
  const ids = v.rows.map((r) => r.id);
  assert.ok(!ids.includes("claude-opus-4-6") && !ids.includes("claude-sonnet-4-6"));
  assert.ok(ids.includes("claude-opus-4-6[1m]") && ids.includes("claude-sonnet-4-6[1m]"));
  assert.ok(ids.includes("default") && ids.includes("opus"), "the Default row and aliases stay");
  // The Default row is never hidden, also when it resolves to a model with a 1M row.
  const odd = withOneMillionRows([opt("default", "Default", { resolved: "claude-opus-4-6", isDefault: true }), opt("claude-opus-4-6", "Opus 4.6")]);
  assert.deepEqual(hidePlainOfOneMillion(odd).visible.map((o) => o.value), ["default", "claude-opus-4-6[1m]"]);
});

test("a session on the plain 200K model has the 1M row checked, and picking it sends the [1m] value", () => {
  for (const s of [state({ model: "claude-opus-4-6" }), state({ model: "claude-opus-4-6", chosen: { model: "claude-opus-4-6" } })]) {
    const v = view(s);
    assert.deepEqual(v.rows.filter((r) => r.current).map((r) => r.id), ["claude-opus-4-6[1m]"]);
    assert.equal(v.current, "Opus 4.6 (1M)");
    const chip = v.groups!.families.find((f) => f.family === "opus")!.chips.find((c) => c.current)!;
    assert.equal(chip.version, "4.6");
    assert.deepEqual(chip.row.change, { model: "claude-opus-4-6[1m]" });
  }
});

test("groupModelRows: families in order, versions newest first, a 1M chip is its version", () => {
  const g = groupModelRows(view(state({ model: "claude-opus-5-5" })).rows);
  assert.equal(g.default?.row.id, "default");
  assert.equal(g.default?.means, "Opus 5.5");
  assert.deepEqual(g.families.map((f) => f.family), ["mythos", "fable", "opus", "sonnet", "haiku"]);
  assert.deepEqual(chipsOf(g, "mythos"), ["5.2", "5.1"]);
  assert.deepEqual(chipsOf(g, "fable"), ["5.2", "5.1", "5"]);
  assert.deepEqual(chipsOf(g, "opus"), ["5.5", "5", "4.8", "4.7", "4.6"]);
  assert.deepEqual(chipsOf(g, "sonnet"), ["5.5", "5", "4.6"]);
  assert.deepEqual(chipsOf(g, "haiku"), ["5.5", "4.5"]);
  assert.deepEqual(g.others, []);
  assert.equal(g.families[0]!.name, "Mythos");
});

test("an alias row is the newest version's chip: one chip with the alias value, either row is current", () => {
  const rows = view(state({ model: "claude-opus-5-5" }), [...LIVE, opt("claude-opus-5-5", "Opus 5.5")]).rows;
  assert.deepEqual(rows.filter((r) => r.current).map((r) => r.id), ["claude-opus-5-5"], "an exact id checks its own row");
  const g = groupModelRows(rows);
  const opus = g.families.find((f) => f.family === "opus")!;
  assert.deepEqual(opus.chips.map((c) => c.version), ["5.5", "5", "4.8", "4.7", "4.6"], "one 5.5 chip");
  const c = opus.chips[0]!;
  assert.equal(c.row.id, "opus", "the alias value is preferred");
  assert.equal(c.indexes.length, 2);
  assert.equal(c.current, true);
  // The session on the pinned id only: the same chip is current.
  const pinned = rows.map((r) => ({ ...r, current: r.id === "claude-opus-5-5" }));
  assert.equal(groupModelRows(pinned).families.find((f) => f.family === "opus")!.chips[0]!.current, true);
  // Fable's alias is 5.2 and the pinned list's 5.1 and 5 stay below it.
  assert.deepEqual(chipsOf(g, "fable"), ["5.2", "5.1", "5"]);
});

test("version sort: 5.1 above 5, and a 1M chip right after its plain base labelled 4.6 1M when both are listed", () => {
  const rows = view(state({}), [opt("claude-opus-5", "Opus 5"), opt("claude-opus-5-1", "Opus 5.1"), opt("claude-opus-4-6", "Opus 4.6"), opt("claude-opus-4-6[1m]", "Opus 4.6 (1M)", { oneMillion: true }), opt("claude-opus-4-7", "Opus 4.7")]).rows;
  // Hidden by the 1M rule in the view; group the raw rows to see both.
  assert.deepEqual(rows.map((r) => r.id), ["claude-opus-5", "claude-opus-5-1", "claude-opus-4-6[1m]", "claude-opus-4-7"]);
  const both = ["claude-opus-5", "claude-opus-4-6", "claude-opus-4-6[1m]", "claude-opus-4-7", "claude-opus-5-1"].map((id) => ({
    id, label: id, description: "", current: false, disabled: null, change: { model: id },
    option: opt(id, id.includes("[1m]") ? "Opus 4.6 (1M)" : id, { oneMillion: id.includes("[1m]") ? (true as const) : undefined }),
  }));
  assert.deepEqual(chipsOf(groupModelRows(both), "opus"), ["5.1", "5", "4.7", "4.6", "4.6 1M"]);
});

test("rows that are not a Claude family come after the families; Codex keeps its flat list", () => {
  const odd = [...LIVE, opt("my-gateway-model", "Gateway"), opt("claude-future-9", "Future")];
  const g = groupModelRows(view(state({}), odd).rows);
  assert.deepEqual(g.others.map((o) => o.row.id), ["my-gateway-model", "claude-future-9"]);
  assert.equal(g.grid[g.grid.length - 1]![0]!.index, g.others[1]!.index);
  assert.equal(view(state({}), [opt("gpt-6-astra", "GPT-6-Astra")], "codex").groups, undefined);
  assert.equal(groupModelRows([]).default, null);
});

test("a disabled chip names its reason as the tooltip; the description is the tooltip otherwise (none for Mythos)", () => {
  const rows = view(state({})).rows.map((r) => (r.id === "claude-opus-4-7" ? { ...r, disabled: "not on this plan" } : r));
  const g = groupModelRows(rows);
  const opus = g.families.find((f) => f.family === "opus")!;
  assert.equal(opus.chips.find((c) => c.version === "4.7")!.tip, "not on this plan");
  assert.equal(opus.chips.find((c) => c.version === "4.7")!.disabled, "not on this plan");
  assert.equal(opus.chips[0]!.tip, "Opus 5.5 text");
  assert.equal(g.families.find((f) => f.family === "mythos")!.chips[0]!.tip, "");
});

test("keys on the grid: up and down between rows, left and right between chips, Shift steps the effort", () => {
  const g = groupModelRows(view(state({ model: "claude-opus-5-5" })).rows);
  const rowsN = view(state({})).rows.length;
  const idx = (family: string, version: string) => g.families.find((f) => f.family === family)!.chips.find((c) => c.version === version)!.index;
  const ctx = (index: number) => ({ rows: rowsN, index, nested: false, effort: true, grid: g.grid });
  assert.deepEqual(pickerKey("ArrowDown", {}, ctx(idx("mythos", "5.2"))), { type: "move", to: idx("fable", "5.2") });
  assert.deepEqual(pickerKey("ArrowDown", {}, ctx(g.default!.index)), { type: "move", to: idx("mythos", "5.2") }, "a session on Default starts at the first chip");
  assert.deepEqual(pickerKey("ArrowDown", {}, ctx(idx("opus", "4.6"))), { type: "move", to: idx("sonnet", "4.6") }, "the column is kept");
  assert.deepEqual(pickerKey("ArrowDown", {}, ctx(idx("sonnet", "5.5"))), { type: "move", to: idx("haiku", "5.5") });
  assert.deepEqual(pickerKey("ArrowDown", {}, ctx(idx("haiku", "4.5"))), { type: "move", to: idx("mythos", "5.1") }, "wraps");
  assert.deepEqual(pickerKey("ArrowDown", {}, ctx(idx("opus", "4.8"))), { type: "move", to: idx("sonnet", "4.6") }, "the column is clamped");
  assert.deepEqual(pickerKey("ArrowUp", {}, ctx(idx("mythos", "5.1"))), { type: "move", to: idx("haiku", "4.5") }, "wraps up");
  assert.deepEqual(pickerKey("ArrowRight", {}, ctx(idx("fable", "5.2"))), { type: "move", to: idx("fable", "5.1") });
  assert.deepEqual(pickerKey("ArrowLeft", {}, ctx(idx("fable", "5.1"))), { type: "move", to: idx("fable", "5.2") });
  assert.deepEqual(pickerKey("ArrowLeft", {}, ctx(idx("fable", "5.2"))), { type: "move", to: idx("fable", "5.2") }, "stops at the end");
  assert.deepEqual(pickerKey("ArrowRight", { shift: true }, ctx(idx("fable", "5.2"))), { type: "effort", delta: 1 });
  assert.deepEqual(pickerKey("Enter", {}, ctx(idx("fable", "5.2"))), { type: "pick", index: idx("fable", "5.2") });
  assert.equal(gridMove(g.grid, 9999, "down"), idx("mythos", "5.2"), "an index off the grid goes to the first chip");
  // The staged picker: Enter applies, Space stages the highlighted chip.
  const confirm = { ...ctx(idx("fable", "5.2")), confirm: true };
  assert.deepEqual(pickerKey("Enter", {}, confirm), { type: "apply" });
  assert.deepEqual(pickerKey(" ", {}, confirm), { type: "stage", index: idx("fable", "5.2") });
  assert.equal(pickerKey(" ", {}, ctx(idx("fable", "5.2"))), null, "Space stays the input's without staging");
  assert.deepEqual(pickerKey("Escape", {}, confirm), { type: "close" });
  // Without a grid (the terminal) the flat keys are unchanged.
  assert.deepEqual(pickerKey("ArrowRight", {}, { rows: rowsN, index: 0, nested: false, effort: true }), { type: "effort", delta: 1 });
});

test("effort slider: stops are auto and the levels, none for a model without effort, Codex has no auto", () => {
  const opus = LIVE[1]!;
  const s = effortSlider("claude", opus, 0);
  assert.deepEqual(s.stops, ["auto", ...E5]);
  assert.equal(s.label, "auto");
  assert.equal(s.disabled, null);
  assert.equal(effortSlider("claude", opus, 3).label, "high");
  assert.equal(effortSlider("claude", opus, 99).index, 5, "clamped");
  const haiku = LIVE.find((o) => o.value === "claude-haiku-4-5-20251001")!;
  const none = effortSlider("claude", haiku, 0);
  assert.deepEqual([none.stops, none.index, none.label, none.disabled], [[], -1, "", "Haiku 4.5 takes no effort"]);
  assert.deepEqual(effortSlider("codex", opt("gpt", "GPT", { efforts: ["low", "high"] }), 0).stops, ["low", "high"]);
});

test("slider math: the nearest stop from x, clamped, and where a stop sits", () => {
  // Six stops on a 250px track: 50px apart.
  assert.equal(sliderStopAt(0, 250, 6), 0);
  assert.equal(sliderStopAt(24, 250, 6), 0);
  assert.equal(sliderStopAt(26, 250, 6), 1);
  assert.equal(sliderStopAt(125, 250, 6), 3, "halfway between 2 and 3 rounds up");
  assert.equal(sliderStopAt(250, 250, 6), 5);
  assert.equal(sliderStopAt(-40, 250, 6), 0, "left of the track");
  assert.equal(sliderStopAt(900, 250, 6), 5, "right of the track");
  assert.equal(sliderStopAt(10, 250, 1), 0);
  assert.equal(sliderStopAt(10, 0, 6), 0);
  assert.equal(sliderFraction(0, 6), 0);
  assert.equal(sliderFraction(5, 6), 1);
  assert.equal(sliderFraction(1, 6), 0.2);
  assert.equal(sliderFraction(0, 1), 0);
  // Each stop's x maps back to itself.
  for (let i = 0; i < 6; i++) assert.equal(sliderStopAt(sliderFraction(i, 6) * 250, 250, 6), i);
});

test("slider names: all of them when each fits beside the next, else only the chosen one is drawn", () => {
  const stops = ["auto", "low", "medium", "high", "xhigh", "max"];
  assert.equal(sliderNamesFit(stops, 300, 6.5), true);
  assert.equal(sliderNamesFit(stops, 150, 6.5), false);
  assert.equal(sliderNamesFit([], 300, 6.5), false);
  assert.equal(sliderNamesFit(["auto"], 300, 6.5), true);
});
