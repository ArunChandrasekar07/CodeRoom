// Usage: RUNNER_SECRET=... node scripts/loadtest.mjs [runnerUrl] [syncWsUrl]
// Measures runner latency under concurrency and sync-server fan-out. Prints real numbers only.
import * as Y from "yjs";
import { WebsocketProvider } from "y-websocket";
import WebSocket from "ws";

const runner = process.argv[2] || "http://127.0.0.1:8080";
const sync = process.argv[3] || "ws://127.0.0.1:1234";
const pct = (a, p) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor((p / 100) * a.length))];

async function runnerLoad(total, conc) {
  const lat = [];
  let ok = 0, busy = 0, other = 0, next = 0;
  const t0 = performance.now();
  await Promise.all(
    Array.from({ length: conc }, async () => {
      while (next++ < total) {
        const s = performance.now();
        const r = await fetch(`${runner}/execute`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${process.env.RUNNER_SECRET}` },
          body: JSON.stringify({ language: "python", code: "print(sum(range(100000)))", inputs: [""] }),
        });
        await r.text();
        if (r.status === 200) { ok++; lat.push(performance.now() - s); } else if (r.status === 429) busy++; else other++;
      }
    })
  );
  const secs = (performance.now() - t0) / 1000;
  console.log(`runner: ${total} reqs @ concurrency ${conc}: ok=${ok} 429=${busy} other=${other} ${(ok / secs).toFixed(1)} req/s  p50=${pct(lat, 50).toFixed(0)}ms p95=${pct(lat, 95).toFixed(0)}ms`);
}

async function syncLoad(rooms, perRoom) {
  const lat = [];
  const clients = [];
  for (let r = 0; r < rooms; r++) {
    for (let c = 0; c < perRoom; c++) {
      const doc = new Y.Doc();
      const p = new WebsocketProvider(sync, roomName(r), doc, { WebSocketPolyfill: WebSocket });
      clients.push({ doc, p, r });
    }
  }
  await new Promise((res) => setTimeout(res, 3000));
  const connected = clients.filter((c) => c.p.wsconnected).length;
  // each room's first client types; measure time until every other client in the room sees it
  await Promise.all(
    Array.from({ length: rooms }, async (_, r) => {
      const group = clients.filter((c) => c.r === r);
      const [writer, ...readers] = group;
      for (let i = 0; i < 20; i++) {
        const s = performance.now();
        const mark = `m${i}`;
        writer.doc.getText("code").insert(0, mark);
        await Promise.all(readers.map((rd) => new Promise((res) => {
          const t = rd.doc.getText("code");
          if (t.toString().includes(mark)) return res();
          const h = () => { if (t.toString().includes(mark)) { t.unobserve(h); res(); } };
          t.observe(h);
        })));
        lat.push(performance.now() - s);
        await new Promise((res) => setTimeout(res, 20));
      }
    })
  );
  console.log(`sync: ${rooms} rooms x ${perRoom} clients (${connected}/${clients.length} connected): propagation p50=${pct(lat, 50).toFixed(1)}ms p95=${pct(lat, 95).toFixed(1)}ms max=${Math.max(...lat).toFixed(1)}ms`);
  clients.forEach((c) => { c.p.destroy(); c.doc.destroy(); });
}

const A = "abcdefghjkmnpqrstuvwxyz23456789";
// Unique, valid room name per index: base-31 digits of n padded to 9 chars as xxx-xxx-xxx.
const roomName = (n) => {
  let d = "";
  for (let x = n + 1; d.length < 9; x = Math.floor(x / 31)) d = A[x % 31] + d;
  return `coderoom-${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6, 9)}`;
};

if (!process.env.SKIP_RUNNER) await runnerLoad(60, 8);
await syncLoad(20, 4);
process.exit(0);
