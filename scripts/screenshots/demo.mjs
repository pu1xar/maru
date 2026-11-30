// The README demo video: a scripted walk through an isolated maru with made-up sessions (the same
// instance as capture.mjs), recorded headless and then composed into a polished clip by compose.mjs
// (a macOS style window on a calm background, a drawn cursor with click ripples, and a camera that
// eases in on the area being used).
//
// Run from the repo root (Node 26, dependencies installed, web UI built with `pnpm build:web`):
//   node scripts/screenshots/demo.mjs --out <dir>          # record, then compose <dir>/maru-demo.mp4 and .webp
//   node scripts/screenshots/demo.mjs --out <dir> --record-only
//   node scripts/screenshots/compose.mjs --raw <dir>/raw --out <dir>   # compose an existing recording again
// Env: SHOTS_CHROMIUM or PERF_CHROMIUM (browser binary), DEMO_PORT (default 18880),
//      DEMO_CDP_PORT (default 18886), DEMO_USAGE_PORT (default 18887). Needs tmux and ffmpeg.
//
// Recording: Chromium runs headless (mock keychain, its own profile) at 1440x900 CSS pixels and a
// device scale of 2, and Page.startScreencast delivers a JPEG whenever the page paints. Every
// scripted action is logged with its time and page coordinates in <dir>/raw/actions.json: pointer
// samples along eased paths (also sent to the page, so hover states show), clicks, typed
// characters, and camera targets. Nothing is drawn on the real screen.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { arrange, boot, keyOf, shells, tildeScript } from "./stage.mjs";
import { compose } from "./compose.mjs";
import { Cdp, REPO, cleanup, sleep, startChromium } from "../perf/lib.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const flag = (name) => args.includes(`--${name}`);
const PORT = Number(process.env.DEMO_PORT || 18880);
const CDP_PORT = Number(process.env.DEMO_CDP_PORT || 18886);
const USAGE_PORT = Number(process.env.DEMO_USAGE_PORT || 18887);
if (process.env.SHOTS_CHROMIUM) process.env.PERF_CHROMIUM = process.env.SHOTS_CHROMIUM;
const OUT = path.resolve(REPO, opt("out", "docs/assets/demo"));
const RAW = path.join(OUT, "raw");
const base = `http://127.0.0.1:${PORT}`;
const VIEW = { width: 1440, height: 900, scale: 2 };

/** The recording: screencast frames on disk and the action log, both on one clock (ms). */
class Recorder {
  constructor(cdp) {
    this.cdp = cdp;
    this.t0 = Date.now();
    this.frames = [];
    this.actions = [];
    this.pointer = { x: VIEW.width / 2, y: VIEW.height / 2 };
  }
  now() { return Date.now() - this.t0; }
  log(a) { this.actions.push({ t: this.now(), ...a }); }

  async start() {
    fs.mkdirSync(path.join(RAW, "frames"), { recursive: true });
    this.cdp.on("Page.screencastFrame", (p) => {
      const n = this.frames.length;
      const file = `f${String(n).padStart(5, "0")}.jpg`;
      fs.writeFileSync(path.join(RAW, "frames", file), Buffer.from(p.data, "base64"));
      this.frames.push({ t: this.now(), file });
      this.cdp.send("Page.screencastFrameAck", { sessionId: p.sessionId }).catch(() => {});
    });
    await this.cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: VIEW.width * VIEW.scale, maxHeight: VIEW.height * VIEW.scale, everyNthFrame: 1 });
    this.t0 = Date.now();
    this.log({ type: "pointer", x: this.pointer.x, y: this.pointer.y });
  }

  async stop() {
    await this.cdp.send("Page.stopScreencast");
    this.log({ type: "end" });
    fs.writeFileSync(path.join(RAW, "frames.json"), JSON.stringify(this.frames));
    fs.writeFileSync(path.join(RAW, "actions.json"), JSON.stringify({ view: VIEW, actions: this.actions }, null, 1));
  }

  /** The center and box of an element, found by CSS selector or by its exact visible text. */
  async rect(target) {
    const r = await this.cdp.eval(`(() => {
      const t = ${JSON.stringify(target)};
      let el = null;
      if (t.css) el = [...document.querySelectorAll(t.css)].find((e) => e.offsetParent !== null || e.getClientRects().length);
      else {
        const all = [...document.querySelectorAll("button, a, [role=button], [role=option], span, div, p")].filter((e) => e.getClientRects().length);
        el = all.find((e) => (e.textContent || "").trim() === t.text && e.children.length === 0) ?? all.find((e) => (e.textContent || "").trim() === t.text);
      }
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { x: b.x, y: b.y, w: b.width, h: b.height };
    })()`);
    if (!r) throw new Error(`not found: ${JSON.stringify(target)}`);
    return { ...r, cx: r.x + r.w / 2, cy: r.y + r.h / 2 };
  }

  /** Ease the pointer to (x, y): mouseMoved events every frame, each one logged. */
  async move(x, y, ms = 700) {
    const from = { ...this.pointer };
    // A slight arc, as a hand moves, perpendicular to the straight line.
    const dx = x - from.x, dy = y - from.y;
    const len = Math.hypot(dx, dy) || 1;
    const bow = Math.min(60, len * 0.12);
    const nx = -dy / len, ny = dx / len;
    // Paced by the clock, not by a step count: each CDP round trip takes its own time.
    const t0 = Date.now();
    for (;;) {
      const u = Math.min(1, (Date.now() - t0) / ms);
      const e = u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
      const arc = Math.sin(Math.PI * e) * bow;
      const px = from.x + dx * e + nx * arc, py = from.y + dy * e + ny * arc;
      this.pointer = { x: px, y: py };
      await this.cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: px, y: py });
      this.log({ type: "pointer", x: px, y: py });
      if (u >= 1) break;
      await sleep(12);
    }
  }

  async click(x, y) {
    await this.cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
    this.log({ type: "click", x, y });
    await sleep(90);
    await this.cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
  }

  /** Press at the pointer, move to (x, y) with the button held, release there. */
  async drag(x, y, ms = 800) {
    const p = { ...this.pointer };
    await this.cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: p.x, y: p.y, button: "left", buttons: 1, clickCount: 1 });
    this.log({ type: "press", x: p.x, y: p.y });
    const t0 = Date.now();
    for (;;) {
      const u = Math.min(1, (Date.now() - t0) / ms);
      const e = u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
      const px = p.x + (x - p.x) * e, py = p.y + (y - p.y) * e;
      this.pointer = { x: px, y: py };
      await this.cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: px, y: py, button: "left", buttons: 1 });
      this.log({ type: "pointer", x: px, y: py });
      if (u >= 1) break;
      await sleep(12);
    }
    await this.cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1 });
    this.log({ type: "release", x, y });
  }

  /** Move to an element and click it. */
  async clickOn(target, { ms = 700, pause = 220 } = {}) {
    const r = await this.rect(target);
    await this.move(r.cx, r.cy, ms);
    await sleep(pause);
    await this.click(r.cx, r.cy);
    return r;
  }

  /** Type at a person's pace: a seeded jitter, a longer pause after a space. */
  async type(text) {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (const ch of text) {
      await this.cdp.send("Input.insertText", { text: ch });
      this.log({ type: "key", ch });
      await sleep(70 + rnd() * 90 + (ch === " " ? 60 : 0));
    }
  }

  async key(key, code, keyCode) {
    await this.cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key, code, windowsVirtualKeyCode: keyCode });
    await this.cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: keyCode });
    this.log({ type: "key", ch: key });
  }

  /** Where the camera should look from now on: a page box and how far to zoom (1 = whole window). */
  camera(box, zoom) {
    this.log({ type: "camera", box: box ? { x: box.x, y: box.y, w: box.w, h: box.h } : null, zoom });
  }
}

/** Lines the running "Add tests for the checkout flow" session writes while the demo watches it. */
function liveTurn(world) {
  const { t, file } = world.transcripts.checkout;
  const f = (p) => path.join(world.repos.web, p);
  const pending = [...t.lines].reverse().find((l) => l.type === "assistant" && l.message.content[0]?.type === "tool_use");
  const runId = pending.message.content[0].id;
  const testBefore = 'import { describe, expect, it } from "vitest";\nimport { createCheckout } from "../src/routes/checkout";\n\ndescribe("checkout", () => {\n  it("rejects an empty cart", async () => {\n    const res = await createCheckout(new Request("http://x", { method: "POST", body: JSON.stringify({ items: [] }) }));\n    expect(res.status).toBe(400);\n  });\n});\n';
  const steps = [
    () => t.toolResult(runId, " RUN  v3.2.4 ~/code/acme-web\n\n ✓ tests/checkout.test.ts (1 test) 12ms\n\n Test Files  1 passed (1)\n      Tests  1 passed (1)\n", { stdout: " ✓ tests/checkout.test.ts (1 test) 12ms\n\n Test Files  1 passed (1)\n      Tests  1 passed (1)\n", stderr: "", interrupted: false, isImage: false }),
    () => t.text("The empty-cart test passes. Next, a payment that the provider declines should answer 402 and keep the cart."),
    () => t.edit(f("tests/checkout.test.ts"), "  });\n});\n", "  });\n\n  it(\"keeps the cart when the payment fails\", async () => {\n    mockPayments.decline();\n    const res = await createCheckout(cartRequest([{ sku: \"mug\", cents: 1200, qty: 1 }]));\n    expect(res.status).toBe(402);\n    expect(await cartItems()).toHaveLength(1);\n  });\n});\n", testBefore, [
      { oldStart: 7, newStart: 7, lines: ["     expect(res.status).toBe(400);", "   });", "+", "+  it(\"keeps the cart when the payment fails\", async () => {", "+    mockPayments.decline();", "+    const res = await createCheckout(cartRequest([{ sku: \"mug\", cents: 1200, qty: 1 }]));", "+    expect(res.status).toBe(402);", "+    expect(await cartItems()).toHaveLength(1);", "+  });", " });"] },
    ]),
    () => t.bash("pnpm vitest run tests/checkout.test.ts", "Run the checkout tests", " ✓ tests/checkout.test.ts (2 tests) 19ms\n\n Test Files  1 passed (1)\n      Tests  2 passed (2)\n"),
    () => t.text("Both tests pass. The discount test waits for the `applyDiscount` helper that the subagent is writing."),
  ];
  return async () => {
    for (const step of steps) {
      const from = t.lines.length;
      t.clock = Date.now() - 3000;
      step();
      fs.appendFileSync(file, t.lines.slice(from).map((l) => JSON.stringify(l)).join("\n") + "\n");
      await sleep(1100);
    }
  };
}

async function record(inst, shellIds) {
  const s = inst.world.sessions;
  const chrome = await startChromium({ root: inst.root, cdpPort: CDP_PORT });
  const cdp = await Cdp.open(CDP_PORT);
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: VIEW.width, height: VIEW.height, deviceScaleFactor: VIEW.scale, mobile: false });
  const pane = (id, x) => ({ kind: "pane", id, sessionKey: x ? keyOf(x) : null, shellId: null });
  const tabs = {
    v: 1, active: "t1",
    tabs: [{
      id: "t1", name: "Storefront", focused: "p1",
      root: {
        kind: "split", id: "s0", dir: "row", ratio: 0.5,
        a: { kind: "split", id: "s1", dir: "column", ratio: 0.55, a: pane("p1", s.checkout), b: pane("p2", s.cart) },
        b: { kind: "split", id: "s2", dir: "column", ratio: 0.55, a: pane("p3", s.ratelimit), b: { kind: "pane", id: "p4", sessionKey: null, shellId: shellIds.web } },
      },
    }, { id: "t2", name: "API", focused: "p5", root: pane("p5", s.auth) }],
  };
  const storage = { maru_pane_tabs: tabs };
  const source = `(() => { try { localStorage.clear(); const kv = ${JSON.stringify(storage)}; for (const [k, v] of Object.entries(kv)) localStorage.setItem(k, JSON.stringify(v)); } catch {} })();` + tildeScript(inst.home);
  const { identifier } = await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source });
  await cdp.send("Page.navigate", { url: `${base}/?s=${s.cart.id}` });
  await sleep(4000);
  await cdp.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });

  const rec = new Recorder(cdp);
  await rec.start();
  const live = liveTurn(inst.world);

  // 1. The list: sessions of three accounts, a running one, one waiting on its terminal.
  rec.camera(null, 1);
  await sleep(1200);
  const sidebar = await rec.rect({ css: "aside" }).catch(() => ({ x: 0, y: 0, w: 260, h: 900 }));
  rec.camera({ x: 0, y: 60, w: sidebar.w + 120, h: 560 }, 1.6);
  await rec.move(170, 420, 900);
  await sleep(500);

  // 2. A session that a terminal runs: it updates live as the CLI writes.
  const row = await rec.clickOn({ text: "Add tests for the checkout flow" }, { ms: 600 });
  void row;
  await sleep(700);
  const main = await rec.rect({ css: "main" }).catch(() => ({ x: 260, y: 0, w: 1180, h: 900 }));
  rec.camera({ x: main.x + 40, y: 380, w: main.w - 80, h: 520 }, 1.45);
  await rec.move(main.x + main.w * 0.62, 640, 900);
  await live();
  await sleep(900);

  // 3. The model picker: families with version chips, and the effort steps.
  rec.camera(null, 1);
  await rec.clickOn({ text: "Fix cart total rounding" }, { ms: 800 });
  await sleep(900);
  const modelBtn = await rec.clickOn({ css: "[data-composer-model-button]" }, { ms: 900 });
  await sleep(450);
  const slider = await rec.rect({ css: "[data-effort-slider]" });
  const top = slider.y - 120;
  rec.camera({ x: slider.x - 40, y: top, w: modelBtn.x + modelBtn.w + 40 - (slider.x - 40), h: modelBtn.y + modelBtn.h + 30 - top }, 1.8);
  await sleep(700);
  // Hover the version chips, then drag the effort thumb to "high".
  const sonnet = await rec.rect({ text: "Sonnet" });
  await rec.move(sonnet.cx + 80, sonnet.cy, 700);
  await sleep(350);
  const thumb = await rec.rect({ css: "[data-effort-thumb]" });
  const high = await rec.rect({ text: "high" });
  await rec.move(thumb.cx, thumb.cy, 600);
  await sleep(200);
  await rec.drag(high.cx, thumb.cy, 900);
  await sleep(900);
  await rec.key("Escape", "Escape", 27);
  await sleep(400);

  // 4. Search across every session's conversation, and open the hit.
  rec.camera(null, 1);
  const search = await rec.clickOn({ css: 'input[aria-label="Search sessions and conversations"]' }, { ms: 900 });
  rec.camera({ x: 0, y: search.y - 20, w: 520, h: 420 }, 1.7);
  await sleep(400);
  await rec.type("rate limit");
  await sleep(1300);
  const found = await rec.rect({ css: 'section[aria-label="Found in conversations"]' });
  rec.camera({ x: 0, y: found.y - 60, w: 520, h: found.h + 120 }, 1.7);
  await sleep(500);
  await rec.clickOn({ css: 'section[aria-label="Found in conversations"] button' }, { ms: 800 });
  rec.camera(null, 1);
  await sleep(1800);

  // 5. Split view: sessions and a shell side by side.
  rec.camera(null, 1);
  await rec.clickOn({ text: "Split view" }, { ms: 900 });
  await sleep(2600);
  await rec.move(980, 620, 1000);
  await sleep(1200);
  await rec.stop();
  cdp.close();
  return chrome;
}

async function main() {
  let inst;
  try {
    if (!flag("compose-only")) {
      fs.rmSync(RAW, { recursive: true, force: true });
      inst = await boot({ port: PORT, usagePort: USAGE_PORT });
      console.error(`maru on ${base} (scratch ${inst.root})`);
      await arrange(inst);
      const shellIds = await shells(inst);
      await record(inst, shellIds);
      console.error(`recorded into ${RAW}`);
    }
  } finally {
    if (inst) {
      try { execFileSync("tmux", ["-S", path.join(inst.home, ".config", "maru", "shell-tmux.sock"), "kill-server"], { stdio: "ignore" }); } catch { /* none */ }
      await inst.daemon.close();
      inst.usage.close();
    }
    await cleanup();
    if (inst && !flag("keep")) fs.rmSync(inst.root, { recursive: true, force: true });
  }
  if (!flag("record-only")) await compose({ raw: RAW, out: OUT, cdpPort: CDP_PORT });
}

await main();
