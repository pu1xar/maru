import type { IncomingMessage } from "node:http";
import { SHELL_SOCKET_PATH, isShellId, type DeviceKind } from "@maru/shared";

/** Web API reads a phone may make, passed to the web server's own handlers. */
const ANDROID_GETS = new Set(["/api/sessions", "/api/projects", "/api/accounts", "/api/accounts/status", "/api/usage", "/api/search"]);

/**
 * The reads and writes of the app's message menu (DESIGN.md 6o, 6q), by method and exact path:
 * the rewind list and preview, the rewind itself and the fork from a message. They act on one
 * session the token's /ws already drives (send, interrupt), and take the same checks as the web's.
 */
const ANDROID_MESSAGE_ROUTES = new Set([
  "GET /api/session-rewind",
  "GET /api/session-rewind/preview",
  "POST /api/session-rewind",
  "POST /api/session-fork",
]);

/**
 * The composer's three reads (DESIGN.md 6m), by method and exact path: the `/` menu's commands, the
 * model picker's model list (with the effort levels, output styles and the 1M rows) and the MCP
 * picker's server list. Each takes a session key the token's /ws already drives and answers a
 * list of names and descriptions (a command's text, never a file's content), with the web's own
 * checks. The picks go back over /ws as `thread.configure`, which a phone token already sends.
 */
const ANDROID_COMPOSER_ROUTES = new Set(["GET /api/session-commands", "GET /api/session-models", "GET /api/session-mcp"]);

/**
 * The sidebar's writes: folding or unfolding a folder (`SetGroupFolded`, DESIGN.md 6v), the order
 * of the Groups (`POST /api/projects/order`, `{ ids }`, 6w), and the session and Group menus (6za):
 * creating, renaming and deleting a Group (`POST /api/projects`, `PATCH` and `DELETE`
 * `/api/projects/<id>`), a session's pin, archive, Group and place (`PUT /api/session-pin`, `-pins`,
 * `-archive`, `-archive-order`, `-project`, `-order`), and the delete preview (`POST /api/session-delete/preview`, a read
 * of what a delete would do). The lists these write are ones the server keeps for every client, and
 * the drawer reads and changes the same lists, so a change made on the web shows on the phone. None of
 * them touches a file: they edit maru's own list (projects.ts), and the session delete and file moves
 * they sit beside were already open to a paired phone (ANDROID_MANAGE_ROUTES).
 */
const ANDROID_SIDEBAR_ROUTES = new Set([
  "PUT /api/group-fold",
  "POST /api/projects/order",
  "POST /api/projects",
  "PUT /api/session-pin",
  "PUT /api/session-pins",
  "PUT /api/session-archive",
  "PUT /api/session-archive-order",
  "PUT /api/session-project",
  "PUT /api/session-order",
  "POST /api/session-delete/preview",
]);

/** `PATCH` and `DELETE /api/projects/<id>`: one id segment, never `order` (that one is a POST of its own). */
function androidProjectRoute(method: string, pathname: string): boolean {
  if (method !== "PATCH" && method !== "DELETE") return false;
  return /^\/api\/projects\/[^/]+$/.test(pathname) && pathname !== "/api/projects/order";
}

/**
 * The app's session management (DESIGN.md 2d, 6g), by method and exact path: the web's 세션 관리
 * table needs the sessions outside the list, orphans, subagent and workflow units, the trash and a
 * resume command, and writes a name, a lock, list membership, a delete, a restore or purge, an
 * account move and a working-folder change. A phone token already drives sessions over /ws
 * (create, send, interrupt), and this is a single-user setup where the paired phone is the user's
 * own, so the same handlers answer with the web's own checks (locked and open sessions are refused
 * there, not here). The folder fields (DESIGN.md 6z) read `GET /api/fs-complete`, which answers the
 * names of the subfolders of the folder typed so far (never a file or its contents); the native
 * folder dialog (`POST /api/pick-folder`) stays closed to a phone.
 */
const ANDROID_MANAGE_ROUTES = new Set([
  "GET /api/session-candidates",
  "GET /api/orphans",
  "GET /api/session-units/all",
  "GET /api/session-units",
  "GET /api/session-agents",
  "GET /api/session-resume-command",
  "GET /api/trash",
  "PUT /api/session-name",
  "PUT /api/session-chosen",
  "POST /api/session-delete",
  "POST /api/orphans/delete",
  "POST /api/session-units/delete",
  "POST /api/trash/restore",
  "POST /api/trash/purge",
  "POST /api/session-move",
  "POST /api/session-rehome",
  "GET /api/fs-complete",
]);

/**
 * The shell terminals' routes a phone has (DESIGN.md 6s), by method and exact path: the list
 * (`GET /api/shells`), a new shell (`POST /api/shells`) and ending one (`DELETE /api/shells/<id>`,
 * the id in the shell form: `sh-` and 12 lowercase letters or digits). The view socket (`/shell`)
 * is in upgradeAllowed. The web's own checks answer these (a POST takes `application/json` only).
 */
function androidShellRoute(method: string, pathname: string): boolean {
  if (pathname === "/api/shells") return method === "GET" || method === "POST";
  return method === "DELETE" && pathname.startsWith("/api/shells/") && isShellId(pathname.slice("/api/shells/".length));
}

/**
 * The file reads a phone has (DESIGN.md 2d, 6e): the three the web's Files panel makes and the
 * transcript picture, each by method and exact path, GET only.
 *   `GET /api/file?path=` the text view of a file (pages, media, binary and folder answers),
 *   `GET /api/file/raw?path=` the bytes of a file of any type (a picture, a document's picture, the
 *   download) and `GET /api/file/tree?root=&dir=` one folder's listing. Any folder is readable, as on
 *   the web (user decision 2026-11-24: the phone gets the file access the web has).
 *   `GET /api/file/blob` for the picture a tool result carries inline in a transcript line (the
 *   preview under a Read of an image file). The route answers only a decoded bitmap from an image
 *   block of a Claude `.jsonl` transcript (transcriptBlob.ts), never other bytes.
 * HEAD and every write stay closed. The request then takes the web's own checks (`fileFetchAllowed`,
 * `nosniff`, `Cross-Origin-Resource-Policy`, the SVG sandbox), which this table leaves as they are.
 */
const ANDROID_FILE_READS = new Set(["/api/file", "/api/file/raw", "/api/file/tree", "/api/file/blob"]);

function androidFileRead(method: string, pathname: string): boolean {
  return method === "GET" && ANDROID_FILE_READS.has(pathname);
}

/**
 * Whether a device token of `kind` may pass a request on to the web server's routes (DESIGN.md
 * 2d, 2e). The device listener's own routes (/api/device/*, /ota/*) are decided before this.
 *   android  the five reads the phone app makes (the last is the search over every session's
 *            conversation, 6u), the message menu's rewind and fork routes, and
 *            PUT /api/group-fold (the drawer's folders fold and unfold, 6v),
 *            POST /api/projects/order (a long press on a Group moves it up or down, 6w), and
 *            the composer's command, model and MCP lists (ANDROID_COMPOSER_ROUTES, 6m), and
 *            the session management's routes (ANDROID_MANAGE_ROUTES), and
 *            POST /api/attachments (a picture or file to send with a message; the upload is stored with
 *            the phone's device id and only that phone may send it, DESIGN.md 6n), and
 *            the Files panel's reads, GET /api/file, /api/file/raw, /api/file/tree and /api/file/blob
 *            (androidFileRead, 6e): the phone already drives sessions that run with every permission
 *            (send, interrupt), so reading files adds no reach it lacks, and the user chose it
 *            (2026-11-24), and
 *            the shell terminals' list, create and end routes (androidShellRoute, 6s)
 *   desktop  everything the web listener serves (pages, assets, /api, /healthz) except device
 *            management: listing devices, opening a pairing code, removing a device. Those stay
 *            behind the web sign-in, so a desktop token cannot mint another token or keep one alive
 *            against the web's 끊기
 */
export function webRouteAllowed(kind: DeviceKind, method: string, pathname: string, _query?: URLSearchParams): boolean {
  if (kind === "android") {
    return (method === "GET" && ANDROID_GETS.has(pathname)) ||
      androidFileRead(method, pathname) || ANDROID_MESSAGE_ROUTES.has(`${method} ${pathname}`) || ANDROID_SIDEBAR_ROUTES.has(`${method} ${pathname}`) || androidProjectRoute(method, pathname) ||
      ANDROID_COMPOSER_ROUTES.has(`${method} ${pathname}`) || ANDROID_MANAGE_ROUTES.has(`${method} ${pathname}`) || androidShellRoute(method, pathname) || (method === "POST" && pathname === "/api/attachments");
  }
  return !(pathname === "/api/devices" || pathname.startsWith("/api/devices/"));
}

/**
 * The WebSocket paths a device token of `kind` may open (DESIGN.md 2d, 2e, 6s):
 *   /ws      both kinds
 *   /shell   both kinds: the desktop app is the web page, and the Android app has a shell screen
 *            (xterm.js in a WebView) on the same view socket. The phone's token already drives
 *            sessions that run with every permission, so the shell adds no capability it lacks
 */
export function upgradeAllowed(_kind: DeviceKind, pathname: string): boolean {
  return pathname === "/ws" || pathname === SHELL_SOCKET_PATH;
}

/**
 * The browser rule of the web listener's guard (http/guard.ts), for the device listener: a request
 * that names an Origin must come from a page of the host it asks. The desktop app's page is that
 * host, so its requests pass; a frame with an opaque origin (`Origin: null`, a sandboxed file
 * preview) or a page of another site that the app's token header would also reach is refused.
 * React Native sends the WebSocket's own URL as its Origin, so the phone passes too. A request
 * without an Origin (the phone's fetch, a same-origin GET of a page) is not a browser's
 * cross-origin request and passes.
 */
export function originAllowed(req: Pick<IncomingMessage, "headers">): boolean {
  const origin = req.headers.origin;
  if (origin === undefined) return true;
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  return (url.protocol === "https:" || url.protocol === "http:") && url.host === (req.headers.host ?? "") && url.origin === origin;
}
