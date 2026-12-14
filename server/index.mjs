// CodeRoom sync server: relays Yjs CRDT updates + presence, persists every room's event log,
// and serves it back for session replay. Protocol-compatible with y-websocket.
import http from "node:http";
import { createRequire } from "node:module";
import { WebSocketServer } from "ws";
import { createStore, ROOM_NAME_RE } from "./persistence.mjs";
import { createSupabaseStore } from "./supabase-store.mjs";
import { createGate } from "./gate.mjs";

const require = createRequire(import.meta.url);
const { setupWSConnection, setPersistence } = require("y-websocket/bin/utils");

const num = (name, fallback) => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
};

const PORT = num("SYNC_PORT", num("PORT", 1234));
const HOST = process.env.SYNC_HOST || "0.0.0.0";
const DATA_DIR = process.env.DATA_DIR || "./data";
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
const REPLAY_ORIGIN = process.env.REPLAY_ALLOW_ORIGIN || "*";
const TRUST_PROXY = process.env.TRUST_PROXY === "1";
const MAX_CONN_PER_IP = num("MAX_CONN_PER_IP", 30);
const RETENTION_DAYS = num("RETENTION_DAYS", 30);

// Recordings go to Supabase when configured (works on ephemeral-disk hosts), otherwise to files in DATA_DIR.
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!!SUPABASE_URL !== !!SUPABASE_KEY) {
  console.error("[coderoom-sync] FATAL: set both SUPABASE_URL and SUPABASE_SERVICE_KEY, or neither.");
  process.exit(1);
}
if (SUPABASE_URL && !/^https?:\/\/[^/\s]+\.[^/\s]+\/?$/.test(SUPABASE_URL)) {
  console.error(`[coderoom-sync] FATAL: SUPABASE_URL must be your project URL like https://abcd.supabase.co (no path, no key). Got: ${SUPABASE_URL.slice(0, 12)}...`);
  process.exit(1);
}
if (SUPABASE_KEY?.startsWith("sb_publishable_") || SUPABASE_KEY?.split(".")[1]?.includes("YW5vbi")) {
  console.error("[coderoom-sync] FATAL: SUPABASE_SERVICE_KEY is a publishable/anon key. Use the secret key (sb_secret_...) or the legacy service_role key.");
  process.exit(1);
}
// With Supabase configured, rooms must have been created by an interviewer, and replays are owner-only.
const gate = SUPABASE_URL ? createGate({ url: SUPABASE_URL, key: SUPABASE_KEY, ttlMs: Number(process.env.GATE_CACHE_MS) || 20_000 }) : null;
const maxRoomBytes = num("MAX_ROOM_MB", 25) * 1024 * 1024;
const store = SUPABASE_URL
  ? createSupabaseStore({ url: SUPABASE_URL, key: SUPABASE_KEY, maxRoomBytes })
  : createStore({ dir: DATA_DIR, maxRoomBytes, maxTotalBytes: num("MAX_TOTAL_MB", 2048) * 1024 * 1024 });
setPersistence({ bindState: (name, doc) => store.bindState(name, doc), writeState: (name) => store.writeState(name) });

const ipOf = (req) => {
  if (TRUST_PROXY) {
    const fwd = req.headers["x-forwarded-for"];
    if (typeof fwd === "string" && fwd) return fwd.split(",")[0].trim();
  }
  return req.socket.remoteAddress || "unknown";
};

// ---- tiny per-IP limiter for the HTTP replay endpoint
const replayHits = new Map();
const replayAllowed = (ip) => {
  const now = Date.now();
  const recent = (replayHits.get(ip) || []).filter((t) => now - t < 60_000);
  if (recent.length >= 30) return false;
  recent.push(now);
  replayHits.set(ip, recent);
  if (replayHits.size > 5000) for (const [k, v] of replayHits) if (v.every((t) => now - t >= 60_000)) replayHits.delete(k);
  return true;
};

const send = (res, status, body, headers = {}) => {
  const data = typeof body === "string" ? body : JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", ...headers });
  res.end(data);
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", "http://x");

  if (url.pathname === "/healthz") {
    return send(res, 200, { ok: true, service: "coderoom-sync", uptime: process.uptime(), storedBytes: store.totalBytes });
  }

  const m = url.pathname.match(/^\/replay\/([a-z0-9]{3}-[a-z0-9]{3}-[a-z0-9]{3})$/);
  if (m) {
    const cors = { "access-control-allow-origin": REPLAY_ORIGIN, vary: "Origin" };
    if (req.method === "OPTIONS") return send(res, 204, "", { ...cors, "access-control-allow-methods": "GET", "access-control-allow-headers": "authorization" });
    if (req.method !== "GET") return send(res, 405, { error: "method not allowed" }, cors);
    if (!replayAllowed(ipOf(req))) return send(res, 429, { error: "too many requests" }, { ...cors, "retry-after": "30" });
    if (gate) {
      const token = (req.headers.authorization || "").match(/^Bearer\s+(\S{20,4096})$/)?.[1];
      if (!token) return send(res, 401, { error: "sign in as the interviewer to view this replay" }, cors);
      try {
        const who = await gate.ownerState(token, m[1]);
        if (who === "invalid") return send(res, 401, { error: "your login expired, sign in again" }, cors);
        if (who !== "owner") return send(res, 403, { error: "only the interviewer who created this interview can view its replay" }, cors);
      } catch (err) {
        console.error("[sync] replay auth check failed:", err.message);
        return send(res, 503, { error: "could not verify access" }, cors);
      }
    }
    try {
      const { updates, truncated } = await store.read(`coderoom-${m[1]}`);
      if (updates.length === 0) return send(res, 404, { error: "no recording for this room" }, cors);
      return send(res, 200, { room: m[1], updates, truncated }, cors);
    } catch (err) {
      console.error("[sync] replay failed:", err);
      return send(res, 500, { error: "replay failed" }, cors);
    }
  }

  if (url.pathname === "/") return send(res, 200, "CodeRoom sync server", { "content-type": "text/plain" });
  send(res, 404, { error: "not found" });
});

const wss = new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 * 1024 });
const connsByIp = new Map();

server.on("upgrade", async (req, socket, head) => {
  const reject = (code, text) => {
    socket.write(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\n\r\n`);
    socket.destroy();
  };
  const docName = decodeURIComponent((req.url || "").slice(1).split("?")[0]);
  if (!ROOM_NAME_RE.test(docName)) return reject(400, "Bad Request");
  if (ALLOWED_ORIGINS.length && !ALLOWED_ORIGINS.includes(req.headers.origin || "")) return reject(403, "Forbidden");
  const ip = ipOf(req);
  if ((connsByIp.get(ip) || 0) >= MAX_CONN_PER_IP) return reject(429, "Too Many Requests");
  if (gate) {
    try {
      const state = await gate.roomState(docName.slice("coderoom-".length));
      if (state === "missing") return reject(404, "Not Found");
      if (state === "ended") return reject(410, "Gone");
    } catch (err) {
      console.error("[sync] room check failed:", err.message);
      return reject(503, "Service Unavailable");
    }
  }

  try {
    await store.preload?.(docName); // load history before the doc exists, so clients never see (or re-seed) an empty room
  } catch (err) {
    console.error("[sync] could not load room history:", err.message);
    return reject(503, "Service Unavailable");
  }
  if (socket.destroyed) return;

  wss.handleUpgrade(req, socket, head, (conn) => {
    connsByIp.set(ip, (connsByIp.get(ip) || 0) + 1);
    conn.on("close", () => {
      const left = (connsByIp.get(ip) || 1) - 1;
      if (left <= 0) connsByIp.delete(ip);
      else connsByIp.set(ip, left);
    });
    setupWSConnection(conn, req, { docName, gc: true });
  });
});

server.listen(PORT, HOST, () => {
  console.log(`[coderoom-sync] listening on ws://${HOST}:${PORT} storage=${SUPABASE_URL ? "supabase" : DATA_DIR}`);
});

const sweep = async () => {
  try {
    const removed = await store.sweep(RETENTION_DAYS);
    if (removed) console.log(`[coderoom-sync] retention sweep removed ${removed} old room logs`);
  } catch (err) {
    console.error("[sync] retention sweep failed:", err.message);
  }
};
sweep();
const sweepTimer = setInterval(sweep, 6 * 3600_000);
sweepTimer.unref();

const shutdown = async () => {
  for (const client of wss.clients) client.terminate();
  wss.close();
  server.closeAllConnections?.();
  server.close();
  setTimeout(() => process.exit(0), 5000).unref();
  await store.closeAll(); // flushes buffered rows to Supabase
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
