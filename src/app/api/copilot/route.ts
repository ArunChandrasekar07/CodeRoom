import { isValidRoomId } from "@/lib/room";
import { isLanguageId } from "@/lib/languages";
import { clientIp, rateLimit } from "@/server/ratelimit";
import { fail, handleError, json, readJson } from "@/server/http";
import { bearerToken, getOwnedInterview, supabaseEnv } from "@/server/supabase-rest";
import { gateEnabled } from "@/server/rooms";
import { generateCopilot } from "@/server/copilot";
import { hasProvider, LlmError } from "@/server/llm";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const rl = rateLimit(`copilot:${clientIp(req)}`, 20, 10 * 60_000);
  if (!rl.ok) return fail(429, "Too many requests. Try again in a few minutes.", { "retry-after": String(rl.retryAfterSec) });

  const body = await readJson(req, 20_000);
  const roomId = body?.roomId;
  const code = body?.code;
  if (typeof roomId !== "string" || !isValidRoomId(roomId)) return fail(400, "Invalid room.");
  if (typeof code !== "string") return fail(400, "Missing code.");
  const language = isLanguageId(body?.language) ? (body!.language as string) : "javascript";
  if (!hasProvider()) return fail(503, "AI is not configured on this deployment (no GEMINI_API_KEY, GROQ_API_KEY or OPENROUTER_API_KEY).");

  try {
    if (gateEnabled()) {
      const token = bearerToken(req);
      const env = supabaseEnv();
      if (!token || !env) return fail(401, "Sign in as the interviewer to use the copilot.");
      if (!(await getOwnedInterview(env, token, roomId))) return fail(403, "Only the interviewer can use the copilot.");
    }
    const copilot = await generateCopilot({
      code,
      language,
      problemTitle: typeof body?.problemTitle === "string" ? body.problemTitle : undefined,
      problemStatement: typeof body?.problemStatement === "string" ? body.problemStatement : undefined,
    });
    return json({ copilot });
  } catch (err) {
    if (err instanceof LlmError) return fail(502, `The AI provider failed: ${err.message}`);
    return handleError(err);
  }
}
