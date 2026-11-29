// Subscribe to one thread over /ws of an isolated server and print what comes back and when.
//   node scripts/perf/wsprobe.mjs --transcript <jsonl copy> [--rows 30] [--secs 90]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { buildFixture } from "./fixture.mjs";
import { REPO, cleanup, killScratchTmux, sleep, startServer } from "./lib.mjs";

const require = createRequire(path.join(REPO, "apps/server/package.json"));
const WebSocket = require("ws");
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const ID = opt("session-id", "0561ca94-5113-4961-be22-60f4d2420c53");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "mpw-"));
try {
  const home = path.join(root, "home");
  const fx = buildFixture({ home, sessions: [{ title: "Control", turns: 5 }], pids: [] });
  const cwd = REPO;
  const projDir = path.join(fx.dir, "projects", cwd.replace(/[^A-Za-z0-9]/g, "-"));
  fs.mkdirSync(projDir, { recursive: true });
  fs.copyFileSync(path.resolve(opt("transcript", "")), path.join(projDir, `${ID}.jsonl`));
  if (opt("session-dir", "")) fs.cpSync(opt("session-dir", ""), path.join(projDir, ID), { recursive: true, mode: fs.constants.COPYFILE_FICLONE });
  const server = await startServer({ root, port: 18795, claudeDir: fx.dir });
  const ws = new WebSocket("ws://127.0.0.1:18795/ws");
  const t0 = Date.now();
  await new Promise((r) => ws.on("open", r));
  ws.on("message", (raw) => {
    const s = raw.toString();
    let j; try { j = JSON.parse(s); } catch { return; }
    const rows = (j.snapshot?.visibleTurnItems ?? j.older?.visibleTurnItems ?? []).length;
    console.log(`${((Date.now() - t0) / 1000).toFixed(2)}s ${j.type} ${s.length}B rows=${rows} ${j.error ?? ""}`);
    if (j.snapshot) {
      const f = Object.entries(j.snapshot).map(([k, v]) => [k, JSON.stringify(v ?? null).length]).sort((a, b) => b[1] - a[1]).slice(0, 8);
      console.log("  snapshot fields (bytes):", JSON.stringify(f));
    }
  });
  // --pages N: ask for older rows N times, one at a time, and report the size of the rows received.
  const pages = Number(opt("pages", "0"));
  const rowSizes = [];
  let asked = 0;
  ws.on("message", (raw) => {
    let j; try { j = JSON.parse(raw.toString()); } catch { return; }
    const items = j.snapshot?.visibleTurnItems ?? j.older?.visibleTurnItems;
    if (items) for (const r of items) rowSizes.push([JSON.stringify(r).length, r.item.id, r.item.type ?? r.item.kind]);
    if (j.older && opt("fields", "")) {
      const f = Object.entries(j.older).map(([k, v]) => [k, JSON.stringify(v ?? null).length]).sort((a, b) => b[1] - a[1]).slice(0, 4);
      console.log(`  older #${asked} ${raw.length}B rows=${items.length} requested=${j.older.requested}`, JSON.stringify(f));
    }
    if ((j.snapshot || (j.older && j.older.requested)) && asked < pages) { asked++; ws.send(JSON.stringify({ type: "thread.loadOlder", threadId: `claude:perf:${ID}`, rows: 30 })); }
  });
  ws.send(JSON.stringify({ type: "thread.subscribe", threadId: `claude:perf:${ID}`, rows: Number(opt("rows", "30")), ...(opt("deltas", "") ? { deltas: true } : {}) }));
  await sleep(Number(opt("secs", "90")) * 1000);
  if (pages) {
    rowSizes.sort((a, b) => b[0] - a[0]);
    const sum = rowSizes.reduce((a, r) => a + r[0], 0);
    console.log(`rows received ${rowSizes.length}, total ${sum} B, top rows:`, JSON.stringify(rowSizes.slice(0, 12)));
  }
  const rss = (await import("node:child_process")).execFileSync("ps", ["-o", "rss=", "-p", String(server.child.pid)], { encoding: "utf8" });
  console.log("server rss MB", Math.round(Number(rss) / 1024));
  console.log(server.log().slice(-600));
} finally {
  killScratchTmux(root);
  await cleanup();
  fs.rmSync(root, { recursive: true, force: true });
}
