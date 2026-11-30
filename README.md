<p align="center">
  <img src="apps/web/public/favicon.svg" width="72" height="72" alt="maru logo" />
</p>

<h1 align="center">maru</h1>

<p align="center"><strong>Every Claude Code and Codex session on your Mac, in one place: the browser, a desktop window or your phone.</strong></p>

<p align="center">Start a session in the terminal and watch it live in maru. When the terminal closes, pick it up from maru, on the Mac or on your phone.</p>

<p align="center">
  <a href="#quick-start"><strong>Quick start</strong></a>
  &nbsp;|&nbsp;
  <a href="https://github.com/pu1xar/maru/releases/latest"><strong>Android APK</strong></a>
  &nbsp;|&nbsp;
  <a href="#documentation"><strong>Docs</strong></a>
  &nbsp;|&nbsp;
  <a href="#faq"><strong>FAQ</strong></a>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="License: MIT" /></a>
  <a href="https://github.com/pu1xar/maru/actions/workflows/ci.yml"><img src="https://github.com/pu1xar/maru/actions/workflows/ci.yml/badge.svg" alt="CI status" /></a>
  <a href="https://github.com/pu1xar/maru/releases/latest"><img src="https://img.shields.io/github/v/release/pu1xar/maru" alt="Latest release" /></a>
</p>

<p align="center">
  <img src="docs/assets/demo.webp" width="100%" alt="A 35 second walk through maru: the session list of three accounts, a Claude session that a terminal runs updating live with a passing test, the model picker with version chips and the effort slider dragged to high, a search for rate limit that opens the matching conversation, and split view with three sessions and a shell" />
</p>

## Why maru

If you run Claude Code and Codex in a few terminals, across a couple of accounts, the sessions end up scattered: in tabs you closed, in folders you forget, on a Mac you are not sitting at. maru reads the transcripts and daemons those CLIs already keep and puts every session in one list, with its live status, so you can see what is running, what waits for you, and carry on from wherever you are.

It is a single-user tool, built for one person on one Mac, and published as is. The screenshots and the demo come from an isolated instance with made-up sessions.

## Quick start

You need macOS, Node.js 26, pnpm 9, tmux, and the Claude Code CLI and/or the Codex CLI signed in. Codex sessions also need the Codex app-server daemon (`codex remote-control start`). [Full requirements](docs/install.md#requirements).

```sh
git clone https://github.com/pu1xar/maru && cd maru
pnpm install && pnpm build:web
pnpm host     # terminal 1: the session host, which owns the Claude processes
pnpm start    # terminal 2: the server
```

Open http://127.0.0.1:8024, then in the sidebar choose Add, "Add existing session" to pick the sessions you want to see. maru detects `~/.claude` and `~/.codex`, and Settings, Accounts adds more accounts. [First run](docs/install.md#first-run) walks through it.

> [!IMPORTANT]
> Sessions started from maru run with **permission prompts off**, and the web UI has no login. Anyone who can reach it can run commands as your user, so treat it like a shell on your Mac. It listens on `127.0.0.1` only. See [Security model](#security-model) before you reach it from another device.

## What you can do

### See every session in one list, including the ones from your terminal

Sessions of every Claude and Codex account sit in one sidebar, grouped into your own Groups, with Pinned and Archive. Each row shows Running, Waiting for input, Open, Closed or Error, and whether maru or a terminal holds it. A session a terminal still has open updates live and is read only; once the terminal lets go, you continue it from maru.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/hero-light.webp" />
    <img src="docs/assets/hero.webp" width="100%" alt="maru with the session list grouped into Storefront, API and Side projects, a finished Claude Code conversation about a rounding bug, and a Markdown file with a Mermaid diagram open in the right panel" />
  </picture>
</p>

### Keep going from your phone

The Android app is a native app, not the web page in a wrapper. It shows the session list, conversations, shells and search; you send messages, answer an agent's questions and approve plans from it. It pairs with your server by QR code over an HTTPS tunnel you set up (Tailscale Serve is the recommended one), and push notifications go through your own Firebase project if you want them. [Android app](#android-and-desktop-apps) below has the steps.

### Follow what the agent is actually doing

Tool calls grouped into rows that open, diffs with line numbers, plan cards, Mermaid diagrams, subagent cards that open the subagent's own conversation, and an Activity tab with Stop and Resume for subagents, workflows and background commands. The composer has slash commands, attachments, a model picker with version chips and an effort slider, and the question, plan and approval panels of both agents.

<p align="center">
  <img src="docs/assets/subagents.webp" width="100%" alt="A running Claude session with a to-do list, a finished subagent card, a running subagent card and the Activity tab" />
</p>

### Work side by side

Drag sessions and shells into panes and keep several layouts as tabs. Shells run on a tmux server of maru's own, so they survive a restart of the web server. Terminal mode (Option Command T) draws a conversation the way the Claude Code CLI does.

<p align="center">
  <img src="docs/assets/split-view.webp" width="100%" alt="Split view with two tabs: three conversations and a shell in four panes" />
</p>

### Know what needs you, and how much limit is left

The dashboard lists what needs attention (questions, sessions waiting for input, errors), what is running, and the 5-hour and 7-day rate limits of each account with a 7-day trend. Usage reading is off by default; read [the terms note](#faq) before you turn it on.

<p align="center">
  <img src="docs/assets/dashboard.webp" width="100%" alt="The dashboard with one session waiting for input, one running session with a subagent, and usage bars with a trend chart for three accounts" />
</p>

<details>
<summary><strong>More screenshots and smaller features</strong></summary>

- Queue: messages sent while a turn runs wait in a queue. For a Claude session that maru runs, "Send now" (Esc) hands the queued message to the running turn
- "Rewind to here" (conversation, code or both) and "Fork from here" on any of your messages
- Search: "Find in conversation" (Command F) inside a session, and the sidebar search across every session's conversation
- Right panel: a Files tab with a file tree and previews (Markdown and Mermaid rendered), and the Activity tab
- Session management: rename, "Move to another account", "Change working folder" (Claude), "Copy resume command", and deleting in Settings, Sessions (a session over 1 MB goes to a trash with restore, a smaller one is removed for good)
- Accounts: several accounts of one provider side by side. Add account writes the config file, creates the folder and opens a shell with the CLI's own sign-in command typed in
- Appearance: System, Light and Dark themes, fonts and sizes per area

| | |
|---|---|
| <img src="docs/assets/codex.webp" alt="A Codex session in the list next to Claude sessions, with a file change opened to show its diff" /> | <img src="docs/assets/model-picker.webp" alt="The model picker above the composer: Opus, Sonnet and Haiku with their versions as chips, and the effort slider from auto to max" /> |
| A Codex session with a diff open | The model picker |
| <img src="docs/assets/plan-mermaid.webp" alt="An approved plan card followed by a Mermaid sequence diagram of a request path" /> | <img src="docs/assets/terminal-mode.webp" alt="A conversation in terminal mode with a colored diff and a Markdown table" /> |
| A plan card and a Mermaid diagram | Terminal mode |
| <img src="docs/assets/shell.webp" alt="The shell screen with two shells, one showing a commit log and a passing test run" /> | <img src="docs/assets/accounts.webp" alt="Settings, Accounts with two Claude accounts and one Codex account, all signed in, and the usage switches" /> |
| Shells | Settings, Accounts |

</details>

## Android and desktop apps

**Android.** Download `maru-<version>.apk` from the [latest release](https://github.com/pu1xar/maru/releases/latest). On the Mac, set `MARU_DEVICE_PORT` (for example `8025`), put an HTTPS tunnel in front of it, set `MARU_DEVICE_URL` and `MARU_DEVICE_HOSTS` to the tunnel's address and restart maru. Then scan the QR code in Settings, Devices. The device listener binds to `127.0.0.1`, so a plain LAN address does not work. [docs/android.md](docs/android.md) has the full steps, Cloudflare and ngrok alternatives, and building the APK yourself.

**Desktop.** An Electron window for macOS and Windows that opens the web UI of the server it is paired with. This repository publishes no desktop build: you build the installers yourself and sign the update manifest with your own key ([docs/desktop.md](docs/desktop.md)).

## Security model

maru starts agents with permission prompts off (Claude with `bypassPermissions`, Codex with approval policy `never` and full filesystem access) and opens shells. Whoever can use the UI can run commands as your user.

- The web listener binds to `127.0.0.1` and has no login. Every process and every OS user on this Mac can reach it. Its `Host` and `Origin` checks stop web pages (DNS rebinding, cross-site requests), not local programs
- The Android and desktop apps use a second listener (`MARU_DEVICE_PORT`, off by default, also on `127.0.0.1`). A one-time pairing code is exchanged for a device token, and the server stores only SHA-256 hashes of both
- The session host listens on a unix socket in `~/.config/maru/` with mode 0600, and it is a command execution path for your user
- To reach maru from outside the machine, put it behind a reverse proxy that you configure, that serves HTTPS and that authenticates users first. Without your own authentication in front, anyone who can reach the web port controls the agents

The full model, with the pairing flow, token scopes and the reverse proxy setup, is in [docs/security.md](docs/security.md). To report a vulnerability, see [SECURITY.md](SECURITY.md).

## FAQ

**Can I use my Claude subscription with maru?**
You sign in to the unmodified Claude Code CLI with your own account, and maru drives that CLI through the Claude Agent SDK. Anthropic's terms allow an end user to sign in to the unmodified Claude Code binary with their own subscription, and ask developers building products on the Agent SDK to use API key authentication. maru is meant for the first case, one person on their own Mac, but that is an interpretation: whether to use a subscription with it is your decision and your responsibility, and API billing (`claude auth login --console`) avoids the question. The quotes and the full reading are in [docs/anthropic-terms.md](docs/anthropic-terms.md).

**Does maru see my password or tokens?**
maru never receives your password or sign-in code: sign-in runs in the CLI's own command. Only the two usage switches, both off by default, read the tokens the CLIs stored and send them to undocumented usage endpoints of Anthropic and OpenAI. [docs/anthropic-terms.md](docs/anthropic-terms.md#api-billing-and-the-usage-switches) says exactly what they send.

**Can I share my maru with someone else?**
No. It is a single-user tool with no user accounts, and Anthropic's terms do not allow routing other people's requests through your plan.

**Does it run on Linux or Windows?**
maru is developed and tested on macOS only. Linux may run the core but has not been tried; Windows is supported only as a target of the desktop app ([details](docs/install.md#requirements)).

## Documentation

| Doc | What's covered |
|---|---|
| [Install](docs/install.md) | Requirements, platform notes, the quick start step by step, first run |
| [Configuration](docs/configuration.md) | The config file (`~/.config/maru/config.json`), the Accounts page, every environment variable |
| [Authentication and Anthropic's terms](docs/anthropic-terms.md) | What the terms say, how maru reads them, API billing, the usage switches |
| [Security model](docs/security.md) | Listeners, pairing, tokens, remote access |
| [Android app](docs/android.md) | Installing the APK, reaching the server from the phone, building it, update signing keys |
| [Desktop app](docs/desktop.md) | Building, signing and pairing the Electron app |
| [Architecture](docs/ARCHITECTURE.md) | How the server, the session host and the clients fit together |
| [Development](docs/development.md) | Checks, hot reload, the screenshot and demo scripts, project layout |

## Contributing

maru is a personal project and pull requests are reviewed when there is time. Open an issue first, keep a pull request small, and run the checks in [docs/development.md](docs/development.md). [CONTRIBUTING.md](CONTRIBUTING.md) has the details.

## License

MIT, see [LICENSE](LICENSE). Third-party code and bundled files, with their licenses, are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
