import { test } from "node:test";
import assert from "node:assert/strict";
import { createMotionStore, type MotionSource } from "./reduceMotion.logic.ts";

function fakeSource(initial: boolean) {
  let push: ((enabled: boolean) => void) | null = null;
  const calls = { watch: 0, stop: 0, read: 0 };
  const source: MotionSource = {
    read: async () => {
      calls.read += 1;
      return initial;
    },
    watch: (onChange) => {
      calls.watch += 1;
      push = onChange;
      return () => {
        calls.stop += 1;
        push = null;
      };
    },
  };
  return { source, calls, emit: (v: boolean) => push?.(v) };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test("the value is off until the phone says otherwise, then follows it", async () => {
  const f = fakeSource(true);
  const store = createMotionStore(f.source);
  let seen = 0;
  const off = store.subscribe(() => seen++);
  assert.equal(store.get(), false);
  await tick();
  assert.equal(store.get(), true);
  f.emit(false);
  assert.equal(store.get(), false);
  assert.equal(seen, 2);
  off();
});

test("any number of listeners share one subscription, which ends with the last", async () => {
  const f = fakeSource(false);
  const store = createMotionStore(f.source);
  const a = store.subscribe(() => undefined);
  const b = store.subscribe(() => undefined);
  assert.equal(f.calls.watch, 1);
  a();
  assert.equal(f.calls.stop, 0);
  b();
  assert.equal(f.calls.stop, 1);
  store.subscribe(() => undefined);
  assert.equal(f.calls.watch, 2);
});

test("a change that arrives before the first read is not overwritten by it", async () => {
  const f = fakeSource(false);
  const store = createMotionStore(f.source);
  store.subscribe(() => undefined);
  f.emit(true);
  await tick();
  assert.equal(store.get(), true);
});

test("a failed read leaves the value as it is", async () => {
  const store = createMotionStore({ read: () => Promise.reject(new Error("no")), watch: () => () => undefined });
  store.subscribe(() => undefined);
  await tick();
  assert.equal(store.get(), false);
});
