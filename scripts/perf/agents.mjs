// Cost of the right panel's Activity (agents) tab for a session with many subagents: the page
// reads GET /api/session-agents every 3 s while the tab shows. Measures idle main-thread cost per
// second with the tab closed, open (finished rows hidden, the default) and open with finished
// rows shown, plus the DOM size, against an isolated server with a COPY of the session folder.
//
//   node scripts/perf/agents.mjs --transcript <jsonl copy> --session-dir <dir> [--out result.json]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Cdp, REPO, cleanup, killScratchTmux, sleep, startChromium, startServer } from "./lib.mjs";
import { buildFixture } from "./fixture.mjs";

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const BIG_ID = opt("session-id", "0561ca94-5113-4961-be22-60f4d2420c53");
const WEB_PORT = 18810, CDP_PORT = 18812;
const metrics = async (cdp) => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));

const root = fs.mkdtempSync(path.join(os.tmpdir(), "mpa-"));
try {
  const home = path.join(root, "home");
  const fx = buildFixture({ home, sessions: [{ title: "Control", turns: 5 }], pids: [] });
  const projDir = path.join(fx.dir, "projects", REPO.replace(/[^A-Za-z0-9]/g, "-"));
  fs.mkdirSync(projDir, { recursive: true });
  fs.copyFileSync(path.resolve(opt("transcript", "")), path.join(projDir, `${BIG_ID}.jsonl`));
  fs.cpSync(opt("session-dir", ""), path.join(projDir, BIG_ID), { recursive: true, mode: fs.constants.COPYFILE_FICLONE });
  const server = await startServer({ root, port: WEB_PORT, claudeDir: fx.dir });
  const base = `http://127.0.0.1:${WEB_PORT}`;
  await fetch(`${base}/api/session-chosen`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ provider: "claude", id: BIG_ID, chosen: true }) });
  await sleep(1000);
  const key = `claude:perf:${BIG_ID}`;
  const t = Date.now();
  const r = await fetch(`${base}/api/session-agents?key=${encodeURIComponent(key)}`);
  const body = await r.text();
  const agents = JSON.parse(body).agents;
  const out = { agentsResponse: { bytes: body.length, agents: agents.length, ms: Date.now() - t, running: agents.filter((a) => a.status === "running" || a.status === "in_progress").length, statuses: Object.fromEntries(agents.reduce((m, a) => m.set(a.status, (m.get(a.status) ?? 0) + 1), new Map())) } };
  const chrome = await startChromium({ root, cdpPort: CDP_PORT });
  const cdp = await Cdp.open(CDP_PORT);
  await cdp.send("Page.enable"); await cdp.send("Performance.enable"); await cdp.send("Runtime.enable");
  const sample = async (label, secs = 12) => {
    const m0 = await metrics(cdp); await sleep(secs * 1000); const m1 = await metrics(cdp);
    const dom = await cdp.eval(`({ nodes: document.getElementsByTagName('*').length, agentRows: document.querySelectorAll('[data-agent-row]').length })`);
    out[label] = { taskMsPerS: +(((m1.TaskDuration - m0.TaskDuration) * 1000) / secs).toFixed(1), scriptMsPerS: +(((m1.ScriptDuration - m0.ScriptDuration) * 1000) / secs).toFixed(1), layoutMsPerS: +(((m1.LayoutDuration - m0.LayoutDuration) * 1000) / secs).toFixed(1), styleMsPerS: +(((m1.RecalcStyleDuration - m0.RecalcStyleDuration) * 1000) / secs).toFixed(1), heapMb: +(m1.JSHeapUsedSize / 1048576).toFixed(1), ...dom };
  };
  await cdp.send("Page.navigate", { url: `${base}/?s=${encodeURIComponent(key)}` });
  await sleep(5000);
  await sample("closed");
  const openPanel = `localStorage.setItem(${JSON.stringify("maru_right_panel:" + key)}, JSON.stringify({ open: true, tabs: [], active: "@agents" }))`;
  await cdp.eval(openPanel);
  await cdp.send("Page.navigate", { url: `${base}/?s=${encodeURIComponent(key)}` });
  await sleep(4500);
  await sample("open-hideDone");
  const shot = await cdp.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(opt("shots", os.tmpdir()), `agents-${opt("tag", "x")}.png`), Buffer.from(shot.data, "base64"));
  await cdp.eval(`localStorage.setItem('maru_agents_hide_done', '0')`);
  await cdp.send("Page.navigate", { url: `${base}/?s=${encodeURIComponent(key)}` });
  await sleep(6000);
  await sample("open-showAll");
  if (opt("out", "")) fs.writeFileSync(opt("out", ""), JSON.stringify(out, null, 1));
  console.log(JSON.stringify(out, null, 1));
  cdp.close();
} finally {
  killScratchTmux(root);
  await cleanup();
  fs.rmSync(root, { recursive: true, force: true });
}
