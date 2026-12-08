import { supabaseEnv, type SupabaseEnv } from "./supabase-rest.ts";

// Rooms only exist once an interviewer creates them (a row in `interviews`) and stop working once it is ended.
// Checked with the service key, server-side. With no Supabase configured at all (plain local dev) rooms stay open.
// If Supabase is configured but the service key is missing we FAIL CLOSED instead of silently opening every room.

export class RoomConfigError extends Error {}

export type RoomState = "open" | "ended" | "missing";

const openCache = new Map<string, number>();
const TTL = 20_000;

export const gateEnabled = (env: SupabaseEnv | null = supabaseEnv()) => env !== null;

export async function roomState(room: string, env: SupabaseEnv | null = supabaseEnv(), doFetch: typeof fetch = fetch, fresh = false): Promise<RoomState> {
  if (!env) return "open";
  if (!env.serviceKey) throw new RoomConfigError("Server misconfigured: SUPABASE_SERVICE_KEY is not set on the web app.");
  const at = fresh ? undefined : openCache.get(room);
  if (at && Date.now() - at < TTL) return "open";
  const key = env.serviceKey;
  const headers = { apikey: key, ...(key.startsWith("eyJ") ? { authorization: `Bearer ${key}` } : {}) };
  const q = (cols: string) =>
    doFetch(`${env.url}/rest/v1/interviews?room=eq.${encodeURIComponent(room)}&select=${cols}&limit=1`, { headers, signal: AbortSignal.timeout(8000), cache: "no-store" });
  let res = await q("ended_at");
  // Older database without the ended_at column: every existing room is simply "not ended".
  if (res.status === 400) res = await q("id");
  if (res.status === 401 || res.status === 403) throw new RoomConfigError("Server misconfigured: SUPABASE_SERVICE_KEY is wrong or not the secret key.");
  if (!res.ok) throw new Error(`rooms lookup ${res.status}`);
  const rows = (await res.json()) as { ended_at?: string | null }[];
  if (rows.length === 0) return "missing";
  if (rows[0].ended_at) {
    openCache.delete(room);
    return "ended";
  }
  openCache.set(room, Date.now());
  if (openCache.size > 2000) openCache.delete(openCache.keys().next().value as string);
  return "open";
}

export const roomOpen = async (room: string) => (await roomState(room)) === "open";
