// Live-update cost of one long conversation: the last N lines of a transcript are held back and
// replayed (appended) into a scratch copy while the web page has the session open. Measures the
// page (main thread, long tasks, frames, key latency) and the server (CPU profile over the
// inspector, process CPU, ws traffic) during the replay.
//
//   node scripts/perf/live.mjs --transcript <jsonl copy> --session-dir <dir> [--lines 120] [--every 400]
//        [--out result.json] [--prof server.cpuprofile]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { Cdp, REPO, cleanup, killScratchTmux, httpGetJson, sleep, startChromium, startServer, chromiumProcs, cpuDelta, psAll } from "./lib.mjs";
import { buildFixture } from "./fixture.mjs";

const require = createRequire(path.join(REPO, "apps/server/package.json"));
const WebSocket = require("ws");
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const WEB_PORT = 18800, CDP_PORT = 18802, INSPECT = 18804;
const BIG_ID = opt("session-id", "0561ca94-5113-4961-be22-60f4d2420c53");
const N = Number(opt("lines", "120"));
const EVERY = Number(opt("every", "400"));
const pct = (a, p) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(1); };
const metrics = async (cdp) => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));

const INSTRUMENT = `(() => { const P = (window.__p = { long: [], events: [], frames: [] });
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) P.long.push(Math.round(e.duration)); }).observe({ type: "longtask", buffered: true }); } catch {}
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) P.events.push([e.name, Math.round(e.duration)]); }).observe({ type: "event", durationThreshold: 16, buffered: true }); } catch {}
  window.__fs = () => { P.frames = []; let last = performance.now(); const tick = (t) => { P.frames.push(t - last); last = t; if (P.on) requestAnimationFrame(tick); }; P.on = true; requestAnimationFrame(tick); };
  window.__fe = () => { P.on = false; }; })();`;

const root = fs.mkdtempSync(path.join(os.tmpdir(), "mpl-"));
try {
  const home = path.join(root, "home");
  const fx = buildFixture({ home, sessions: [{ title: "Control", turns: 5 }], pids: [] });
  const cwd = REPO;
  const projDir = path.join(fx.dir, "projects", cwd.replace(/[^A-Za-z0-9]/g, "-"));
  fs.mkdirSync(projDir, { recursive: true });
  // The transcript minus its last N lines; those are replayed later.
  const all = fs.readFileSync(path.resolve(opt("transcript", "")), "utf8").split("\n").filter(Boolean);
  const file = path.join(projDir, `${BIG_ID}.jsonl`);
  fs.writeFileSync(file, all.slice(0, all.length - N).join("\n") + "\n");
  const replay = all.slice(all.length - N);
  const replayBytes = replay.reduce((a, l) => a + l.length, 0);
  if (opt("session-dir", "")) fs.cpSync(opt("session-dir", ""), path.join(projDir, BIG_ID), { recursive: true, mode: fs.constants.COPYFILE_FICLONE });
  const server = await startServer({ root, port: WEB_PORT, claudeDir: fx.dir, nodeArgs: [`--inspect=127.0.0.1:${INSPECT}`] });
  const base = `http://127.0.0.1:${WEB_PORT}`;
  await fetch(`${base}/api/session-chosen`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ provider: "claude", id: BIG_ID, chosen: true }) });
  await sleep(1000);
  // server profiler over the inspector
  const tl = await httpGetJson(`http://127.0.0.1:${INSPECT}/json/list`);
  const sws = new WebSocket(tl[0].webSocketDebuggerUrl, { perMessageDeflate: false });
  await new Promise((r) => sws.on("open", r));
  const scdp = new Cdp(sws);
  await scdp.send("Profiler.enable");
  await scdp.send("Profiler.setSamplingInterval", { interval: 500 });

  // --prepage N: another reader pages N older pages first and stays subscribed, so the server's
  // thread holds the history the way it does after someone scrolled far back.
  const prepage = Number(opt("prepage", "0"));
  let readerWs = null;
  if (prepage) {
    readerWs = new WebSocket(`ws://127.0.0.1:${WEB_PORT}/ws`);
    await new Promise((r) => readerWs.on("open", r));
    let asked = 0;
    readerWs.on("message", (raw) => {
      let j; try { j = JSON.parse(raw.toString()); } catch { return; }
      if ((j.snapshot || (j.older && j.older.requested)) && asked < prepage) { asked++; readerWs.send(JSON.stringify({ type: "thread.loadOlder", threadId: `claude:perf:${BIG_ID}`, rows: 30 })); }
    });
    readerWs.send(JSON.stringify({ type: "thread.subscribe", threadId: `claude:perf:${BIG_ID}`, rows: 30, deltas: true }));
    while (asked < prepage) await sleep(200);
    await sleep(3000);
  }
  const chrome = await startChromium({ root, cdpPort: CDP_PORT });
  const cdp = await Cdp.open(CDP_PORT);
  await cdp.send("Page.enable"); await cdp.send("Performance.enable"); await cdp.send("Runtime.enable"); await cdp.send("Network.enable");
  await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: INSTRUMENT });
  const wsIn = [];
  cdp.on("Network.webSocketFrameReceived", (p) => { const d = p.response.payloadData; let type = "?"; try { type = JSON.parse(d).type; } catch { /* */ } wsIn.push({ type, bytes: d.length }); });
  await cdp.send("Page.navigate", { url: `${base}/?s=${encodeURIComponent(`claude:perf:${BIG_ID}`)}` });
  for (let i = 0; i < 100; i++) { await sleep(100); if (await cdp.eval(`document.querySelectorAll('[data-timeline-row-id]').length`).catch(() => 0)) break; }
  await sleep(3000);
  wsIn.length = 0;
  await cdp.eval(`(() => { document.querySelector('textarea')?.focus(); window.__p.long.length = 0; window.__p.events.length = 0; window.__fs(); })()`);

  const serverPid = server.child.pid;
  const cpuOf = (pid) => psAll().find((r) => r.pid === pid)?.cpu ?? 0;
  const c0 = cpuOf(serverPid), p0 = chromiumProcs(chrome.child.pid), m0 = await metrics(cdp), t0 = Date.now();
  await scdp.send("Profiler.start");
  if (opt("page-prof", "")) { await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 500 }); await cdp.send("Profiler.start"); }
  const typer = (async () => { // type while the replay runs
    for (let i = 0; i < Math.floor((N * EVERY) / 150); i++) { await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", text: "a", key: "a" }); await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "a" }); await sleep(120); }
  })();
  for (const l of replay) { fs.appendFileSync(file, l + "\n"); await sleep(EVERY); }
  await typer;
  await sleep(2500);
  const dt = (Date.now() - t0) / 1000;
  const prof = await scdp.send("Profiler.stop");
  const pageProf = opt("page-prof", "") ? await cdp.send("Profiler.stop") : null;
  const c1 = cpuOf(serverPid), p1 = chromiumProcs(chrome.child.pid), m1 = await metrics(cdp);
  await cdp.eval(`window.__fe()`);
  const pg = await cdp.eval(`JSON.stringify(window.__p)`).then(JSON.parse);
  const cpu = cpuDelta(p0, p1);
  const byType = {};
  for (const f of wsIn) { const b = (byType[f.type] ??= { n: 0, bytes: 0 }); b.n++; b.bytes += f.bytes; }
  const dur = pg.events.map((e) => e[1]);
  const out = {
    replayLines: N, replayBytes, everyMs: EVERY, wallS: +dt.toFixed(1),
    server: { cpuPct: +(((c1 - c0) / dt) * 100).toFixed(1) },
    ws: byType,
    page: {
      taskMs: Math.round((m1.TaskDuration - m0.TaskDuration) * 1000), scriptMs: Math.round((m1.ScriptDuration - m0.ScriptDuration) * 1000),
      layoutMs: Math.round((m1.LayoutDuration - m0.LayoutDuration) * 1000), styleMs: Math.round((m1.RecalcStyleDuration - m0.RecalcStyleDuration) * 1000),
      heapMb: +(m1.JSHeapUsedSize / 1048576).toFixed(1), nodes: m1.Nodes,
      rendererCpuPct: +((cpu.byRole.renderer / dt) * 100).toFixed(1), longTasks: pg.long.length, longTaskMax: Math.max(0, ...pg.long),
      frameP50: pct(pg.frames, 0.5), frameP95: pct(pg.frames, 0.95), frameMax: pct(pg.frames, 1), keyEventP50: pct(dur, 0.5), keyEventMax: pct(dur, 1),
    },
  };
  // Profiles: self time per function.
  const top = (p, n = 18) => {
    const self = new Map();
    const byId = new Map(p.nodes.map((nd) => [nd.id, nd]));
    p.samples.forEach((id, i) => { const nd = byId.get(id); const k = `${nd.callFrame.functionName || "(anon)"} ${nd.callFrame.url.replace(/^.*\/(apps|packages|node_modules|assets)\//, "$1/")}:${nd.callFrame.lineNumber + 1}`; self.set(k, (self.get(k) ?? 0) + (p.timeDeltas[i] ?? 0)); });
    const total = [...self.values()].reduce((a, b) => a + b, 0);
    return { totalMs: Math.round(total / 1000), top: [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${(v / 1000).toFixed(0)}ms ${k}`) };
  };
  const p = prof.profile;
  out.serverProfile = top(p);
  if (pageProf) { out.pageProfile = top(pageProf.profile, 30); if (opt("page-prof", "") !== "1") fs.writeFileSync(opt("page-prof", ""), JSON.stringify(pageProf.profile)); }
  if (opt("prof", "")) fs.writeFileSync(opt("prof", ""), JSON.stringify(p));
  if (opt("out", "")) fs.writeFileSync(opt("out", ""), JSON.stringify(out, null, 1));
  console.log(JSON.stringify(out, null, 1));
  cdp.close(); sws.close();
} finally {
  killScratchTmux(root);
  await cleanup();
  fs.rmSync(root, { recursive: true, force: true });
}
