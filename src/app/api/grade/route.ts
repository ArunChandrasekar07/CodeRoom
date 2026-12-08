import { isLanguageId } from "@/lib/languages";
import { getProblem } from "@/lib/problems";
import { isValidRoomId } from "@/lib/room";
import { gradeSubmission, hasTests } from "@/server/grader";
import { clientIp, rateLimit } from "@/server/ratelimit";
import { hashCode, signGrade } from "@/server/signing";
import { gateEnabled, roomOpen } from "@/server/rooms";
import { fail, handleError, json, readJson } from "@/server/http";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const rl = rateLimit(`grade:${clientIp(req)}`, 8, 60_000);
  if (!rl.ok) return fail(429, "Too many submissions. Wait a moment.", { "retry-after": String(rl.retryAfterSec) });

  const body = await readJson(req);
  if (!body) return fail(400, "Invalid request body.");
  const { problemId, language, code, roomId } = body;
  const problem = getProblem(problemId);
  if (!problem || !hasTests(problem.id)) return fail(400, "Unknown problem.");
  if (!isLanguageId(language)) return fail(400, "Unsupported language.");
  if (typeof code !== "string" || code.length === 0 || code.length > 64 * 1024) return fail(400, "Code must be 1 to 65,536 characters.");
  if (typeof roomId !== "string" || !isValidRoomId(roomId)) return fail(400, "Invalid room.");

  try {
    if (gateEnabled() && !(await roomOpen(roomId))) return fail(404, "This interview is not open (it does not exist or has ended).");
    const grade = await gradeSubmission(problem.id, language, code);
    const ts = Date.now();
    const codeHash = hashCode(code);
    const sig = signGrade({
      roomId,
      problemId: problem.id,
      language,
      codeHash,
      verdict: grade.verdict,
      passed: grade.passed,
      total: grade.total,
      ts,
    });
    return json({ grade, proof: { ts, codeHash, sig } });
  } catch (err) {
    return handleError(err);
  }
}
