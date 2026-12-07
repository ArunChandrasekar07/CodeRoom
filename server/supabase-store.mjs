// Same job as persistence.mjs, but the append-only update log lives in Supabase Postgres via its REST API,
// so the sync server can run on a host with an ephemeral disk (Render free tier). No extra dependencies.
import { createRequire } from "node:module";

const Y = createRequire(import.meta.url)("yjs");
const LOAD_ORIGIN = "persist-load";
const TABLE = "coderoom_updates";
const TRUNC = "__truncated__";
const PAGE = 1000;
const FLUSH_MS = 1000;

export function createSupabaseStore({ url, key, maxRoomBytes = 25 * 1024 * 1024, fetchImpl = fetch }) {
  const base = `${url.replace(/\/$/, "")}/rest/v1/${TABLE}`;
  const headers = (extra = {}) => ({
    apikey: key,
    // Legacy service_role keys are JWTs and want a Bearer token; new sb_secret_ keys must not be sent as one.
    ...(key.startsWith("eyJ") ? { authorization: `Bearer ${key}` } : {}),
    ...extra,
  });

  /** @type {Map<string, {updates: {t:number,u:string}[], pending: {room:string,t:number,u:string}[], bytes:number, truncated:boolean, binds:number}>} */
  const rooms = new Map();
  let chain = Promise.resolve();
  const serial = (fn) => (chain = chain.then(fn, fn));

  async function req(path, init) {
    const res = await fetchImpl(`${base}${path}`, { ...init, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`supabase ${init?.method || "GET"} ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return res;
  }

  async function fetchAll(name) {
    const updates = [];
    let truncated = false;
    let last = 0;
    for (;;) {
      const res = await req(`?room=eq.${name}&id=gt.${last}&select=id,t,u&order=id.asc&limit=${PAGE}`, { headers: headers() });
      const rows = await res.json();
      for (const r of rows) {
        last = r.id;
        if (r.u === TRUNC) truncated = true;
        else updates.push({ t: Number(r.t), u: r.u });
      }
      if (rows.length < PAGE) break;
    }
    return { updates, truncated };
  }

  const entryOf = (name) => {
    let e = rooms.get(name);
    if (!e) {
      e = { updates: [], pending: [], bytes: 0, truncated: false, binds: 0 };
      rooms.set(name, e);
    }
    return e;
  };

  async function flush(name) {
    const e = rooms.get(name);
    if (!e || e.pending.length === 0) return;
    const batch = e.pending.splice(0);
    try {
      await serial(() => req("", { method: "POST", headers: headers({ "content-type": "application/json", prefer: "return=minimal" }), body: JSON.stringify(batch) }));
    } catch (err) {
      e.pending.unshift(...batch); // keep for the next attempt
      console.error("[sync] supabase flush failed:", err.message);
      throw err;
    }
  }

  const timer = setInterval(() => {
    for (const name of rooms.keys()) flush(name).catch(() => {});
  }, FLUSH_MS);
  timer.unref();

  return {
    /** Must be awaited before a room's doc is created, so history is loaded before any client syncs. */
    async preload(name) {
      if (rooms.has(name)) return;
      const { updates, truncated } = await fetchAll(name);
      if (rooms.has(name)) return; // another connection won the race
      const e = entryOf(name);
      e.updates = updates;
      e.truncated = truncated;
      e.bytes = updates.reduce((n, r) => n + r.u.length, 0);
    },
    bindState(name, ydoc) {
      const e = entryOf(name);
      e.binds++;
      ydoc.transact(() => {
        for (const rec of e.updates) Y.applyUpdate(ydoc, Buffer.from(rec.u, "base64"), LOAD_ORIGIN);
      }, LOAD_ORIGIN);
      ydoc.on("update", (update, origin) => {
        if (origin === LOAD_ORIGIN) return;
        const rec = { t: Date.now(), u: Buffer.from(update).toString("base64") };
        if (e.bytes + rec.u.length > maxRoomBytes) {
          if (!e.truncated) {
            e.truncated = true;
            e.pending.push({ room: name, t: rec.t, u: TRUNC });
          }
          return;
        }
        e.bytes += rec.u.length;
        e.updates.push(rec);
        e.pending.push({ room: name, ...rec });
        if (e.pending.length >= 200) flush(name).catch(() => {});
      });
    },
    async writeState(name) {
      const e = rooms.get(name);
      if (!e) return;
      e.binds--;
      try {
        await flush(name);
      } catch {
        return; // keep the entry (and its pending rows) so the flush timer retries
      }
      if (e.binds <= 0 && e.pending.length === 0) rooms.delete(name);
    },
    async read(name) {
      const e = rooms.get(name);
      if (e) return { updates: e.updates.slice(), truncated: e.truncated };
      return fetchAll(name);
    },
    async sweep(days) {
      const cutoff = Date.now() - days * 86_400_000;
      // Delete whole rooms whose newest update is older than the cutoff (never a live room's early rows).
      const res = await req(`?t=gt.${cutoff}&select=room`, { headers: headers({ range: "0-9999" }) });
      const fresh = new Set((await res.json()).map((r) => r.room));
      for (const name of rooms.keys()) fresh.add(name);
      const old = await req(`?t=lt.${cutoff}&select=room&order=id.asc&limit=10000`, { headers: headers() });
      const stale = [...new Set((await old.json()).map((r) => r.room))].filter((r) => !fresh.has(r));
      for (const room of stale) await req(`?room=eq.${room}`, { method: "DELETE", headers: headers() });
      return stale.length;
    },
    get totalBytes() {
      return [...rooms.values()].reduce((n, e) => n + e.bytes, 0);
    },
    async closeAll() {
      clearInterval(timer);
      await Promise.allSettled([...rooms.keys()].map((n) => flush(n)));
      rooms.clear();
    },
  };
}
