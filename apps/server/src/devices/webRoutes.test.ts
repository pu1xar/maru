// The device list tells the settings page whether pairing can start (C2 of the 2026-11-20 review:
// a server without a device port answered the pairing stream with a 503 the page could not show).
import { test } from "node:test";
import assert from "node:assert/strict";
import type http from "node:http";
import { handleDeviceWebRoutes, type DeviceWebDeps } from "./webRoutes.ts";
import { DeviceStore } from "./store.ts";
import { PairingHub } from "./pairing.ts";

async function listBody(devicePort: number | null): Promise<unknown> {
  const store = new DeviceStore(":memory:");
  const deps = { store, pairing: new PairingHub(store), devicePort, deviceUrl: null } as unknown as DeviceWebDeps;
  let sent: unknown;
  const req = { method: "GET", headers: {} } as http.IncomingMessage;
  const handled = await handleDeviceWebRoutes(req, {} as http.ServerResponse, new URL("http://x/api/devices"), deps, (_res, _code, body) => {
    sent = body;
  });
  assert.equal(handled, true);
  return sent;
}

test("GET /api/devices says pairing is available only when the server has a device port", async () => {
  assert.deepEqual(await listBody(8025), { devices: [], pairingAvailable: true });
  assert.deepEqual(await listBody(null), { devices: [], pairingAvailable: false });
});

test("the pairing stream of a server without a device port answers 503 with the reason in its body", async () => {
  const store = new DeviceStore(":memory:");
  const deps = { store, pairing: new PairingHub(store), devicePort: null, deviceUrl: null } as unknown as DeviceWebDeps;
  let head: { code: number; headers: unknown } | null = null;
  let body = "";
  const res = {
    writeHead(code: number, headers: unknown) {
      head = { code, headers };
      return res;
    },
    end(chunk: string) {
      body = chunk;
    },
  } as unknown as http.ServerResponse;
  const req = { method: "GET", headers: { host: "127.0.0.1:1" } } as unknown as http.IncomingMessage;
  assert.equal(await handleDeviceWebRoutes(req, res, new URL("http://x/api/devices/pairing"), deps, () => {}), true);
  assert.equal(head!.code, 503);
  assert.match((JSON.parse(body) as { error: string }).error, /MARU_DEVICE_PORT/);
});
