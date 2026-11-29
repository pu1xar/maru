import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { SessionSummary } from "@maru/shared";

import { quietChange, settleSessions, SETTLE_UPDATED_MS } from "./settledSessions.ts";

const base = { key: "claude:a:1", status: "running", title: "t", position: 0, updatedAt: 1_000_000, sizeBytes: 10 } as unknown as SessionSummary;
const at = (s: SessionSummary, fields: Partial<SessionSummary>) => ({ ...s, ...fields }) as SessionSummary;

describe("quietChange", () => {
  test("a transcript write that moves only the time and the size is quiet", () => {
    assert.equal(quietChange(base, at(base, { updatedAt: base.updatedAt + 150, sizeBytes: 99 })), true);
  });
  test("a status or title change is not", () => {
    assert.equal(quietChange(base, at(base, { status: "open-idle" } as Partial<SessionSummary>)), false);
    assert.equal(quietChange(base, at(base, { title: "u" })), false);
  });
  test("the time counts once it moved a clock step", () => {
    assert.equal(quietChange(base, at(base, { updatedAt: base.updatedAt + SETTLE_UPDATED_MS })), false);
  });
  test("a summary ordered by recency (no position) is quiet only when it passes no other", () => {
    const loose = at(base, { position: null });
    const later = at(loose, { updatedAt: loose.updatedAt + 1 });
    assert.equal(quietChange(loose, later, () => false), true);
    assert.equal(quietChange(loose, later, () => true), false);
  });
});

describe("settleSessions", () => {
  test("keeps the map and the objects through quiet changes", () => {
    const prev = new Map([[base.key, base]]);
    const next = new Map([[base.key, at(base, { updatedAt: base.updatedAt + 1, sizeBytes: 11 })]]);
    assert.equal(settleSessions(prev, next), prev);
  });
  test("takes a real change and keeps the others' objects", () => {
    const other = at(base, { key: "claude:a:2" });
    const prev = new Map([[base.key, base], [other.key, other]]);
    const changed = at(base, { title: "new" });
    const out = settleSessions(prev, new Map([[base.key, changed], [other.key, at(other, { sizeBytes: 12 })]]));
    assert.notEqual(out, prev);
    assert.equal(out.get(base.key), changed);
    assert.equal(out.get(other.key), other);
  });
  test("a recency-ordered summary that passes another one is a change", () => {
    const a = at(base, { key: "a", position: null, updatedAt: 100 });
    const b = at(base, { key: "b", position: null, updatedAt: 200 });
    const prev = new Map([[a.key, a], [b.key, b]]);
    assert.equal(settleSessions(prev, new Map([[a.key, a], [b.key, at(b, { updatedAt: 250 })]])), prev);
    // An older one moving but staying older is quiet as well.
    assert.equal(settleSessions(prev, new Map([[a.key, at(a, { updatedAt: 150 })], [b.key, b]])), prev);
    const passed = at(a, { updatedAt: 300 });
    assert.equal(settleSessions(prev, new Map([[a.key, passed], [b.key, b]])).get("a"), passed);
  });
  test("an added or removed session is a change", () => {
    const prev = new Map([[base.key, base]]);
    assert.equal(settleSessions(prev, new Map()).size, 0);
    const added = at(base, { key: "claude:a:3" });
    assert.equal(settleSessions(prev, new Map([[base.key, base], [added.key, added]])).size, 2);
  });
});
