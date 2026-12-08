import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import * as Y from "yjs";
import WebSocket from "ws";
import { WebsocketProvider } from "y-websocket";

// Minimal in-memory stand-in for Supabase's PostgREST endpoint for the coderoom_updates table.
function mockSupabase(key) {
  const rows = [];
  let id = 0;
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    const done = (status, body) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(body === undefined ? "" : JSON.stringify(body));
    };
    if (req.headers.apikey !== key) return done(401, { message: "bad key" });
    // Room gate: every room "exists", owned by user u1.
    if (u.pathname.endsWith("/rest/v1/interviews")) return done(200, [{ owner_id: "u1", ended_at: null }]);
    if (u.pathname.endsWith("/auth/v1/user")) return done(200, { id: "u1" });
    if (!u.pathname.endsWith("/rest/v1/coderoom_updates")) return done(404, {});
    const q = u.searchParams;
    const match = (r) => {
      const room = q.get("room"), gid = q.get("id"), gt = q.get("t");
      if (room && r.room !== room.replace("eq.", "")) return false;
      if (gid && !(r.id > Number(gid.replace("gt.", "")))) return false;
      if (gt?.startsWith("gt.") && !(r.t > Number(gt.slice(3)))) return false;
      if (gt?.startsWith("lt.") && !(r.t < Number(gt.slice(3)))) return false;
      return true;
    };
    if (req.method === "POST") {
      let b = "";
      req.on("data", (c) => (b += c));
      req.on("end", () => {
        for (const r of JSON.parse(b)) rows.push({ id: ++id, ...r });
        done(201);
      });
    } else if (req.method === "GET") {
      const limit = Number(q.get("limit") || 1000);
      done(200, rows.filter(match).slice(0, limit));
    } else if (req.method === "DELETE") {
      for (let i = rows.length - 1; i >= 0; i--) if (match(rows[i])) rows.splice(i, 1);
      done(204);
    } else done(405, {});
  });
  return new Promise((resolve) => srv.listen(0, "127.0.0.1", () => resolve({ srv, rows, url: `http://127.0.0.1:${srv.address().port}` })));
}

const startSync = (port, env) =>
  new Promise((resolve, reject) => {
    const p = spawn("node", ["server/index.mjs"], { env: { ...process.env, SYNC_PORT: String(port), SYNC_HOST: "127.0.0.1", ...env } });
    const t = setTimeout(() => reject(new Error("sync did not start")), 8000);
    p.stdout.on("data", (d) => String(d).includes("listening") && (clearTimeout(t), resolve(p)));
    p.on("error", reject);
  });
const stop = (p) => new Promise((r) => (p.exitCode !== null ? r() : (p.once("exit", r), p.kill("SIGTERM"))));
const synced = (p) => new Promise((r) => (p.synced ? r() : p.on("sync", (ok) => ok && r())));
const join = async (port, room) => {
  const doc = new Y.Doc();
  const p = new WebsocketProvider(`ws://127.0.0.1:${port}`, `coderoom-${room}`, doc, { WebSocketPolyfill: WebSocket, disableBc: true });
  await synced(p);
  return { doc, p };
};
const leave = ({ p }) => (p.destroy(), p.awareness.destroy());

test("supabase store: room survives a restart with no local disk, replay works, no duplication", async () => {
  const KEY = "sb_secret_testkey";
  const { srv, rows, url } = await mockSupabase(KEY);
  const env = { SUPABASE_URL: url, SUPABASE_SERVICE_KEY: KEY, DATA_DIR: "/nonexistent-should-not-be-used" };
  let sync = await startSync(4711, env);
  try {
    const a = await join(4711, "sup-aaa-bbb");
    a.doc.getText("code").insert(0, "hello from supabase");
    a.doc.getArray("events").push([{ t: Date.now(), type: "run" }]);
    await new Promise((r) => setTimeout(r, 300));
    leave(a);
    await stop(sync); // graceful shutdown must flush buffered rows
    assert.ok(rows.length >= 2, `expected rows in the store, got ${rows.length}`);
    assert.ok(rows.every((r) => r.room === "coderoom-sup-aaa-bbb"));

    sync = await startSync(4711, env);
    const b = await join(4711, "sup-aaa-bbb");
    assert.equal(b.doc.getText("code").toString(), "hello from supabase");
    assert.equal(b.doc.getArray("events").length, 1);
    b.doc.getText("code").insert(0, ">> ");
    await new Promise((r) => setTimeout(r, 300));
    leave(b);

    const res = await fetch("http://127.0.0.1:4711/replay/sup-aaa-bbb", { headers: { authorization: "Bearer " + "t".repeat(30) } });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(body.updates.length >= 3);
    const replay = new Y.Doc();
    for (const u of body.updates) Y.applyUpdate(replay, Buffer.from(u.u, "base64"));
    assert.equal(replay.getText("code").toString(), ">> hello from supabase");
    assert.equal((await fetch("http://127.0.0.1:4711/replay/zzz-zzz-zzz", { headers: { authorization: "Bearer " + "t".repeat(30) } })).status, 404);
  } finally {
    await stop(sync);
    srv.close();
  }
});

test("supabase store: wrong key refuses the connection instead of serving an empty room", async () => {
  const { srv, url } = await mockSupabase("right-key");
  const sync = await startSync(4712, { SUPABASE_URL: url, SUPABASE_SERVICE_KEY: "wrong-key" });
  try {
    const status = await new Promise((resolve) => {
      const ws = new WebSocket("ws://127.0.0.1:4712/coderoom-abc-def-ghj");
      ws.on("unexpected-response", (_, res) => resolve(res.statusCode));
      ws.on("open", () => resolve("open"));
      ws.on("error", () => {});
    });
    assert.equal(status, 503);
  } finally {
    await stop(sync);
    srv.close();
  }
});

test("supabase store: refuses to start with only one of URL / key", async () => {
  const code = await new Promise((resolve) => {
    const p = spawn("node", ["server/index.mjs"], { env: { ...process.env, SYNC_PORT: "4713", SUPABASE_URL: "http://x", SUPABASE_SERVICE_KEY: "" } });
    p.on("exit", resolve);
  });
  assert.equal(code, 1);
});
