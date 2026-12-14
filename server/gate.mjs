// Room gate: when Supabase is configured, only rooms that an interviewer created (a row in `interviews`)
// may be joined, and only that interviewer may download the replay. Uses the service key, server-side only.

export function createGate({ url, key, fetchImpl = fetch, ttlMs = 20_000 }) {
  const base = url.replace(/\/$/, "");
  const svc = { apikey: key, ...(key.startsWith("eyJ") ? { authorization: `Bearer ${key}` } : {}) };
  /** room -> { owner: string|null, ended: boolean, at: number } */
  const cache = new Map();
  const TTL_FOUND = ttlMs;
  const TTL_MISSING = 3_000;

  async function lookup(room) {
    /** returns { owner, ended } */
    const hit = cache.get(room);
    if (hit && Date.now() - hit.at < (hit.owner && !hit.ended ? TTL_FOUND : TTL_MISSING)) return hit;
    const q = (cols) => fetchImpl(`${base}/rest/v1/interviews?room=eq.${encodeURIComponent(room)}&select=${cols}&limit=1`, { headers: svc, signal: AbortSignal.timeout(8000) });
    let res = await q("owner_id,ended_at");
    if (res.status === 400) res = await q("owner_id"); // database without the ended_at column yet
    if (!res.ok) throw new Error(`supabase gate lookup ${res.status}`);
    const rows = await res.json();
    const owner = rows[0]?.owner_id ?? null;
    cache.set(room, { owner, ended: Boolean(rows[0]?.ended_at), at: Date.now() });
    if (cache.size > 5000) cache.delete(cache.keys().next().value);
    return cache.get(room);
  }

  return {
    /** "open" | "ended" | "missing". Throws if Supabase cannot be reached (callers fail closed). */
    async roomState(room) {
      const r = await lookup(room);
      return !r.owner ? "missing" : r.ended ? "ended" : "open";
    },
    /** "owner" | "other" | "invalid": whose token this is. "invalid" = expired or unknown login (not the same as someone else's room). */
    async ownerState(token, room) {
      const { owner } = await lookup(room);
      if (!owner) return "other";
      const res = await fetchImpl(`${base}/auth/v1/user`, {
        headers: { apikey: key, authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(8000),
      });
      if (res.status === 401 || res.status === 403) return "invalid";
      if (!res.ok) throw new Error(`supabase auth lookup ${res.status}`);
      const user = await res.json();
      return user?.id === owner ? "owner" : "other";
    },
    /** true only if `token` belongs to the user who owns the room. */
    async isOwner(token, room) {
      try {
        return (await this.ownerState(token, room)) === "owner";
      } catch {
        return false;
      }
    },
  };
}
