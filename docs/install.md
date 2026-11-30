# Install

maru runs from a checkout of this repository. There is no installer for the server. The README has the short version; this page has the requirements, the platform notes and the first run in full.

## Requirements

| What | Version | Needed for |
|---|---|---|
| macOS | - | maru is developed and tested on macOS only (see the notes below) |
| Node.js | 26 or newer | the server, the host and the build |
| pnpm | 9 (the repository pins `pnpm@9.15.0` in `package.json`) | installing and running |
| Claude Code CLI | signed in | Claude sessions |
| Codex CLI | signed in, with its app-server daemon running (`codex remote-control start`) | Codex sessions |
| tmux | - | shells |
| Android Studio (its bundled JBR) and the Android SDK, Node with npm | - | building the Android app yourself only |

- Code that assumes macOS: the folder picker (`osascript`), reading Claude Code credentials from the login Keychain (`security`), the `~/.Trash` stub folder, Keychain storage of the desktop pairing, and the Android build defaults (Android Studio on macOS)
- Linux may run the core (the server, host and web UI use `ps`, `pgrep`, `lsof` and unix sockets) but has not been tried. Windows is supported only as a target of the desktop app, not for the server
- maru finds the Claude CLI in this order: `claudeBin` in the config file, `claude` on the `PATH` of the server, then `~/.local/bin/claude` (where the native installer puts it)
- A Codex account without a running daemon is read from its state database and cannot be driven

## Quick start

1. Install the dependencies

   ```sh
   pnpm install
   ```

2. Build the web UI

   ```sh
   pnpm build:web          # writes apps/web/dist
   ```

3. Start the Claude session host in one terminal

   ```sh
   pnpm host
   ```

   The host is a separate process that owns the Claude CLI child processes, so restarting the web server does not interrupt running turns. Without it the server still lists and reads sessions, and sending to a Claude session answers with an error.

4. Start the server in another terminal

   ```sh
   pnpm start
   ```

5. Open http://127.0.0.1:8024

The server binds to `127.0.0.1` only. The port is 8024, or the `PORT` environment variable.

## First run

The session list starts empty: maru lists only the sessions you choose.

1. Open Settings (bottom of the sidebar), Accounts. maru detects `~/.claude` and `~/.codex` when they exist. Each account shows Signed in, Not signed in, CLI not found or Unknown
2. To add an account, press Add account, choose the provider, an id and a folder, and finish the CLI's sign-in in the shell that opens. Press Refresh, then restart maru (the server reads its accounts at start)
3. In the sidebar, press Add (the plus button) and choose "Add existing session" to search your accounts' sessions and pick the ones to show, or "New session" to start one from maru
4. Optional: the usage switches on the Accounts page turn on the rate-limit meters. Read [Authentication and Anthropic's terms](anthropic-terms.md) first

Before you reach maru from another device, read the [Security model](security.md): maru runs agents with permission prompts off, and its web listener has no login.
