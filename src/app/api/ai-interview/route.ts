import { isValidRoomId } from "@/lib/room";
import { isLanguageId } from "@/lib/languages";
import { clientIp, rateLimit } from "@/server/ratelimit";
import { fail, handleError, json, readJson } from "@/server/http";
import { gateEnabled, roomState } from "@/server/rooms";
import { generateTurn, type Turn } from "@/server/aiinterview";
import { hasProvider, LlmError } from "@/server/llm";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_TURNS_CAP = 15;

// The candidate has no account, so this route is open to anyone who holds a live room code.
// It is bounded per room and per address so a leaked code cannot be used as a free AI proxy.
export async function POST(req: Request) {
  const body = await readJson(req, 30_000);
  const roomId = body?.roomId;
  if (typeof roomId !== "string" || !isValidRoomId(roomId)) return fail(400, "Invalid room.");

  const byIp = rateLimit(`aiint-ip:${clientIp(req)}`, 80, 10 * 60_000);
  const byRoom = rateLimit(`aiint-room:${roomId}`, 70, 60 * 60_000);
  if (!byIp.ok || !byRoom.ok) return fail(429, "The AI interviewer is catching its breath. Try again in a minute.", { "retry-after": String(Math.max(byIp.retryAfterSec ?? 0, byRoom.retryAfterSec ?? 0) || 30) });

  const text = typeof body?.text === "string" ? body.text.slice(0, 600) : "";
  const code = typeof body?.code === "string" ? body.code : "";
  const turn = Number.isInteger(body?.turn) ? Math.min(Math.max(body!.turn as number, 0), 40) : 0;
  const maxTurns = Number.isInteger(body?.maxTurns) ? Math.min(Math.max(body!.maxTurns as number, 3), MAX_TURNS_CAP) : 8;
  const history: Turn[] = (Array.isArray(body?.history) ? body!.history : [])
    .slice(-14)
    .filter((t: unknown): t is Turn => !!t && typeof (t as Turn).text === "string" && ((t as Turn).role === "ai" || (t as Turn).role === "candidate"))
    .map((t: Turn) => ({ role: t.role, text: t.text.slice(0, 400) }));
  if (!hasProvider()) return fail(503, "AI is not configured on this deployment (no GEMINI_API_KEY, GROQ_API_KEY or OPENROUTER_API_KEY).");

  try {
    if (gateEnabled()) {
      const st = await roomState(roomId);
      if (st === "missing") return fail(404, "This room does not exist.");
      if (st === "ended") return fail(410, "This interview has ended.");
    }
    const out = await generateTurn({
      history,
      text,
      code,
      language: isLanguageId(body?.language) ? (body!.language as string) : "javascript",
      problemTitle: typeof body?.problemTitle === "string" ? body.problemTitle : undefined,
      problemStatement: typeof body?.problemStatement === "string" ? body.problemStatement : undefined,
      focus: typeof body?.focus === "string" ? body.focus : undefined,
      turn,
      maxTurns,
    });
    return json(out);
  } catch (err) {
    if (err instanceof LlmError) return fail(502, `The AI provider failed: ${err.message}`);
    return handleError(err);
  }
}
