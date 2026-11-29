// Open-session cost of the maru web page for ONE long conversation vs a short control, measured in
// headless Chromium over CDP against an isolated server (scratch HOME/state). The long transcript
// is read from `--transcript <file>` (a COPY; copied into a scratch account).
//
//   node scripts/perf/session.mjs --transcript /path/copy.jsonl [--session-dir dir] [--out result.json]
//
// Numbers: websocket frames (count, bytes, rows), time to first row, main-thread long tasks, script /
// layout / style time, JS heap, DOM nodes and images, frame times while scrolling up through older
// pages, key-to-paint latency in the composer (Event Timing), and idle main-thread cost.
// Env: PERF_CHROMIUM, PERF_WEB_PORT (default 18790), PERF_CDP_PORT (default 18792).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildFixture } from "./fixture.mjs";
import { Cdp, REPO, chromiumProcs, cleanup, killScratchTmux, sleep, startChromium, startServer } from "./lib.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const WEB_PORT = Number(process.env.PERF_WEB_PORT || 18790);
const CDP_PORT = Number(process.env.PERF_CDP_PORT || 18792);
const transcript = opt("transcript", "");
const sessionDir = opt("session-dir", ""); // the <session id>/ folder next to the transcript (subagents, tool-results)
const BIG_ID = opt("session-id", "0561ca94-5113-4961-be22-60f4d2420c53");

const INSTRUMENT = `(() => {
  const P = (window.__p = { long: [], loaf: [], events: [], frames: [] });
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) P.long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: "longtask", buffered: true }); } catch {}
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) P.loaf.push([Math.round(e.startTime), Math.round(e.duration), Math.round(e.blockingDuration || 0)]); }).observe({ type: "long-animation-frame", buffered: true }); } catch {}
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) P.events.push([e.name, Math.round(e.processingStart - e.startTime), Math.round(e.duration)]); }).observe({ type: "event", durationThreshold: 16, buffered: true }); } catch {}
  window.__frameStart = () => { P.frames = []; let last = performance.now(); const tick = (t) => { P.frames.push(t - last); last = t; if (P.on) requestAnimationFrame(tick); }; P.on = true; requestAnimationFrame(tick); };
  window.__frameStop = () => { P.on = false; };
})();`;

async function rssByRole(pid) {
  const r = {};
  for (const p of chromiumProcs(pid)) r[p.role] = (r[p.role] ?? 0) + Math.round(p.rssKb / 1024);
  return r;
}
const pct = (a, p) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(1); };

async function metrics(cdp) {
  const r = await cdp.send("Performance.getMetrics");
  return Object.fromEntries(r.metrics.map((m) => [m.name, m.value]));
}

async function measureSession(cdp, base, key, label, chromePid) {
  const out = { label };
  await cdp.send("Page.navigate", { url: "about:blank" });
  await sleep(500);
  const frames = [];
  const wsOpen = new Map();
  cdp.on("Network.webSocketFrameReceived", (p) => {
    const d = p.response.payloadData;
    let type = "?", rows = 0, ev = 0;
    try { const j = JSON.parse(d); type = j.type ?? "?"; rows = (j.snapshot?.visibleTurnItems ?? j.older?.visibleTurnItems ?? j.resumed?.rows ?? []).length; ev = (j.events ?? []).length; } catch { /* binary */ }
    frames.push({ t: Date.now(), bytes: d.length, type, rows, ev });
  });
  const reqs = [];
  cdp.on("Network.responseReceived", (p) => reqs.push({ id: p.requestId, url: p.response.url.slice(0, 140), type: p.type, len: 0 }));
  cdp.on("Network.loadingFinished", (p) => { const r = reqs.find((x) => x.id === p.requestId); if (r) r.len = p.encodedDataLength; });
  const inj = await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: INSTRUMENT });
  const m0 = await metrics(cdp);
  const t0 = Date.now();
  await cdp.send("Page.navigate", { url: `${base}/?s=${encodeURIComponent(key)}` });
  // first row on screen
  let firstRow = null;
  for (let i = 0; i < 300 && firstRow === null; i++) {
    await sleep(100);
    const n = await cdp.eval(`document.querySelectorAll('[data-timeline-row-id]').length`).catch(() => 0);
    if (n > 0) firstRow = Date.now() - t0;
  }
  out.firstRowMs = firstRow;
  if (firstRow === null) {
    out.bodyText = (await cdp.eval(`document.body.innerText`)).slice(0, 600);
    out.url = await cdp.eval(`location.href`);
    const shot = await cdp.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(opt("shots", os.tmpdir()), `${label.split(" ")[0]}-norow.png`), Buffer.from(shot.data, "base64"));
  }
  await sleep(4000);
  const m1 = await metrics(cdp);
  const dt = (Date.now() - t0) / 1000;
  out.load = {
    wallS: +dt.toFixed(1),
    taskMs: Math.round((m1.TaskDuration - m0.TaskDuration) * 1000),
    scriptMs: Math.round((m1.ScriptDuration - m0.ScriptDuration) * 1000),
    layoutMs: Math.round((m1.LayoutDuration - m0.LayoutDuration) * 1000),
    styleMs: Math.round((m1.RecalcStyleDuration - m0.RecalcStyleDuration) * 1000),
    heapMb: +(m1.JSHeapUsedSize / 1048576).toFixed(1),
    nodes: m1.Nodes, docs: m1.Documents, listeners: m1.JSEventListeners,
  };
  const wsFrames = frames.filter((f) => f.bytes > 0);
  out.ws = { frames: wsFrames.length, bytes: wsFrames.reduce((a, f) => a + f.bytes, 0), snapshots: wsFrames.filter((f) => f.type === "thread.snapshot" || f.type === "thread.resumed").map((f) => ({ type: f.type, bytes: f.bytes, rows: f.rows })), biggest: wsFrames.sort((a, b) => b.bytes - a.bytes).slice(0, 3).map((f) => ({ type: f.type, bytes: f.bytes, rows: f.rows, ev: f.ev })) };
  out.dom = await cdp.eval(`({ nodes: document.getElementsByTagName('*').length, rows: document.querySelectorAll('[data-timeline-row-id]').length, imgs: document.images.length, imgBytes: [...document.images].reduce((a, i) => a + (i.currentSrc || '').length, 0), dataUriImgs: [...document.images].filter((i) => (i.currentSrc || '').startsWith('data:')).length })`);
  const imgReqs = reqs.filter((r) => r.type === "Image");
  out.imageRequests = { count: imgReqs.length, encodedBytes: imgReqs.reduce((a, r) => a + r.len, 0), sample: imgReqs.slice(0, 3) };
  out.images = await cdp.eval(`JSON.stringify([...document.images].map((i) => [i.naturalWidth, i.naturalHeight, Math.round(i.getBoundingClientRect().width), Math.round(i.getBoundingClientRect().height), (i.currentSrc || '').slice(0, 90)]))`).then(JSON.parse);
  out.decodedImageMb = +(out.images.reduce((a, i) => a + i[0] * i[1] * 4, 0) / 1048576).toFixed(1);
  out.rssMb = await rssByRole(chromePid);
  out.longTasksLoad = await cdp.eval(`JSON.stringify({ long: window.__p.long, loaf: window.__p.loaf })`).then(JSON.parse);
  // scroll up through older pages with the wheel
  const scrollInfo = await cdp.eval(`(() => { const r = document.querySelector('[data-timeline-row-id]'); let e = r; while (e && !(e.scrollHeight > e.clientHeight + 50 && /(auto|scroll)/.test(getComputedStyle(e).overflowY))) e = e.parentElement; if (!e) return null; e.setAttribute('data-perf-scroller', '1'); const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, sh: e.scrollHeight, ch: e.clientHeight, st: e.scrollTop }; })()`);
  out.scroller = scrollInfo;
  if (scrollInfo) {
    await cdp.eval(`window.__frameStart()`);
    const f0 = (await metrics(cdp));
    const ts = Date.now();
    for (let i = 0; i < 80; i++) {
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: scrollInfo.x, y: scrollInfo.y, deltaX: 0, deltaY: -600 });
      await sleep(40);
    }
    await sleep(1500);
    await cdp.eval(`window.__frameStop()`);
    const f1 = await metrics(cdp);
    const fr = await cdp.eval(`JSON.stringify(window.__p.frames)`).then(JSON.parse);
    out.scroll = {
      wallMs: Date.now() - ts, frames: fr.length, p50: pct(fr, 0.5), p95: pct(fr, 0.95), max: pct(fr, 1), over50: fr.filter((x) => x > 50).length, over100: fr.filter((x) => x > 100).length,
      taskMs: Math.round((f1.TaskDuration - f0.TaskDuration) * 1000), scriptMs: Math.round((f1.ScriptDuration - f0.ScriptDuration) * 1000),
      layoutMs: Math.round((f1.LayoutDuration - f0.LayoutDuration) * 1000), styleMs: Math.round((f1.RecalcStyleDuration - f0.RecalcStyleDuration) * 1000),
      heapMb: +(f1.JSHeapUsedSize / 1048576).toFixed(1), nodes: f1.Nodes,
    };
    out.scroll.after = await cdp.eval(`({ st: document.querySelector('[data-perf-scroller]').scrollTop, sh: document.querySelector('[data-perf-scroller]').scrollHeight, rows: document.querySelectorAll('[data-timeline-row-id]').length, imgs: document.images.length })`);
    out.scroll.olderFrames = frames.filter((f) => f.type === "thread.older").length;
  }
  // deep scroll: keep going to the top of the history for `--deep` rounds, the way a reader scrolling far back would
  const DEEP = Number(opt("deep", "0"));
  if (DEEP && scrollInfo) {
    const w0 = frames.length;
    const g0 = await metrics(cdp);
    await cdp.eval(`window.__p.long.length = 0; window.__p.loaf.length = 0; window.__frameStart()`);
    const prof = opt("page-prof", "") === "1";
    if (prof) { await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 1000 }); await cdp.send("Profiler.start"); }
    const ts = Date.now();
    for (let r = 0; r < DEEP; r++) {
      for (let i = 0; i < 8; i++) { await cdp.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: scrollInfo.x, y: scrollInfo.y, deltaX: 0, deltaY: -3000 }); await sleep(30); }
      await sleep(250);
    }
    await sleep(2500);
    await cdp.eval(`window.__frameStop()`);
    const g1 = await metrics(cdp);
    let profTop = null;
    if (prof) {
      const p = (await cdp.send("Profiler.stop")).profile;
      const self = new Map();
      const byId = new Map(p.nodes.map((nd) => [nd.id, nd]));
      p.samples.forEach((id, i) => { const nd = byId.get(id); const k = `${nd.callFrame.functionName || "(anon)"} ${nd.callFrame.url.replace(/^.*\/assets\//, "")}:${nd.callFrame.lineNumber + 1}`; self.set(k, (self.get(k) ?? 0) + (p.timeDeltas[i] ?? 0)); });
      profTop = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => `${(v / 1000).toFixed(0)}ms ${k}`);
    }
    const pg = await cdp.eval(`JSON.stringify({ long: window.__p.long, loaf: window.__p.loaf, frames: window.__p.frames })`).then(JSON.parse);
    const fl = frames.slice(w0).filter((f) => f.bytes > 0);
    const olderF = fl.filter((f) => f.type === "thread.older" || f.type === "thread.snapshot");
    out.deep = {
      rounds: DEEP, wallS: +((Date.now() - ts) / 1000).toFixed(1),
      wsBytes: olderF.reduce((a, f) => a + f.bytes, 0), wsMessages: olderF.length, wsMaxBytes: Math.max(0, ...olderF.map((f) => f.bytes)), fullSnapshots: olderF.filter((f) => f.type === "thread.snapshot").map((f) => f.bytes),
      taskMs: Math.round((g1.TaskDuration - g0.TaskDuration) * 1000), scriptMs: Math.round((g1.ScriptDuration - g0.ScriptDuration) * 1000),
      layoutMs: Math.round((g1.LayoutDuration - g0.LayoutDuration) * 1000), styleMs: Math.round((g1.RecalcStyleDuration - g0.RecalcStyleDuration) * 1000),
      longTasks: pg.long.length, longTaskSumMs: pg.long.reduce((a, l) => a + l[1], 0), longTaskMaxMs: Math.max(0, ...pg.long.map((l) => l[1])), longTasksOver200: pg.long.filter((l) => l[1] > 200).length,
      frameP50: pct(pg.frames, 0.5), frameP95: pct(pg.frames, 0.95), frameMax: pct(pg.frames, 1),
      heapMb: +(g1.JSHeapUsedSize / 1048576).toFixed(1), nodes: g1.Nodes,
    };
    if (profTop) out.deep.profileTop = profTop;
    out.deep.after = await cdp.eval(`({ st: document.querySelector('[data-perf-scroller]').scrollTop, sh: document.querySelector('[data-perf-scroller]').scrollHeight, rows: document.querySelectorAll('[data-timeline-row-id]').length })`);
    out.rssMbDeep = await rssByRole(chromePid);
  }
  // typing latency
  const hasTa = await cdp.eval(`!!document.querySelector('textarea')`);
  if (hasTa) {
    await cdp.eval(`(() => { const t = document.querySelector('textarea'); t.focus(); window.__p.events.length = 0; })()`);
    await sleep(500);
    const lat = [];
    for (const ch of "performance check typing latency in composer") {
      const a = Date.now();
      await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", text: ch, key: ch, unmodifiedText: ch });
      await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: ch });
      lat.push(Date.now() - a);
      await sleep(60);
    }
    await sleep(500);
    const ev = await cdp.eval(`JSON.stringify(window.__p.events)`).then(JSON.parse);
    const dur = ev.filter((e) => e[0] === "keydown" || e[0] === "input" || e[0] === "keypress").map((e) => e[2]);
    out.typing = { cdpRoundTripP50: pct(lat, 0.5), cdpRoundTripP95: pct(lat, 0.95), slowEvents: ev.length, eventDurP50: pct(dur, 0.5), eventDurMax: pct(dur, 1), events: ev.slice(0, 12) };
    await cdp.eval(`(() => { const t = document.querySelector('textarea'); const s = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; s.call(t, ''); t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  }
  // idle
  const i0 = await metrics(cdp);
  await sleep(5000);
  const i1 = await metrics(cdp);
  out.rssMbEnd = await rssByRole(chromePid);
  out.idle = { taskMsPerS: +(((i1.TaskDuration - i0.TaskDuration) * 1000) / 5).toFixed(1), scriptMsPerS: +(((i1.ScriptDuration - i0.ScriptDuration) * 1000) / 5).toFixed(1) };
  await cdp.send("Page.removeScriptToEvaluateOnNewDocument", { identifier: inj.identifier });
  cdp.off("Network.webSocketFrameReceived"); cdp.off("Network.responseReceived"); cdp.off("Network.loadingFinished");
  return out;
}

async function main() {
  if (!transcript) throw new Error("--transcript required");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mps-"));
  try {
    const home = path.join(root, "home");
    const fx = buildFixture({ home, sessions: [{ title: "Control", turns: 40 }], pids: [] });
    const cwd = REPO;
    const projDir = path.join(fx.dir, "projects", cwd.replace(/[^A-Za-z0-9]/g, "-"));
    fs.mkdirSync(projDir, { recursive: true });
    fs.copyFileSync(path.resolve(transcript), path.join(projDir, `${BIG_ID}.jsonl`));
    if (sessionDir) fs.cpSync(sessionDir, path.join(projDir, BIG_ID), { recursive: true, mode: fs.constants.COPYFILE_FICLONE });
    const server = await startServer({ root, port: WEB_PORT, claudeDir: fx.dir });
    const chrome = await startChromium({ root, cdpPort: CDP_PORT });
    const cdp = await Cdp.open(CDP_PORT);
    await cdp.send("Page.enable"); await cdp.send("Performance.enable"); await cdp.send("Runtime.enable"); await cdp.send("Network.enable");
    const base = `http://127.0.0.1:${WEB_PORT}`;
    // The sidebar shows the chosen sessions; ?s= opens only a session it lists.
    for (const id of [fx.sessions[0].sessionId, BIG_ID]) {
      const res = await fetch(`${base}/api/session-chosen`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ provider: "claude", id, chosen: true }) });
      console.error("chosen", id.slice(0, 8), res.status);
    }
    await sleep(1000);
    const results = { meta: { node: process.version, transcriptBytes: fs.statSync(transcript).size } };
    results.control = await measureSession(cdp, base, fx.sessions[0].key, "control (40 turns)", chrome.child.pid);
    console.error("control done");
    results.big = await measureSession(cdp, base, `claude:perf:${BIG_ID}`, "big session", chrome.child.pid);
    results.serverLogTail = server.log().slice(-400);
    const ps = (await import("node:child_process")).execFileSync("ps", ["-o", "rss=", "-p", String(server.child.pid)], { encoding: "utf8" });
    results.serverRssMb = Math.round(Number(ps) / 1024);
    cdp.close();
    if (opt("out", "")) fs.writeFileSync(opt("out", ""), JSON.stringify(results, null, 1));
    console.log(JSON.stringify(results, null, 1));
  } finally {
    killScratchTmux(root);
    await cleanup();
    fs.rmSync(root, { recursive: true, force: true });
  }
}
await main();
