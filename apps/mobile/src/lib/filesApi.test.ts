import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { Pairing } from "./api.ts";
import { fetchFileView, treeReader } from "./filesApi.ts";
import { FileFetchError, failureOf } from "../../../web/src/components/files/filePreview.logic.ts";

const pairing = { server: "http://10.0.2.2:8025", token: "maru_tok" } as Pairing;
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function stub(status: number, body: unknown, seen: { url?: string; headers?: Record<string, string>; signal?: unknown } = {}) {
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    seen.url = url;
    seen.headers = init?.headers as Record<string, string>;
    seen.signal = init?.signal;
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  }) as typeof fetch;
  return seen;
}

test("a file view reads GET /api/file with the path, the offset and the device token", async () => {
  const seen = stub(200, { kind: "text", path: "/a/b.md", text: "x", size: 1, offset: 0, nextOffset: null, language: "markdown", mtimeMs: 1 });
  const view = await fetchFileView(pairing, "/a/b c.md", 0);
  assert.equal(view.kind, "text");
  assert.equal(seen.url, "http://10.0.2.2:8025/api/file?path=%2Fa%2Fb+c.md");
  assert.equal(seen.headers?.authorization, "Bearer maru_tok");
  await fetchFileView(pairing, "/a/b.md", 4096, undefined, { lookup: "src/x.ts", root: "/proj" });
  assert.equal(seen.url, "http://10.0.2.2:8025/api/file?path=%2Fa%2Fb.md&offset=4096&lookup=src%2Fx.ts&root=%2Fproj");
});

test("a refused read throws the server's label and detail, and a missing body says the status", async () => {
  stub(404, { error: "File not found", detail: "/a/gone.md" });
  const err = await fetchFileView(pairing, "/a/gone.md", 0).catch((e: unknown) => e);
  assert.ok(err instanceof FileFetchError);
  assert.deepEqual(failureOf(err), { error: "File not found", detail: "/a/gone.md" });
  stub(502, "not json");
  assert.deepEqual(failureOf(await fetchFileView(pairing, "/a/x", 0).catch((e: unknown) => e)), { error: "HTTP 502", detail: null });
  stub(403, { error: "File request from another page" });
  assert.deepEqual(failureOf(await fetchFileView(pairing, "/a/x", 0).catch((e: unknown) => e)), { error: "File request from another page", detail: null });
});

test("a network failure says it failed to load, with the reason", async () => {
  globalThis.fetch = (async () => {
    throw new TypeError("Network request failed");
  }) as typeof fetch;
  const err = await fetchFileView(pairing, "/a/x", 0).catch((e: unknown) => e);
  assert.deepEqual(failureOf(err), { error: "Failed to load", detail: "Network request failed" });
});

test("the tree reader lists one folder under a root with the device token, and words a failure like the web", async () => {
  const listing = { root: "/proj", dir: "src", entries: [{ name: "a.ts", kind: "file" }], ignoreChecked: true };
  const seen = stub(200, listing);
  assert.deepEqual(await treeReader(pairing)("/proj", "src"), listing);
  assert.equal(seen.url, "http://10.0.2.2:8025/api/file/tree?root=%2Fproj&dir=src");
  assert.equal(seen.headers?.authorization, "Bearer maru_tok");
  stub(404, { error: "Folder not found", detail: "ENOENT" });
  await assert.rejects(treeReader(pairing)("/proj", "gone"), /Folder not found: ENOENT/);
  stub(500, "oops");
  await assert.rejects(treeReader(pairing)("/proj", ""), /HTTP 500/);
});
