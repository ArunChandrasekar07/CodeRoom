// Minimal server-side Supabase access (REST only, no SDK). Every call that acts for a user sends that user's
// access token, so Postgres row level security decides what they may see or change. The service key is used
// for exactly one thing: deleting a room's recording, after ownership has been verified through RLS.

export interface SupabaseEnv {
  url: string;
  anonKey: string;
  serviceKey?: string;
}

export function supabaseEnv(env: Record<string, string | undefined> = process.env): SupabaseEnv | null {
  const url = (env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL || "").replace(/\/$/, "");
  const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
  if (!url || !anonKey) return null;
  return { url, anonKey, serviceKey: env.SUPABASE_SERVICE_KEY || undefined };
}

export function bearerToken(req: Request): string | null {
  const h = req.headers.get("authorization") || "";
  const m = h.match(/^Bearer\s+([A-Za-z0-9._~+/=-]{20,4096})$/);
  return m ? m[1] : null;
}

type F = typeof fetch;
const userHeaders = (env: SupabaseEnv, token: string, extra: Record<string, string> = {}) => ({
  apikey: env.anonKey,
  authorization: `Bearer ${token}`,
  "content-type": "application/json",
  ...extra,
});
const timeout = () => AbortSignal.timeout(12_000);

export interface InterviewRow {
  id: string;
  room: string;
  title: string;
  candidate: string | null;
  created_at: string;
  report: unknown;
  report_at: string | null;
  ended_at?: string | null;
  duration_min?: number | null;
  notes?: string | null;
  scorecard?: unknown;
  share_token?: string | null;
}

/** Returns the row only if the token's user owns it (RLS hides everyone else's rows). */
export async function getOwnedInterview(env: SupabaseEnv, token: string, room: string, doFetch: F = fetch): Promise<InterviewRow | null> {
  const res = await doFetch(`${env.url}/rest/v1/interviews?room=eq.${encodeURIComponent(room)}&select=*`, {
    headers: userHeaders(env, token),
    signal: timeout(),
  });
  if (res.status === 401 || res.status === 403) return null;
  if (!res.ok) throw new Error(`supabase interviews read ${res.status}`);
  const rows = (await res.json()) as InterviewRow[];
  return rows[0] ?? null;
}

export async function saveReport(env: SupabaseEnv, token: string, room: string, report: unknown, doFetch: F = fetch): Promise<boolean> {
  const res = await doFetch(`${env.url}/rest/v1/interviews?room=eq.${encodeURIComponent(room)}`, {
    method: "PATCH",
    headers: userHeaders(env, token, { prefer: "return=representation" }),
    body: JSON.stringify({ report, report_at: new Date().toISOString() }),
    signal: timeout(),
  });
  if (!res.ok) return false;
  return ((await res.json()) as unknown[]).length > 0;
}

export type DeleteResult = "deleted" | "not_found" | "unavailable";

/** Deletes an interview and its recording. Only the owner can do it; anyone else gets "not_found". */
export async function deleteInterview(env: SupabaseEnv, token: string, room: string, doFetch: F = fetch): Promise<DeleteResult> {
  const row = await getOwnedInterview(env, token, room, doFetch);
  if (!row) return "not_found";
  if (!env.serviceKey) return "unavailable"; // cannot remove the recording, so refuse rather than orphan it
  const key = env.serviceKey;
  const svc = {
    apikey: key,
    ...(key.startsWith("eyJ") ? { authorization: `Bearer ${key}` } : {}),
  };
  const rec = await doFetch(`${env.url}/rest/v1/coderoom_updates?room=eq.${encodeURIComponent(`coderoom-${room}`)}`, {
    method: "DELETE",
    headers: svc,
    signal: timeout(),
  });
  if (!rec.ok) return "unavailable";
  const del = await doFetch(`${env.url}/rest/v1/interviews?room=eq.${encodeURIComponent(room)}`, {
    method: "DELETE",
    headers: userHeaders(env, token),
    signal: timeout(),
  });
  return del.ok ? "deleted" : "unavailable";
}

const SHARE_RE = /^[a-f0-9]{32}$/;
export const isShareToken = (t: string) => SHARE_RE.test(t);

export interface SharedInterview {
  title: string;
  candidate: string | null;
  created_at: string;
  report: unknown;
  report_at: string | null;
  scorecard: unknown;
}

/** Public, read-only view of an interview by its share token. Service key, server side only. Never returns notes. */
export async function getSharedInterview(env: SupabaseEnv, token: string, doFetch: F = fetch): Promise<SharedInterview | null> {
  if (!env.serviceKey || !isShareToken(token)) return null;
  const key = env.serviceKey;
  const res = await doFetch(`${env.url}/rest/v1/interviews?share_token=eq.${token}&select=title,candidate,created_at,report,report_at,scorecard&limit=1`, {
    headers: { apikey: key, ...(key.startsWith("eyJ") ? { authorization: `Bearer ${key}` } : {}) },
    signal: timeout(),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`supabase share read ${res.status}`);
  const rows = (await res.json()) as SharedInterview[];
  return rows[0] ?? null;
}
