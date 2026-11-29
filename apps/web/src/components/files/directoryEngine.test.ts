import assert from "node:assert/strict";
import { test } from "node:test";

import type { FileTreeListing } from "@maru/shared";
import { createDirectoryEngine, emptySnapshot, entriesOf, type DirectorySnapshot } from "./directoryEngine.ts";
import type { TreeEntry } from "./fileTree.ts";

type Reads = Array<{ dir: string; resolve: (l: FileTreeListing) => void; reject: (e: Error) => void }>;

/** An engine over reads the test answers by hand and commits it runs by hand. */
function rig(opts: { wanted?: (dir: string) => boolean } = {}) {
  const reads: Reads = [];
  const commits: Array<() => void> = [];
  const heard: Array<[string, string[]]> = [];
  let snapshot: DirectorySnapshot = emptySnapshot();
  let active = true;
  const engine = createDirectoryEngine({
    root: "/proj",
    read: (_root, dir) => new Promise((resolve, reject) => reads.push({ dir, resolve, reject })),
    active: () => active,
    wanted: opts.wanted ?? (() => true),
    onListing: (dir, children: readonly TreeEntry[]) => heard.push([dir, children.map((c) => c.path)]),
    publish: (s) => (snapshot = s),
    schedule: (commit) => {
      commits.push(commit);
      return () => commits.splice(commits.indexOf(commit), 1);
    },
  });
  const flush = async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
    while (commits.length) commits.shift()!();
  };
  const listing = (dir: string, names: string[], dirs: string[] = []): FileTreeListing => ({
    root: "/proj",
    dir,
    entries: [...dirs.map((name) => ({ name, kind: "directory" as const })), ...names.map((name) => ({ name, kind: "file" as const }))],
    ignoreChecked: false,
  });
  return { engine, reads, heard, listing, flush, view: () => entriesOf(snapshot, engine), stop: () => (active = false) };
}

test("the root is read, listed sorted (folders first) and reported once its snapshot is out", async () => {
  const r = rig();
  const done = r.engine.load("");
  assert.equal(r.reads.length, 1);
  r.reads[0]!.resolve(r.listing("", ["b.ts", "a.ts"], ["src"]));
  await done;
  await r.flush();
  const view = r.view();
  assert.equal(view.ready, true);
  assert.deepEqual(view.listings.get("")!.map((e) => e.path), ["src", "a.ts", "b.ts"]);
  assert.deepEqual(r.heard, [["", ["src", "a.ts", "b.ts"]]]);
  assert.equal(view.pending, false);
  assert.equal(view.error, null);
});

test("four reads run at once and the rest wait in order", async () => {
  const r = rig();
  const loads = ["a", "b", "c", "d", "e", "f"].map((d) => r.engine.load(d));
  await r.flush();
  assert.deepEqual(r.reads.map((x) => x.dir), ["a", "b", "c", "d"]);
  r.reads[0]!.resolve(r.listing("a", []));
  await loads[0];
  await r.flush();
  assert.deepEqual(r.reads.map((x) => x.dir), ["a", "b", "c", "d", "e"]);
});

test("a folder read twice at once is one read, and a refresh asked during it runs after it", async () => {
  const r = rig();
  const first = r.engine.load("src");
  const again = r.engine.load("src");
  assert.equal(r.reads.length, 1);
  const refreshed = r.engine.load("src", true);
  r.reads[0]!.resolve(r.listing("src", ["a.ts"]));
  await first;
  await again;
  await r.flush();
  assert.equal(r.reads.length, 2, "the refresh read follows");
  r.reads[1]!.resolve(r.listing("src", ["a.ts", "b.ts"]));
  await refreshed;
  await r.flush();
  assert.deepEqual(r.view().listings.get("src")!.map((e) => e.name), ["a.ts", "b.ts"]);
});

test("a failed read is shown for a folder the root reaches, and a retry clears it", async () => {
  const r = rig();
  const root = r.engine.load("");
  r.reads[0]!.resolve(r.listing("", [], ["src"]));
  await root;
  const src = r.engine.load("src");
  r.reads[1]!.reject(new Error("Permission denied"));
  await src;
  await r.flush();
  let view = r.view();
  assert.equal(view.error, "Permission denied");
  assert.deepEqual([...view.failed], ["src"]);
  view.refresh();
  await r.flush();
  assert.equal(r.reads.length, 4, "refresh re-reads the root and retries the failed folder");
  r.reads[3]!.resolve(r.listing("src", ["ok.ts"]));
  r.reads[2]!.resolve(r.listing("", [], ["src"]));
  await r.flush();
  await r.flush();
  view = r.view();
  assert.equal(view.error, null);
  assert.deepEqual(view.listings.get("src")!.map((e) => e.name), ["ok.ts"]);
});

test("a queued first read whose folder is no longer wanted is skipped", async () => {
  let wanted = true;
  const r = rig({ wanted: () => wanted });
  const loads = ["a", "b", "c", "d", "e"].map((d) => r.engine.load(d));
  await r.flush();
  wanted = false;
  r.reads[0]!.resolve(r.listing("a", []));
  await loads[0];
  await loads[4];
  await r.flush();
  assert.deepEqual(r.reads.map((x) => x.dir), ["a", "b", "c", "d"], "e never reads");
});

test("an answer that lands after the owner left is dropped", async () => {
  const r = rig();
  const root = r.engine.load("");
  r.stop();
  r.reads[0]!.resolve(r.listing("", ["a.ts"]));
  await root;
  await r.flush();
  assert.equal(r.view().ready, false);
  assert.deepEqual(r.heard, []);
});

test("a listing that drops a folder takes the listings below it away", async () => {
  const r = rig();
  const root = r.engine.load("");
  r.reads[0]!.resolve(r.listing("", [], ["src"]));
  await root;
  const src = r.engine.load("src");
  r.reads[1]!.resolve(r.listing("src", ["a.ts"]));
  await src;
  await r.flush();
  assert.ok(r.view().listings.has("src"));
  const again = r.engine.load("", true);
  r.reads[2]!.resolve(r.listing("", ["only.ts"]));
  await again;
  await r.flush();
  assert.equal(r.view().listings.has("src"), false);
});
