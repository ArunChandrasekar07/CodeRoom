import { supabaseEnv, type SupabaseEnv } from "./supabase-rest.ts";

// Rooms only exist once an interviewer creates them (a row in `interviews`). Checked with the service key, server-side.
// Without a service key (local dev with no accounts) rooms stay open so the app still works offline.

const found = new Map<string, number>();
const TTL = 60_000;

export const gateEnabled = (env: SupabaseEnv | null = supabaseEnv()) => Boolean(env?.serviceKey);

/** true/false, or throws if Supabase cannot be reached (callers must fail closed). */
export async function roomExists(room: string, env: SupabaseEnv | null = supabaseEnv(), doFetch: typeof fetch = fetch): Promise<boolean> {
  if (!env?.serviceKey) return true;
  const at = found.get(room);
  if (at && Date.now() - at < TTL) return true;
  const key = env.serviceKey;
  const res = await doFetch(`${env.url}/rest/v1/interviews?room=eq.${encodeURIComponent(room)}&select=id&limit=1`, {
    headers: { apikey: key, ...(key.startsWith("eyJ") ? { authorization: `Bearer ${key}` } : {}) },
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`rooms lookup ${res.status}`);
  const ok = ((await res.json()) as unknown[]).length > 0;
  if (ok) {
    found.set(room, Date.now());
    if (found.size > 2000) found.delete(found.keys().next().value as string);
  }
  return ok;
}
