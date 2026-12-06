// CodeRoom sync server: relays Yjs CRDT updates + presence between clients in a room.
// Protocol-compatible with y-websocket, so the browser uses WebsocketProvider directly.
import http from "node:http";
import { createRequire } from "node:module";
import { WebSocketServer } from "ws";

const require = createRequire(import.meta.url);
const { setupWSConnection } = require("y-websocket/bin/utils");

const PORT = Number(process.env.SYNC_PORT || 1234);
const HOST = process.env.SYNC_HOST || "0.0.0.0";

const server = http.createServer((req, res) => {
  if (req.url === "/healthz") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, service: "coderoom-sync", uptime: process.uptime() }));
    return;
  }
  res.writeHead(200, { "content-type": "text/plain" });
  res.end("CodeRoom sync server");
});

const wss = new WebSocketServer({ server });

wss.on("connection", (conn, req) => {
  setupWSConnection(conn, req, { gc: true });
});

server.listen(PORT, HOST, () => {
  console.log(`[coderoom-sync] listening on ws://${HOST}:${PORT}`);
});

const shutdown = () => {
  for (const client of wss.clients) client.terminate();
  wss.close();
  server.close(() => process.exit(0));
  server.closeAllConnections?.();
  setTimeout(() => process.exit(0), 1500).unref();
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
