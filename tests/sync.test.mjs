import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import * as Y from "yjs";
import WebSocket from "ws";
import { WebsocketProvider } from "y-websocket";

const PORT = 4311;
const URL = `ws://127.0.0.1:${PORT}`;

const synced = (p) =>
  new Promise((resolve) => {
    if (p.synced) return resolve();
    p.on("sync", (ok) => ok && resolve());
  });

const startServer = (port) =>
  new Promise((resolve, reject) => {
    const srv = spawn("node", ["server/index.mjs"], { env: { ...process.env, SYNC_PORT: String(port), SYNC_HOST: "127.0.0.1" } });
    const timer = setTimeout(() => reject(new Error("server did not start")), 8000);
    srv.stdout.on("data", (d) => {
      if (String(d).includes("listening")) {
        clearTimeout(timer);
        resolve(srv);
      }
    });
    srv.on("error", reject);
  });

const waitFor = async (fn, ms = 4000) => {
  const t = Date.now();
  while (Date.now() - t < ms) {
    if (fn()) return true;
    await new Promise((r) => setTimeout(r, 25));
  }
  return false;
};

test("two clients converge on concurrent edits through the sync server", async () => {
  const srv = await startServer(PORT);
  try {

  const a = new Y.Doc();
  const b = new Y.Doc();
  const pa = new WebsocketProvider(URL, "room-test", a, { WebSocketPolyfill: WebSocket, disableBc: true });
  const pb = new WebsocketProvider(URL, "room-test", b, { WebSocketPolyfill: WebSocket, disableBc: true });
  await Promise.all([synced(pa), synced(pb)]);

  // Concurrent, conflicting inserts at the same position.
  a.getText("code").insert(0, "AAA");
  b.getText("code").insert(0, "BBB");

  assert.ok(await waitFor(() => a.getText("code").toString().length === 6 && b.getText("code").toString().length === 6));
  assert.equal(a.getText("code").toString(), b.getText("code").toString());

  // Late joiner receives full state.
  const c = new Y.Doc();
  const pc = new WebsocketProvider(URL, "room-test", c, { WebSocketPolyfill: WebSocket, disableBc: true });
  await synced(pc);
  assert.equal(c.getText("code").toString(), a.getText("code").toString());

  [pa, pb, pc].forEach((p) => {
      p.destroy();
      p.awareness.destroy();
    });
  } finally {
    srv.kill("SIGTERM");
  }
});

test("health endpoint responds", async () => {
  const srv = await startServer(4312);
  try {
    const res = await fetch("http://127.0.0.1:4312/healthz");
    assert.equal(res.status, 200);
    assert.equal((await res.json()).ok, true);
  } finally {
    srv.kill("SIGTERM");
  }
});
