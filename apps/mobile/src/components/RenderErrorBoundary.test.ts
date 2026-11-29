import { test } from "node:test";
import assert from "node:assert/strict";
import { RenderErrorBoundary } from "./RenderErrorBoundary.ts";

type Props = ConstructorParameters<typeof RenderErrorBoundary>[0];
const props = (resetKeys?: ReadonlyArray<unknown>): Props => ({ children: "rows", fallback: "failed", ...(resetKeys ? { resetKeys } : {}) });

test("a render error turns the boundary to its fallback", () => {
  assert.deepEqual(RenderErrorBoundary.getDerivedStateFromError(), { failed: true });
  const boundary = new RenderErrorBoundary(props());
  assert.equal(boundary.render(), "rows");
  boundary.state = { failed: true, resetKeys: undefined };
  assert.equal(boundary.render(), "failed");
});

test("a new thread id or another attempt clears the failure; the same keys keep it", () => {
  const failed = { failed: true, resetKeys: ["t1", 0] as ReadonlyArray<unknown> };
  assert.equal(RenderErrorBoundary.getDerivedStateFromProps(props(["t1", 0]), failed), null);
  assert.deepEqual(RenderErrorBoundary.getDerivedStateFromProps(props(["t2", 0]), failed), { failed: false, resetKeys: ["t2", 0] });
  assert.deepEqual(RenderErrorBoundary.getDerivedStateFromProps(props(["t1", 1]), failed), { failed: false, resetKeys: ["t1", 1] });
});
