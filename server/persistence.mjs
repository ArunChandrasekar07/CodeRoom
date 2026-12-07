// Append-only event log per room: one JSON line per Yjs update, {"t": epochMs, "u": base64}.
// It does two jobs at once: rooms survive restarts (state = replay of the log) and the same log
// powers session replay. Writes are synchronous on purpose: no ordering races when a room closes
// and reopens, and each append is a tiny write.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

// Use the same CommonJS yjs copy that y-websocket loads, so there is only one Yjs in the process.
const Y = createRequire(import.meta.url)("yjs");

const LOAD_ORIGIN = "persist-load";

export const ROOM_NAME_RE = /^coderoom-[a-z0-9]{3}-[a-z0-9]{3}-[a-z0-9]{3}$/;

export function createStore({ dir, maxRoomBytes = 25 * 1024 * 1024, maxTotalBytes = 2 * 1024 * 1024 * 1024 }) {
  fs.mkdirSync(dir, { recursive: true });

  const fileOf = (name) => {
    if (!ROOM_NAME_RE.test(name)) throw new Error("invalid room name");
    return path.join(dir, `${name}.jsonl`);
  };

  let total = 0;
  for (const f of fs.readdirSync(dir)) {
    if (f.endsWith(".jsonl")) total += fs.statSync(path.join(dir, f)).size;
  }

  /** @type {Map<string, {fd: number, bytes: number, truncated: boolean}>} */
  const open = new Map();

  function handle(name) {
    let h = open.get(name);
    if (!h) {
      const file = fileOf(name);
      const fd = fs.openSync(file, "a");
      h = { fd, bytes: fs.fstatSync(fd).size, truncated: false };
      open.set(name, h);
    }
    return h;
  }

  function append(name, update) {
    const h = handle(name);
    const line = JSON.stringify({ t: Date.now(), u: Buffer.from(update).toString("base64") }) + "\n";
    if (h.bytes + line.length > maxRoomBytes || total + line.length > maxTotalBytes) {
      if (!h.truncated) {
        h.truncated = true;
        fs.writeSync(h.fd, JSON.stringify({ t: Date.now(), x: "truncated" }) + "\n");
      }
      return;
    }
    fs.writeSync(h.fd, line);
    h.bytes += line.length;
    total += line.length;
  }

  /** Parses the log; a torn final line (crash mid-write) is ignored. */
  function read(name) {
    let text = "";
    try {
      text = fs.readFileSync(fileOf(name), "utf8");
    } catch (err) {
      if (err.code !== "ENOENT") throw err;
    }
    const updates = [];
    let truncated = false;
    for (const line of text.split("\n")) {
      if (!line) continue;
      try {
        const rec = JSON.parse(line);
        if (rec.x === "truncated") truncated = true;
        else if (typeof rec.t === "number" && typeof rec.u === "string") updates.push(rec);
      } catch {
        // skip a corrupt line
      }
    }
    return { updates, truncated };
  }

  return {
    /** y-websocket bindState: load history into the doc, then record every new update. */
    bindState(name, ydoc) {
      const { updates } = read(name);
      ydoc.transact(() => {
        for (const rec of updates) Y.applyUpdate(ydoc, Buffer.from(rec.u, "base64"), LOAD_ORIGIN);
      }, LOAD_ORIGIN);
      ydoc.on("update", (update, origin) => {
        if (origin !== LOAD_ORIGIN) append(name, update);
      });
    },
    async writeState(name) {
      const h = open.get(name);
      if (h) {
        fs.closeSync(h.fd);
        open.delete(name);
      }
    },
    read,
    /** Deletes room logs not touched for `days` (live rooms touch their file on every write). */
    sweep(days) {
      const cutoff = Date.now() - days * 86_400_000;
      let removed = 0;
      for (const f of fs.readdirSync(dir)) {
        if (!f.endsWith(".jsonl")) continue;
        const full = path.join(dir, f);
        const st = fs.statSync(full);
        if (st.mtimeMs < cutoff && !open.has(f.slice(0, -6))) {
          fs.rmSync(full, { force: true });
          total -= st.size;
          removed++;
        }
      }
      return removed;
    },
    get totalBytes() {
      return total;
    },
    closeAll() {
      for (const h of open.values()) fs.closeSync(h.fd);
      open.clear();
    },
  };
}
