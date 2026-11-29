// The composer's three reads (web lib/sessionPicker.ts, sessionCommands.ts, modelOptionsCache.ts):
// the model list for the model picker, the MCP servers for /mcp and the `/` menu's commands. A
// device token may use exactly these (apps/server/src/devices/access.ts ANDROID_COMPOSER_ROUTES),
// each answered by the web's own handler. Plain fetch, so the stores built on it run in node tests.
import type { SessionCommandsResponse, SessionMcpResponse, SessionModelsResponse } from "@maru/shared";
import { auth, call, type Pairing } from "./api.ts";

const get = <T>(p: Pairing, path: string, key: string) => call<T>(`${p.server}${path}?key=${encodeURIComponent(key)}`, { headers: auth(p.token) });

export const fetchSessionModels = (p: Pairing, key: string) => get<SessionModelsResponse>(p, "/api/session-models", key);
export const fetchSessionMcp = (p: Pairing, key: string) => get<SessionMcpResponse>(p, "/api/session-mcp", key);
export const fetchSessionCommands = (p: Pairing, key: string) => get<SessionCommandsResponse>(p, "/api/session-commands", key);
