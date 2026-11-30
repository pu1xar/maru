// The isolated maru instance that the README screenshots (capture.mjs) and the demo recording
// (demo.mjs) both use: a scratch HOME with the made-up world of world.mjs, stand-in CLIs and
// daemons (instance.mjs), the sidebar arranged into Groups, and two shells.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { buildWorld } from "./world.mjs";
import { instanceEnv, makeRoot, seedUsageHistory, startCodexDaemon, startMaru, startUsageStandIn, writeFakeBins, writeFakeLogins } from "./instance.mjs";
import { sleep, start } from "../perf/lib.mjs";

/** JSON calls to the instance's API. */
export function apiFor(base) {
  return async function api(method, p, body) {
    const res = await fetch(base + p, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    if (res.status >= 400) throw new Error(`${method} ${p}: ${res.status} ${text.slice(0, 300)}`);
    try { return JSON.parse(text); } catch { return text; }
  };
}

export async function boot({ port, usagePort }) {
  const root = makeRoot();
  const home = path.join(root, "home");
  fs.mkdirSync(home, { recursive: true });
  const sleepers = [0, 1].map(() => start("sleep", ["100000"]));
  const world = buildWorld({ home, pids: sleepers.map((s) => s.pid) });
  writeFakeBins(path.join(root, "bin"));
  writeFakeLogins({ claudeDirs: [world.accounts.work, world.accounts.personal], codexHome: world.accounts.codexHome });
  fs.mkdirSync(path.join(home, ".config", "maru"), { recursive: true });
  fs.writeFileSync(path.join(home, ".config", "maru", "config.json"), JSON.stringify({
    claudeAccounts: [{ id: "claude-work", dir: "~/.claude-work" }, { id: "claude-personal", dir: "~/.claude-personal" }],
    codexAccounts: [{ id: "codex-personal", home: "~/.codex-personal" }],
    claudeUsage: true,
    codexUsage: true,
  }, null, 2));
  const usage = await startUsageStandIn(usagePort, { "stand-in-.claude-work": [38, 61], "stand-in-.claude-personal": [12, 24] });
  await seedUsageHistory(path.join(home, ".config", "maru", "state.sqlite"), [
    { account: "claude-work", provider: "claude", win: "seven_day", minutes: 10080, now: 61, prevPeak: 82, weekFraction: 0.58, phase: 0 },
    { account: "claude-work", provider: "claude", win: "five_hour", minutes: 300, peak: 70, phase: 0 },
    { account: "claude-personal", provider: "claude", win: "seven_day", minutes: 10080, now: 24, prevPeak: 35, weekFraction: 0.58, phase: 2 },
    { account: "claude-personal", provider: "claude", win: "five_hour", minutes: 300, peak: 30, phase: 2 },
    { account: "codex-personal", provider: "codex", win: "secondary", minutes: 10080, now: 44, prevPeak: 58, weekFraction: 0.45, phase: 5 },
    { account: "codex-personal", provider: "codex", win: "primary", minutes: 300, peak: 45, phase: 5 },
  ]);
  const reset = (h) => Math.floor(Date.now() / 1000 + h * 3600);
  const daemon = await startCodexDaemon({
    home: world.accounts.codexHome,
    threads: world.codex,
    rate: {
      ordinaryUsageAllowed: true,
      rateLimits: {
        limitId: "codex", limitName: null, normalModelSlug: null,
        primary: { usedPercent: 27, windowDurationMins: 300, resetsAt: reset(3.1) },
        secondary: { usedPercent: 44, windowDurationMins: 10080, resetsAt: reset(96) },
        credits: null, individualLimit: null, spendControlReached: null, planType: "pro", rateLimitReachedType: null,
      },
      rateLimitsByLimitId: null, rateLimitResetCredits: null, accountId: null, rateLimitUpsell: null,
    },
  });
  const env = instanceEnv({ root, home, port, usagePort });
  const maru = await startMaru(env);
  return { root, home, world, usage, daemon, maru, api: apiFor(`http://127.0.0.1:${port}`) };
}

/** The sidebar: chosen sessions in three Groups, one pinned, one archived. */
export async function arrange({ api, world }) {
  const s = world.sessions;
  for (const x of Object.values(s)) await api("PUT", "/api/session-chosen", { provider: x.provider, id: x.id, chosen: true });
  const group = async (name, keys) => {
    const { project } = await api("POST", "/api/projects", { name });
    for (const k of keys) await api("PUT", "/api/session-project", { provider: s[k].provider, id: s[k].id, projectId: project.id });
    await api("PUT", "/api/session-order", { projectId: project.id, keys: keys.map((k) => `${s[k].provider}:${s[k].id}`) });
    return project;
  };
  await group("Storefront", ["checkout", "deps", "cart", "ci", "flaky", "notes"]);
  await group("API", ["ratelimit", "auth"]);
  await group("Side projects", ["contrast", "offline"]);
  await api("PUT", "/api/session-pin", { provider: s.auth.provider, id: s.auth.id, pinned: true });
  await api("PUT", "/api/session-archive", { provider: s.notes.provider, id: s.notes.id, archived: true });
}

export const keyOf = (x) => `${x.provider}:${x.account}:${x.id}`;

/**
 * Two shells (tmux on the instance's own socket) with a few commands already run, for the shell
 * and split view shots. Returns their ids.
 */
export async function shells(inst) {
  const { api } = inst;
  const sock = path.join(inst.home, ".config", "maru", "shell-tmux.sock");
  const make = async (cwd, lines) => {
    const res = await api("POST", "/api/shells", { cwd });
    const id = res.id ?? res.shell?.id;
    await sleep(800);
    for (const line of lines) {
      execFileSync("tmux", ["-S", sock, "send-keys", "-t", id, line, "Enter"]);
      await sleep(400);
    }
    return id;
  };
  const web = await make(inst.world.repos.web, ["clear", "git log --oneline", "git status -sb", "ls src/lib"]);
  const api2 = await make(inst.world.repos.api, ["clear", "git log --oneline", "node --test test/rateLimit.test.ts"]);
  return { web, api: api2 };
}

// The web UI shortens a home folder to `~` only for `/Users/<name>` (apps/web/src/model.ts
// shortPath). The scratch HOME lives in a temp folder, so the page shows its full path; this
// observer rewrites that prefix to `~` in text and titles, which is what a real home shows.
export const tildeScript = (home) => `(() => {
  const homes = ${JSON.stringify([home, home.replace(/^\/private/, "")])};
  const fix = (v) => { for (const h of homes) v = v.split(h).join("~"); return v; };
  const walk = (root) => {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) if (homes.some((h) => n.nodeValue.includes(h))) n.nodeValue = fix(n.nodeValue);
    // A path split into one span per segment (settings SettingsPath) has no single text node to match.
    if (root.querySelectorAll) for (const el of [root, ...root.querySelectorAll(".font-mono")]) if (el.matches?.(".font-mono") && el.children.length && homes.some((h) => el.textContent.includes(h))) el.textContent = fix(el.textContent);
    if (root.querySelectorAll) for (const el of root.querySelectorAll("[title],[aria-label]")) for (const a of ["title", "aria-label"]) { const v = el.getAttribute(a); if (v && homes.some((h) => v.includes(h))) el.setAttribute(a, fix(v)); }
  };
  const start = () => { walk(document.body); new MutationObserver((list) => { for (const m of list) { if (m.type === "characterData") { if (homes.some((h) => m.target.nodeValue.includes(h))) m.target.nodeValue = fix(m.target.nodeValue); } else for (const n of m.addedNodes) n.nodeType === 3 ? (homes.some((h) => n.nodeValue.includes(h)) && (n.nodeValue = fix(n.nodeValue))) : n.nodeType === 1 && walk(n); } }).observe(document.body, { subtree: true, childList: true, characterData: true }); };
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
})();`;

