// README screenshots from an isolated maru instance with made-up sessions.
//
// Run from the repo root (Node 26, dependencies installed, web UI built with `pnpm build:web`):
//   node scripts/screenshots/capture.mjs                 # every shot into docs/assets
//   node scripts/screenshots/capture.mjs --only hero     # some shots (comma separated)
//   node scripts/screenshots/capture.mjs --serve         # boot the instance and wait (Ctrl-C ends it)
//   node scripts/screenshots/capture.mjs --out <dir>     # another output folder (relative to the repo root)
//   node scripts/screenshots/capture.mjs --png           # keep the PNGs instead of converting to WebP
//   --keep leaves the scratch folder in place, --log prints the end of the server log
// The UI shows the version the web build carries, so build from the commit you want to show.
// Env: SHOTS_CHROMIUM or PERF_CHROMIUM (browser binary; default: Playwright's cached Chromium),
//      SHOTS_PORT (server, default 18780), SHOTS_CDP_PORT (default 18786), SHOTS_USAGE_PORT (default 18787).
// Needs tmux on PATH for the shell shot and `cwebp` for the WebP output.
//
// The instance runs on a scratch HOME in the system temp folder, with stand-in `claude` and
// `codex` executables, a stand-in Codex daemon and a stand-in usage endpoint (instance.mjs), and
// the world of world.mjs. Chromium runs headless with its own profile and a mock keychain.
// Every process it starts is stopped by pid at the end, and the scratch folder is removed.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { arrange, boot, keyOf, shells, tildeScript } from "./stage.mjs";
import { Cdp, REPO, cleanup, sleep, startChromium } from "../perf/lib.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const flag = (name) => args.includes(`--${name}`);
const PORT = Number(process.env.SHOTS_PORT || 18780);
const CDP_PORT = Number(process.env.SHOTS_CDP_PORT || 18786);
const USAGE_PORT = Number(process.env.SHOTS_USAGE_PORT || 18787);
const OUT = path.resolve(REPO, opt("out", "docs/assets"));
if (process.env.SHOTS_CHROMIUM) process.env.PERF_CHROMIUM = process.env.SHOTS_CHROMIUM;

const base = `http://127.0.0.1:${PORT}`;
let scratchRoot = null;

/** Click the first element whose text starts with `text` (buttons first). */
const clickText = (text) => async (cdp) => {
  await cdp.eval(`(() => {
    const t = ${JSON.stringify(text)};
    const all = [...document.querySelectorAll("button, [role=button], summary, a, div, span")];
    const el = all.find((e) => (e.textContent || "").trim().startsWith(t) && e.offsetParent !== null && (e.tagName === "BUTTON" || e.getAttribute("role") === "button")) ?? all.find((e) => (e.textContent || "").trim().startsWith(t) && e.children.length === 0);
    if (el) el.click();
    return !!el;
  })()`);
  await sleep(900);
};

/** Click the first element that matches a CSS selector. */
const clickSel = (sel) => async (cdp) => {
  await cdp.eval(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (el) el.click(); return !!el; })()`);
  await sleep(900);
};

/** Scroll the conversation so the element whose text starts with `text` sits near the top. */
const scrollToText = (text, offset = 80) => async (cdp) => {
  await cdp.eval(`(() => {
    const t = ${JSON.stringify(text)};
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (!n.nodeValue.trim().startsWith(t)) continue;
      let sc = n.parentElement;
      while (sc && !(sc.scrollHeight > sc.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
      if (!sc) return false;
      const top = n.parentElement.getBoundingClientRect().top - sc.getBoundingClientRect().top;
      sc.scrollTop += top - ${offset};
      return true;
    }
    return false;
  })()`);
  await sleep(1200);
};

const steps = (...fns) => async (cdp) => { for (const f of fns) await f(cdp); };

/** One page in headless Chromium: localStorage set before the app starts, then a PNG. */
async function capture(cdp, home, { url, storage = {}, width = 1440, height = 900, scale = 2, settleMs = 3500, prepare }) {
  await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: false });
  const source = `(() => { try { sessionStorage.clear(); localStorage.clear(); const kv = ${JSON.stringify(storage)}; for (const [k, v] of Object.entries(kv)) localStorage.setItem(k, JSON.stringify(v)); } catch {} })();` + tildeScript(home);
  const { identifier } = await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source });
  await cdp.send("Page.navigate", { url: base + url });
  await sleep(settleMs);
  await cdp.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
  if (prepare) await prepare(cdp);
  const shot = await cdp.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  return Buffer.from(shot.data, "base64");
}

/** PNG to WebP (cwebp writes no metadata by default; -metadata none makes it explicit). */
function toWebp(png, out) {
  const tmp = `${out}.tmp.png`;
  fs.writeFileSync(tmp, png);
  execFileSync("cwebp", ["-quiet", "-q", "86", "-m", "6", "-metadata", "none", tmp, "-o", out]);
  fs.rmSync(tmp);
}

/** The shots: file name (without extension) and how to reach the screen. */
function shots(world, shellIds) {
  const s = world.sessions;
  const panel = (x, state) => ({ [`maru_right_panel:${keyOf(x)}`]: state });
  const doc = path.join(world.repos.web, "docs/architecture.md");
  const heroStorage = panel(s.cart, { open: true, tabs: [{ path: doc, kind: "file" }], active: doc, lastFile: doc });
  const hero = { url: `/?s=${s.cart.id}`, storage: heroStorage, prepare: scrollToText("I'll find where the total", 24) };
  const pane = (id, x) => ({ kind: "pane", id, sessionKey: x ? keyOf(x) : null, shellId: null });
  const tabs = {
    v: 1,
    active: "t1",
    tabs: [
      {
        id: "t1", name: "Storefront", focused: "p1",
        root: {
          kind: "split", id: "s0", dir: "row", ratio: 0.5,
          a: { kind: "split", id: "s1", dir: "column", ratio: 0.55, a: pane("p1", s.cart), b: pane("p2", s.checkout) },
          b: { kind: "split", id: "s2", dir: "column", ratio: 0.55, a: pane("p3", s.ratelimit), b: { kind: "pane", id: "p4", sessionKey: null, shellId: shellIds.web } },
        },
      },
      { id: "t2", name: "API", focused: "p5", root: pane("p5", s.auth) },
    ],
  };
  return [
    { name: "hero", ...hero },
    { name: "hero-light", ...hero, storage: { ...heroStorage, maru_theme: "light" } },
    { name: "split-view", url: "/?view=panes", storage: { maru_pane_tabs: tabs, maru_sidebar_open: false }, settleMs: 5000 },
    { name: "terminal-mode", url: `/?s=${s.cart.id}`, storage: { [`maru_view_mode:${keyOf(s.cart)}`]: "terminal" } },
    { name: "subagents", url: `/?s=${s.checkout.id}`, storage: panel(s.checkout, { open: true, tabs: [], active: "@agents" }), prepare: clickText("To-dos") },
    { name: "plan-mermaid", url: `/?s=${s.auth.id}`, prepare: scrollToText("Plan: one middleware chain", 24) },
    { name: "codex", url: `/?s=${s.ratelimit.id}`, prepare: steps(clickText("Changed 2 files"), clickText("acme-api/src/middleware/rateLimit.ts"), scrollToText("There is no middleware yet", 24)) },
    { name: "model-picker", url: `/?s=${s.cart.id}`, prepare: steps(scrollToText("I'll find where the total", 24), clickSel("[data-composer-model-button]")) },
    { name: "shell", url: "/?view=terminal", settleMs: 4500 },
    { name: "dashboard", url: "/?view=dashboard" },
    { name: "accounts", url: "/?view=settings&tab=accounts" },
  ];
}

async function shoot(inst, shellIds) {
  fs.mkdirSync(OUT, { recursive: true });
  const chrome = await startChromium({ root: inst.root, cdpPort: CDP_PORT });
  const cdp = await Cdp.open(CDP_PORT);
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  const only = opt("only", "")?.split(",").filter(Boolean) ?? [];
  const done = [];
  for (const sh of shots(inst.world, shellIds)) {
    if (only.length && !only.includes(sh.name)) continue;
    const png = await capture(cdp, inst.home, sh);
    const out = path.join(OUT, `${sh.name}.webp`);
    if (flag("png")) fs.writeFileSync(path.join(OUT, `${sh.name}.png`), png);
    else toWebp(png, out);
    done.push(sh.name);
    console.error(`shot ${sh.name}`);
  }
  cdp.close();
  return { chrome, done };
}

async function main() {
  let inst;
  try {
    inst = await boot({ port: PORT, usagePort: USAGE_PORT });
    scratchRoot = inst.root;
    console.error(`maru on ${base} (scratch ${inst.root})`);
    await arrange(inst);
    const shellIds = await shells(inst);
    if (flag("serve")) {
      await new Promise((resolve) => process.once("SIGINT", resolve));
      return;
    }
    const { done } = await shoot(inst, shellIds);
    console.error(`${done.length} shots written to ${OUT}`);
  } finally {
    if (inst) {
      try { execFileSync("tmux", ["-S", path.join(inst.home, ".config", "maru", "shell-tmux.sock"), "kill-server"], { stdio: "ignore" }); } catch { /* none */ }
      console.error(`daemon calls: ${JSON.stringify([...inst.daemon.calls])}, unknown: ${JSON.stringify([...inst.daemon.unknown])}`);
      await inst.daemon.close();
      inst.usage.close();
      if (flag("log")) console.error(inst.maru.log().slice(-4000));
    }
    await cleanup();
    if (scratchRoot && !flag("keep")) fs.rmSync(scratchRoot, { recursive: true, force: true });
  }
}

await main();
