# Development

How to run the checks, run maru with hot reload, regenerate the README images, and find your way around the repository. [CONTRIBUTING.md](../CONTRIBUTING.md) has the rules for issues and pull requests.

## Checks

```sh
pnpm typecheck          # server, web and desktop (tsc)
pnpm test               # node --test over server, web, shared, desktop and scripts

cd apps/mobile
npx tsc --noEmit -p .
node --test 'src/**/*.test.ts' 'scripts/**/*.test.mts'
```

The mobile tests compare generated bundles with the packages that `apps/web` installs, so run `pnpm install` at the root first. GitHub Actions runs the same commands on macOS (`.github/workflows/ci.yml`).

## Hot reload

Development with hot reload runs two processes. The Vite dev server proxies `/api` and `/ws` to the server (`MARU_PORT` names the server port when it is not 8024).

```sh
MARU_ORIGINS=http://localhost:5173,http://127.0.0.1:5173 pnpm dev:server
pnpm dev:web            # http://127.0.0.1:5173
```

## README images and the demo

Both come from an isolated maru on a scratch home folder with made-up sessions, stand-in CLIs and a stand-in Codex daemon (`scripts/screenshots/stage.mjs`, `instance.mjs` and `world.mjs`), driven by headless Chromium. Nothing touches your real home folder, accounts or a running maru. Build the web UI first (`pnpm build:web`), since the pages show the version the build carries.

- Screenshots: `node scripts/screenshots/capture.mjs` writes the stills in `docs/assets` (`--only hero,dashboard` for some of them). The header of the script lists its options
- Demo: `node scripts/screenshots/demo.mjs --out <dir>` records a scripted walk through the UI and composes it with `scripts/screenshots/compose.mjs` into `maru-demo.mp4` (1920x1080), `maru-demo@2x.mp4` (3840x2160) and an animated `maru-demo.webp` (1920x1080 at 20 fps, sharp at 2x in GitHub's README column). The recording logs every action with its time and coordinates, and the compositor draws the window frame, the cursor, click ripples and the camera moves from that log. It needs `ffmpeg` and `img2webp`
- The README plays `maru-demo.mp4` as an uploaded GitHub attachment (GitHub plays a video inline only from one): drag the new MP4 into GitHub's editor on README.md and put the `user-attachments` URL it gives on the README's demo line. The MP4 and the animated WebP are not kept in the repository

## Project layout

```text
apps/server       Node 26 server, runs TypeScript directly (type stripping)
  src/claude        Claude transcripts, session index, driver, projection
  src/codex         Codex app-server connection, index, projection, generated protocol types
  src/host          Claude session host process and its socket protocol
  src/http          web listener, Host and Origin guard
  src/devices       pairing, device tokens, device listener
  src/shell         shell terminals (tmux and node-pty)
  src/usage         usage readers
apps/web          React and Vite web UI
apps/desktop      Electron app and its build scripts
apps/mobile       Expo Android app (own npm package root)
packages/shared   types and pure helpers shared by all of the above
scripts           version, host maintenance, performance and screenshot scripts
docs              user guides, architecture notes and README images
patches           pnpm patches for two npm packages
```

How the server, the session host and the clients fit together is in [ARCHITECTURE.md](ARCHITECTURE.md).
