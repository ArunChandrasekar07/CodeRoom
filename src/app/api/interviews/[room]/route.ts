import { isValidRoomId } from "@/lib/room";
import { bearerToken, deleteInterview, supabaseEnv } from "@/server/supabase-rest";
import { clientIp, rateLimit } from "@/server/ratelimit";
import { fail, handleError, json } from "@/server/http";

export const runtime = "nodejs";

/** Delete an interview you own, together with its recording. */
export async function DELETE(req: Request, { params }: { params: Promise<{ room: string }> }) {
  const { room } = await params;
  if (!isValidRoomId(room)) return fail(400, "Invalid room.");
  const env = supabaseEnv();
  if (!env) return fail(503, "Accounts are not configured on this deployment.");
  const token = bearerToken(req);
  if (!token) return fail(401, "Sign in first.");
  const rl = rateLimit(`del:${clientIp(req)}`, 30, 10 * 60_000);
  if (!rl.ok) return fail(429, "Too many requests.", { "retry-after": String(rl.retryAfterSec) });
  try {
    const result = await deleteInterview(env, token, room);
    if (result === "deleted") return json({ ok: true });
    if (result === "not_found") return fail(404, "Interview not found.");
    return fail(503, "Could not delete the recording. Check SUPABASE_SERVICE_KEY on the web app.");
  } catch (err) {
    return handleError(err);
  }
}
