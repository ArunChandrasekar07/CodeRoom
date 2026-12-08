import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as Y from "yjs";
import WebSocket from "ws";
import { WebsocketProvider } from "y-websocket";

const opts = { WebSocketPolyfill: WebSocket, disableBc: true };

const synced = (p) =>
  new Promise((resolve) => {
    if (p.synced) return resolve();
    p.on("sync", (ok) => ok && resolve());
  });

const startServer = (port, env = {}) =>
  new Promise((resolve, reject) => {
    const srv = spawn("node", ["server/index.mjs"], {
      env: { ...process.env, SYNC_PORT: String(port), SYNC_HOST: "127.0.0.1", ...env },
    });
    const timer = setTimeout(() => reject(new Error("server did not start")), 8000);
    srv.stdout.on("data", (d) => {
      if (String(d).includes("listening")) {
        clearTimeout(timer);
        resolve(srv);
      }
    });
    srv.on("error", reject);
  });

const stop = (srv) => new Promise((resolve) => (srv.exitCode !== null ? resolve() : (srv.once("exit", resolve), srv.kill("SIGTERM"))));

const waitFor = async (fn, ms = 4000) => {
  const t = Date.now();
  while (Date.now() - t < ms) {
    if (await fn()) return true;
    await new Promise((r) => setTimeout(r, 25));
  }
  return false;
};

const connect = async (port, room, doc = new Y.Doc()) => {
  const p = new WebsocketProvider(`ws://127.0.0.1:${port}`, `coderoom-${room}`, doc, opts);
  await synced(p);
  return { doc, p };
};
const close = ({ p }) => {
  p.destroy();
  p.awareness.destroy();
};

const withServer = async (port, fn, env = {}) => {
  const dir = mkdtempSync(join(tmpdir(), "coderoom-data-"));
  const srv = await startServer(port, { DATA_DIR: dir, ...env });
  try {
    await fn({ dir, port, restart: async () => { await stop(srv); return startServer(port, { DATA_DIR: dir, ...env }); } });
  } finally {
    await stop(srv);
    rmSync(dir, { recursive: true, force: true });
  }
};

test("two clients converge on concurrent edits; a late joiner gets the full state", async () => {
  await withServer(4311, async ({ port }) => {
    const a = await connect(port, "aaa-111-bbb");
    const b = await connect(port, "aaa-111-bbb");
    a.doc.getText("code").insert(0, "AAA");
    b.doc.getText("code").insert(0, "BBB");
    assert.ok(await waitFor(() => a.doc.getText("code").length === 6 && b.doc.getText("code").length === 6));
    assert.equal(a.doc.getText("code").toString(), b.doc.getText("code").toString());
    const c = await connect(port, "aaa-111-bbb");
    assert.equal(c.doc.getText("code").toString(), a.doc.getText("code").toString());
    [a, b, c].forEach(close);
  });
});

test("rooms are isolated from each other", async () => {
  await withServer(4312, async ({ port }) => {
    const a = await connect(port, "aaa-111-bbb");
    const b = await connect(port, "ccc-222-ddd");
    a.doc.getText("code").insert(0, "only in room A");
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(b.doc.getText("code").toString(), "");
    [a, b].forEach(close);
  });
});

test("room state survives everyone leaving and a full server restart", async () => {
  await withServer(4313, async (ctx) => {
    const a = await connect(ctx.port, "keep-me-123".replace("keep-me-123", "abc-234-xyz"));
    a.doc.getText("code").insert(0, "persisted code");
    a.doc.getMap("meta").set("language", "python");
    await new Promise((r) => setTimeout(r, 400));
    close(a);
    await new Promise((r) => setTimeout(r, 400)); // room closes once empty

    const b = await connect(ctx.port, "abc-234-xyz");
    assert.equal(b.doc.getText("code").toString(), "persisted code", "reload after empty room");
    close(b);
    await new Promise((r) => setTimeout(r, 300));

    const srv2 = await ctx.restart();
    try {
      const c = await connect(ctx.port, "abc-234-xyz");
      assert.equal(c.doc.getText("code").toString(), "persisted code", "reload after restart");
      assert.equal(c.doc.getMap("meta").get("language"), "python");
      close(c);
    } finally {
      await stop(srv2);
    }
  });
});

test("replay endpoint returns ordered, timestamped updates that rebuild the document", async () => {
  await withServer(4314, async ({ port }) => {
    const a = await connect(port, "rep-123-lay");
    const text = a.doc.getText("code");
    for (const ch of "hello") {
      text.insert(text.length, ch);
      await new Promise((r) => setTimeout(r, 15));
    }
    await new Promise((r) => setTimeout(r, 300));
    close(a);

    const res = await fetch(`http://127.0.0.1:${port}/replay/rep-123-lay`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("access-control-allow-origin"), "*");
    const body = await res.json();
    assert.ok(body.updates.length >= 5);
    assert.ok(body.updates.every((u, i, arr) => i === 0 || u.t >= arr[i - 1].t), "timestamps are non-decreasing");

    const rebuilt = new Y.Doc();
    body.updates.forEach((u) => Y.applyUpdate(rebuilt, Buffer.from(u.u, "base64")));
    assert.equal(rebuilt.getText("code").toString(), "hello");

    assert.equal((await fetch(`http://127.0.0.1:${port}/replay/zzz-999-zzz`)).status, 404);
    assert.equal((await fetch(`http://127.0.0.1:${port}/replay/..%2F..%2Fetc`)).status, 404, "path tricks never return data");
  });
});

test("invalid room names and path tricks are refused at the WebSocket upgrade", async () => {
  await withServer(4315, async ({ port, dir }) => {
    const tryOpen = (path) =>
      new Promise((resolve) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/${path}`);
        ws.on("open", () => (ws.close(), resolve("open")));
        ws.on("unexpected-response", (_req, res) => resolve(res.statusCode));
        ws.on("error", () => resolve("error"));
      });
    assert.equal(await tryOpen("room-test"), 400);
    assert.equal(await tryOpen("coderoom-ABC-111-bbb"), 400);
    assert.equal(await tryOpen("..%2F..%2Fetc%2Fpasswd"), 400);
    assert.equal(await tryOpen("coderoom-abc-111-bbb/../x"), 400);
    assert.equal(await tryOpen("coderoom-abc-111-bbb"), "open");
    await new Promise((r) => setTimeout(r, 200));
    assert.ok(readdirSync(dir).every((f) => /^coderoom-[a-z0-9-]+\.jsonl$/.test(f)), "only well-formed log files exist");
  });
});

test("origin allow-list blocks other sites", async () => {
  await withServer(
    4316,
    async ({ port }) => {
      const open = (origin) =>
        new Promise((resolve) => {
          const ws = new WebSocket(`ws://127.0.0.1:${port}/coderoom-abc-111-bbb`, { headers: { origin } });
          ws.on("open", () => (ws.close(), resolve("open")));
          ws.on("unexpected-response", (_r, res) => resolve(res.statusCode));
          ws.on("error", () => resolve("error"));
        });
      assert.equal(await open("https://evil.example"), 403);
      assert.equal(await open("https://coderoom.example"), "open");
    },
    { ALLOWED_ORIGINS: "https://coderoom.example" }
  );
});

test("per-room size cap stops recording but keeps the room usable", async () => {
  await withServer(
    4317,
    async ({ port }) => {
      const a = await connect(port, "cap-123-big");
      for (let i = 0; i < 60; i++) a.doc.getText("code").insert(0, "x".repeat(200));
      await new Promise((r) => setTimeout(r, 500));
      const body = await (await fetch(`http://127.0.0.1:${port}/replay/cap-123-big`)).json();
      assert.equal(body.truncated, true);
      assert.ok(body.updates.length < 60);
      assert.equal(a.doc.getText("code").length, 60 * 200, "live editing is unaffected");
      close(a);
    },
    { MAX_ROOM_MB: "0.01" }
  );
});

test("a corrupt or torn log line does not break loading", async () => {
  await withServer(4318, async ({ port, dir }) => {
    const a = await connect(port, "tor-123-orn");
    a.doc.getText("code").insert(0, "good");
    await new Promise((r) => setTimeout(r, 300));
    close(a);
    await new Promise((r) => setTimeout(r, 300));
    writeFileSync(join(dir, "coderoom-tor-123-orn.jsonl"), '{"t":1,"u":"AAAA"', { flag: "a" }); // torn write
    const b = await connect(port, "tor-123-orn");
    assert.equal(b.doc.getText("code").toString(), "good");
    close(b);
  });
});

test("health endpoint responds", async () => {
  await withServer(4319, async ({ port }) => {
    const res = await fetch(`http://127.0.0.1:${port}/healthz`);
    assert.equal(res.status, 200);
    assert.equal((await res.json()).ok, true);
  });
});

test("gate: unknown rooms are rejected, owner-only replay", async () => {
  const { createMock, ANON, SERVICE } = await import("../scripts/mock-supabase.mjs");
  const m = createMock();
  await new Promise((r) => m.srv.listen(0, "127.0.0.1", r));
  const sbUrl = `http://127.0.0.1:${m.srv.address().port}`;
  const port = 19000 + Math.floor(Math.random() * 500);
  const srv = await startServer(port, { SUPABASE_URL: sbUrl, SUPABASE_SERVICE_KEY: SERVICE, GATE_CACHE_MS: "300" });
  try {
    const sign = async (email) => {
      await fetch(`${sbUrl}/auth/v1/signup`, { method: "POST", headers: { apikey: ANON, "content-type": "application/json" }, body: JSON.stringify({ email, password: "password123" }) });
      const r = await fetch(`${sbUrl}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: ANON, "content-type": "application/json" }, body: JSON.stringify({ email, password: "password123" }) });
      return (await r.json()).access_token;
    };
    const tA = await sign("a@x.com"), tB = await sign("b@x.com");
    const ins = await fetch(`${sbUrl}/rest/v1/interviews`, { method: "POST", headers: { apikey: ANON, authorization: `Bearer ${tA}`, "content-type": "application/json" }, body: JSON.stringify({ room: "aaa-bbb-ccc", title: "t" }) });
    assert.equal(ins.status, 201);
    const open = (room) => new Promise((resolve) => { const w = new WebSocket(`ws://127.0.0.1:${port}/coderoom-${room}`); w.on("open", () => (w.close(), resolve("open"))); w.on("error", () => resolve("rejected")); w.on("unexpected-response", (_, res) => resolve(res.statusCode)); });
    assert.equal(await open("aaa-bbb-ccc"), "open");
    assert.equal(await open("zzz-yyy-xxx"), 404);
    const rp = (room, t) => fetch(`http://127.0.0.1:${port}/replay/${room}`, { headers: t ? { authorization: `Bearer ${t}` } : {} });
    assert.equal((await rp("aaa-bbb-ccc")).status, 401);
    assert.equal((await rp("aaa-bbb-ccc", tB)).status, 403);
    assert.notEqual((await rp("aaa-bbb-ccc", tA)).status, 403);
    // ending the interview closes the room but the owner keeps the replay
    const end = await fetch(`${sbUrl}/rest/v1/interviews?room=eq.aaa-bbb-ccc`, { method: "PATCH", headers: { apikey: ANON, authorization: `Bearer ${tA}`, "content-type": "application/json" }, body: JSON.stringify({ ended_at: new Date().toISOString() }) });
    assert.equal(end.status, 200);
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(await open("aaa-bbb-ccc"), 410);
    assert.notEqual((await rp("aaa-bbb-ccc", tA)).status, 403);
  } finally {
    await stop(srv);
    m.srv.close();
  }
});
