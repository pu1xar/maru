// Composes a demo recording (demo.mjs) into a finished clip: the app inside a macOS style window
// (rounded corners, traffic lights, soft shadow) on a calm padded background, a drawn cursor that
// follows the logged pointer with a ripple on each click, and a camera that eases in on the box
// each `camera` action names and back out to the whole window.
//
//   node scripts/screenshots/compose.mjs --raw <dir>/raw --out <dir>
//
// Every output frame is drawn by a page in headless Chromium (a canvas for the recorded frame,
// CSS for the window, the cursor and the camera) and captured over CDP into ffmpeg. The stage is
// 1920x1080 CSS pixels drawn at a device scale of 2, so the 3840x2160 master keeps the recording's
// own pixels at zoom 1. Writes maru-demo.mp4 (1920x1080), maru-demo@2x.mp4 (3840x2160) and
// maru-demo.webp (animated, 1920x1080 at 20 fps, for inline display in a README; `--webp-only`
// encodes it again from an existing master).
import fs from "node:fs";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { Cdp, cleanup, sleep, startChromium } from "../perf/lib.mjs";

const STAGE = { w: 1920, h: 1080, scale: 2 };
const FPS = 30;
const TITLE = 32;
const WEBP = { w: 1920, h: 1080, fps: 20, q: 75 };

/** The camera at time t: eased moves between the targets the action log names. */
function cameraTrack(actions, view, win) {
  const full = { cx: STAGE.w / 2, cy: STAGE.h / 2, s: 1 };
  const target = (a) => {
    if (!a.box) return full;
    const s = Math.max(1, Math.min(a.zoom, (0.92 * STAGE.w) / a.box.w, (0.92 * STAGE.h) / a.box.h));
    let cx = win.x + a.box.x + a.box.w / 2;
    let cy = win.y + TITLE + a.box.y + a.box.h / 2;
    // Keep the view inside the stage, so no edge of the background shows past the frame.
    const hw = STAGE.w / 2 / s, hh = STAGE.h / 2 / s;
    cx = Math.min(STAGE.w - hw, Math.max(hw, cx));
    cy = Math.min(STAGE.h - hh, Math.max(hh, cy));
    return { cx, cy, s };
  };
  const moves = [];
  let cur = full;
  for (const a of actions.filter((x) => x.type === "camera")) {
    const to = target(a);
    moves.push({ t: a.t, from: cur, to, dur: to.s > cur.s ? 1000 : 850 });
    cur = to;
  }
  const ease = (u) => (u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2);
  return (t) => {
    let state = full;
    for (const m of moves) {
      if (t < m.t) break;
      const u = Math.min(1, (t - m.t) / m.dur);
      const e = ease(u);
      // Zoom moves in log space, so in and out feel even.
      const s = Math.exp(Math.log(m.from.s) + (Math.log(m.to.s) - Math.log(m.from.s)) * e);
      state = { cx: m.from.cx + (m.to.cx - m.from.cx) * e, cy: m.from.cy + (m.to.cy - m.from.cy) * e, s };
    }
    return state;
  };
}

/** The pointer at time t (linear between logged samples) and the clicks so far. */
function pointerTrack(actions) {
  const pts = actions.filter((a) => a.type === "pointer");
  const clicks = actions.filter((a) => a.type === "click" || a.type === "press");
  const presses = actions.filter((a) => a.type === "press").map((p) => [p.t, actions.find((r) => r.type === "release" && r.t >= p.t)?.t ?? Infinity]);
  return (t) => {
    let i = 0;
    while (i < pts.length - 1 && pts[i + 1].t <= t) i++;
    const a = pts[i], b = pts[i + 1];
    let x = a.x, y = a.y;
    if (b && t > a.t) {
      const u = Math.min(1, (t - a.t) / Math.max(1, b.t - a.t));
      x = a.x + (b.x - a.x) * u;
      y = a.y + (b.y - a.y) * u;
    }
    const recent = clicks.filter((c) => c.t <= t && t - c.t < 600).map((c) => ({ x: c.x, y: c.y, age: t - c.t }));
    const held = presses.some(([a, b]) => t >= a && t <= b);
    return { x, y, clicks: recent, held };
  };
}

function page(view, win) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  html, body { margin: 0; width: ${STAGE.w}px; height: ${STAGE.h}px; overflow: hidden; background: #1b2030; }
  #stage { position: absolute; inset: 0; transform-origin: 0 0; will-change: transform; }
  #bg { position: absolute; inset: 0;
    background:
      radial-gradient(1200px 800px at 12% 18%, #5b6fa8 0%, transparent 60%),
      radial-gradient(1000px 900px at 88% 82%, #4f8a8b 0%, transparent 58%),
      radial-gradient(900px 700px at 70% 10%, #7a6aa6 0%, transparent 55%),
      linear-gradient(135deg, #2c3552, #263a48); }
  #win { position: absolute; left: ${win.x}px; top: ${win.y}px; width: ${view.width}px; height: ${view.height + TITLE}px;
    border-radius: 12px; overflow: hidden; background: #0b0b0c;
    box-shadow: 0 0 0 1px rgba(255,255,255,0.10), 0 30px 80px rgba(0,0,0,0.45), 0 10px 30px rgba(0,0,0,0.30); }
  #bar { height: ${TITLE}px; background: #1c1c1e; border-bottom: 1px solid #2a2a2c; position: relative; }
  .dot { position: absolute; top: 10px; width: 12px; height: 12px; border-radius: 50%; }
  #title { position: absolute; left: 0; right: 0; top: 0; line-height: ${TITLE}px; text-align: center;
    font: 500 13px -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif; color: #9a9aa0; }
  canvas { display: block; width: ${view.width}px; height: ${view.height}px; }
  #cursor { position: absolute; left: 0; top: 0; width: 28px; height: 28px; transform-origin: 3px 2px; will-change: transform; filter: drop-shadow(0 1px 2px rgba(0,0,0,0.45)); }
  .ripple { position: absolute; border-radius: 50%; border: 2px solid rgba(255,255,255,0.9); background: rgba(255,255,255,0.18); pointer-events: none; }
  </style></head><body>
  <div id="stage">
    <div id="bg"></div>
    <div id="win">
      <div id="bar">
        <span class="dot" style="left:13px;background:#ff5f57"></span>
        <span class="dot" style="left:33px;background:#febc2e"></span>
        <span class="dot" style="left:53px;background:#28c840"></span>
        <div id="title">maru</div>
      </div>
      <canvas id="c" width="${view.width * view.scale}" height="${view.height * view.scale}"></canvas>
    </div>
    <div id="ripples"></div>
    <svg id="cursor" viewBox="0 0 28 28"><path d="M4 2.5 L4 22 L9 17.2 L12.3 24.6 L15.6 23.2 L12.4 15.9 L19.2 15.9 Z" fill="#000" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>
  </div>
  <script>
  const c = document.getElementById("c").getContext("2d");
  let shown = null;
  window.render = async (f) => {
    if (f.src !== shown) {
      const img = new Image();
      img.src = f.src;
      await img.decode();
      c.drawImage(img, 0, 0, c.canvas.width, c.canvas.height);
      shown = f.src;
    }
    const st = document.getElementById("stage");
    st.style.transform = "translate(" + (${STAGE.w / 2} - f.cam.cx * f.cam.s) + "px," + (${STAGE.h / 2} - f.cam.cy * f.cam.s) + "px) scale(" + f.cam.s + ")";
    const press = f.held || f.clicks.some((k) => k.age < 160) ? 0.86 : 1;
    // The cursor keeps about the same size on screen while the camera zooms.
    const cs = press / Math.pow(f.cam.s, 0.45);
    document.getElementById("cursor").style.transform = "translate(" + (f.px - 3) + "px," + (f.py - 2) + "px) scale(" + cs + ")";
    const rp = document.getElementById("ripples");
    rp.innerHTML = f.clicks.map((k) => {
      const u = k.age / 600, r = 6 + 30 * (1 - Math.pow(1 - u, 3));
      return '<div class="ripple" style="left:' + (k.x - r) + 'px;top:' + (k.y - r) + 'px;width:' + 2 * r + 'px;height:' + 2 * r + 'px;opacity:' + (1 - u) + '"></div>';
    }).join("");
    return true;
  };
  </script></body></html>`;
}

export async function compose({ raw, out, cdpPort = 18896 }) {
  const { view, actions } = JSON.parse(fs.readFileSync(path.join(raw, "actions.json"), "utf8"));
  const frames = JSON.parse(fs.readFileSync(path.join(raw, "frames.json"), "utf8"));
  const end = actions.find((a) => a.type === "end").t;
  const win = { x: (STAGE.w - view.width) / 2, y: (STAGE.h - view.height - TITLE) / 2 };
  const cam = cameraTrack(actions, view, win);
  const ptr = pointerTrack(actions);
  const work = fs.mkdtempSync(path.join(out, ".compose-"));
  const html = path.join(work, "stage.html");
  fs.writeFileSync(html, page(view, win));

  const chrome = await startChromium({ root: work, cdpPort });
  const cdp = await Cdp.open(cdpPort);
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: STAGE.w, height: STAGE.h, deviceScaleFactor: STAGE.scale, mobile: false });
  await cdp.send("Page.navigate", { url: pathToFileURL(html).href });
  await sleep(800);

  const master = path.join(out, "maru-demo@2x.mp4");
  const ff = spawn("ffmpeg", ["-v", "error", "-y", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-",
    "-c:v", "libx264", "-preset", "slow", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", master], { stdio: ["pipe", "inherit", "inherit"] });
  const total = Math.ceil((end / 1000) * FPS);
  let fi = 0;
  for (let n = 0; n < total; n++) {
    const t = (n * 1000) / FPS;
    while (fi < frames.length - 1 && frames[fi + 1].t <= t) fi++;
    const p = ptr(t);
    const f = {
      src: pathToFileURL(path.join(raw, "frames", frames[fi].file)).href,
      cam: cam(t),
      px: win.x + p.x, py: win.y + TITLE + p.y,
      clicks: p.clicks.map((k) => ({ x: win.x + k.x, y: win.y + TITLE + k.y, age: k.age })),
      held: p.held,
    };
    await cdp.eval(`window.render(${JSON.stringify(f)})`);
    const shot = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 94 });
    if (!ff.stdin.write(Buffer.from(shot.data, "base64"))) await new Promise((r) => ff.stdin.once("drain", r));
    if (n % 150 === 0) console.error(`compose ${n}/${total}`);
  }
  ff.stdin.end();
  await new Promise((r) => ff.on("close", r));
  cdp.close();
  await cleanup();
  void chrome;

  const small = path.join(out, "maru-demo.mp4");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", master, "-vf", "scale=1920:1080:flags=lanczos", "-c:v", "libx264", "-preset", "slow", "-crf", "22", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", small]);
  const webp = animatedWebp(master, out);
  fs.rmSync(work, { recursive: true, force: true });
  for (const f of [master, small, webp]) console.error(`${f} ${(fs.statSync(f).size / 1e6).toFixed(1)} MB`);
}

/**
 * The README's inline animation from the 4K master, through img2webp (libwebp's tool; Homebrew's
 * ffmpeg has no WebP encoder). 1920 wide so it stays sharp at 2x in GitHub's README column.
 */
export function animatedWebp(master, out) {
  const webp = path.join(out, "maru-demo.webp");
  const still = fs.mkdtempSync(path.join(out, ".webp-"));
  try {
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", master, "-vf", `fps=${WEBP.fps},scale=${WEBP.w}:${WEBP.h}:flags=lanczos`, path.join(still, "%05d.png")]);
    const pngs = fs.readdirSync(still).sort().map((f) => path.join(still, f));
    execFileSync("img2webp", ["-loop", "0", "-lossy", "-q", String(WEBP.q), "-m", "6", "-d", String(Math.round(1000 / WEBP.fps)), ...pngs, "-o", webp], { stdio: ["ignore", "ignore", "inherit"] });
  } finally {
    fs.rmSync(still, { recursive: true, force: true });
  }
  return webp;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? path.resolve(args[i + 1]) : null; };
  // --webp-only: encode maru-demo.webp again from an existing <out>/maru-demo@2x.mp4.
  if (args.includes("--webp-only")) console.error(animatedWebp(path.join(opt("out"), "maru-demo@2x.mp4"), opt("out")));
  else await compose({ raw: opt("raw"), out: opt("out") });
}
