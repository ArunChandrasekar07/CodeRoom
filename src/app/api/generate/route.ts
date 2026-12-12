import { isValidRoomId } from "@/lib/room";
import { clientIp, rateLimit } from "@/server/ratelimit";
import { fail, handleError, json, readJson } from "@/server/http";
import { bearerToken, getOwnedInterview, supabaseEnv } from "@/server/supabase-rest";
import { gateEnabled } from "@/server/rooms";
import { execute } from "@/server/runner-client";
import { DIFFICULTIES, GenError, generateProblem, sealSuite, type Difficulty } from "@/server/generate";
import { hasProvider, LlmError } from "@/server/llm";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(req: Request) {
  const rl = rateLimit(`generate:${clientIp(req)}`, 6, 10 * 60_000);
  if (!rl.ok) return fail(429, "Too many generation requests. Try again in a few minutes.", { "retry-after": String(rl.retryAfterSec) });

  const body = await readJson(req, 4_000);
  const roomId = body?.roomId;
  const topic = typeof body?.topic === "string" ? body.topic.trim().slice(0, 300) : "";
  const difficulty = (DIFFICULTIES as readonly unknown[]).includes(body?.difficulty) ? (body!.difficulty as Difficulty) : "Medium";
  const minutes = typeof body?.minutes === "number" && body.minutes > 0 && body.minutes <= 240 ? Math.round(body.minutes) : null;
  if (typeof roomId !== "string" || !isValidRoomId(roomId)) return fail(400, "Invalid room.");
  if (topic.length < 3) return fail(400, "Describe the problem you want, for example: sliding window, medium.");
  if (!hasProvider()) return fail(503, "AI is not configured on this deployment (no GEMINI_API_KEY, GROQ_API_KEY or OPENROUTER_API_KEY).");

  try {
    if (gateEnabled()) {
      const token = bearerToken(req);
      const env = supabaseEnv();
      if (!token || !env) return fail(401, "Sign in as the interviewer to generate a problem.");
      if (!(await getOwnedInterview(env, token, roomId))) return fail(403, "Only the interviewer who created this interview can generate problems.");
    }
    const out = await generateProblem(topic, difficulty, minutes, execute);
    return json({
      problem: { ...out.problem, difficulty, suite: sealSuite(roomId, out.cases), tests: out.cases.length },
      attempts: out.attempts,
      droppedTests: out.droppedTests,
    });
  } catch (err) {
    if (err instanceof GenError) return fail(422, err.message);
    if (err instanceof LlmError) return fail(502, `The AI provider failed: ${err.message}`);
    return handleError(err);
  }
}
