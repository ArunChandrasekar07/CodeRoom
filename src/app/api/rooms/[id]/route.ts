import { isValidRoomId } from "@/lib/room";
import { clientIp, rateLimit } from "@/server/ratelimit";
import { fail, handleError, json } from "@/server/http";
import { roomState } from "@/server/rooms";

export const runtime = "nodejs";

// Used by the home page to check a code before navigating. 30 lookups/min/IP to prevent code guessing.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const rl = rateLimit(`rooms:${clientIp(req)}`, 30, 60_000);
  if (!rl.ok) return fail(429, "Too many attempts. Wait a minute.", { "retry-after": String(rl.retryAfterSec) });
  const { id } = await params;
  if (!isValidRoomId(id)) return fail(404, "No interview found for this code.");
  try {
    const fresh = new URL(req.url).searchParams.get("fresh") === "1";
    const state = await roomState(id, undefined, fetch, fresh);
    if (state === "missing") return fail(404, "No interview found for this code.");
    if (state === "ended") return fail(410, "This interview has ended.");
    return json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
