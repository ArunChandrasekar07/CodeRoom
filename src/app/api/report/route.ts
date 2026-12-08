import { isValidRoomId } from "@/lib/room";
import { analyze, generateReport, type RawUpdate, type Report } from "@/server/report";
import { clientIp, rateLimit } from "@/server/ratelimit";
import { fail, handleError, json, readJson } from "@/server/http";
import { bearerToken, saveReport, supabaseEnv } from "@/server/supabase-rest";
import { gateEnabled } from "@/server/rooms";

export const runtime = "nodejs";
export const maxDuration = 60;

const cache = new Map<string, { at: number; report: Report }>();
const TTL_MS = 10 * 60_000;

function syncHttpUrl(): string | null {
  const explicit = process.env.SYNC_HTTP_URL;
  if (explicit) return explicit.replace(/\/$/, "");
  const ws = process.env.NEXT_PUBLIC_SYNC_URL || "ws://localhost:1234";
  return ws.replace(/^ws(s?):\/\//, "http$1://").replace(/\/$/, "");
}

export async function POST(req: Request) {
  const rl = rateLimit(`report:${clientIp(req)}`, 6, 10 * 60_000);
  if (!rl.ok) return fail(429, "Too many report requests. Try again later.", { "retry-after": String(rl.retryAfterSec) });

  const body = await readJson(req, 2_000);
  const roomId = body?.roomId;
  if (typeof roomId !== "string" || !isValidRoomId(roomId)) return fail(400, "Invalid room.");

  const token = bearerToken(req);
  if (gateEnabled() && !token) return fail(401, "Sign in as the interviewer to generate this report.");

  try {
    let res: Response;
    try {
      res = await fetch(`${syncHttpUrl()}/replay/${roomId}`, { signal: AbortSignal.timeout(20_000), cache: "no-store", headers: token ? { authorization: `Bearer ${token}` } : {} });
    } catch {
      return fail(503, "The recording service is unreachable right now.");
    }
    if (res.status === 401 || res.status === 403) return fail(403, "Only the interviewer who created this interview can generate its report.");
    if (res.status === 404) return fail(404, "No recording was found for this room.");
    if (!res.ok) return fail(502, "Could not load the recording.");

    const data = (await res.json()) as { updates?: RawUpdate[]; truncated?: boolean };
    const updates = (data.updates ?? []).filter((u) => typeof u?.t === "number" && typeof u?.u === "string");
    if (updates.length === 0) return fail(404, "This recording is empty.");
    if (updates.length > 300_000) return fail(413, "This recording is too large to analyze.");

    const key = `${roomId}:${updates.length}:${updates[updates.length - 1].t}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < TTL_MS) return json({ report: hit.report, cached: true, saved: await persist(req, roomId, hit.report) });

    const report = await generateReport(analyze(roomId, updates, !!data.truncated));
    cache.set(key, { at: Date.now(), report });
    if (cache.size > 100) cache.delete(cache.keys().next().value as string);
    return json({ report, cached: false, saved: await persist(req, roomId, report) });
  } catch (err) {
    return handleError(err);
  }
}

/** If the caller is the signed-in owner of this room's interview, store the report with it. */
async function persist(req: Request, roomId: string, report: Report): Promise<boolean> {
  const env = supabaseEnv();
  const token = bearerToken(req);
  if (!env || !token) return false;
  try {
    return await saveReport(env, token, roomId, report);
  } catch {
    return false;
  }
}
