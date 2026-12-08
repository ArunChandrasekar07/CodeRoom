import { isLanguageId } from "@/lib/languages";
import { isValidRoomId } from "@/lib/room";
import { execute } from "@/server/runner-client";
import { scrubPaths } from "@/server/judge";
import { clientIp, rateLimit } from "@/server/ratelimit";
import { fail, handleError, json, readJson } from "@/server/http";
import { gateEnabled, roomOpen } from "@/server/rooms";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_CODE = 64 * 1024;
const MAX_STDIN = 64 * 1024;

export async function POST(req: Request) {
  const rl = rateLimit(`run:${clientIp(req)}`, 20, 60_000);
  if (!rl.ok) return fail(429, "Too many runs. Wait a moment.", { "retry-after": String(rl.retryAfterSec) });

  const body = await readJson(req);
  if (!body) return fail(400, "Invalid request body.");
  const { language, code, stdin = "", roomId } = body;
  if (!isLanguageId(language)) return fail(400, "Unsupported language.");
  if (typeof code !== "string" || code.length === 0 || code.length > MAX_CODE) return fail(400, "Code must be 1 to 65,536 characters.");
  if (typeof stdin !== "string" || stdin.length > MAX_STDIN) return fail(400, "Input is too large.");
  if (roomId !== undefined && (typeof roomId !== "string" || !isValidRoomId(roomId))) return fail(400, "Invalid room.");

  try {
    if (gateEnabled()) {
      if (typeof roomId !== "string") return fail(400, "A room is required.");
      if (!(await roomOpen(roomId))) return fail(404, "This interview is not open (it does not exist or has ended).");
    }
    const { compile, results } = await execute(language, code, [stdin]);
    if (compile && !compile.ok) {
      return json({
        compile: { ok: false, message: compile.timedOut ? "Compilation timed out." : scrubPaths(compile.stderr).slice(0, 4000) },
        result: null,
      });
    }
    const r = results[0];
    return json({
      compile: compile ? { ok: true } : null,
      result: {
        stdout: r.stdout,
        stderr: scrubPaths(r.stderr),
        exitCode: r.exitCode,
        timedOut: r.timedOut,
        truncated: r.truncated,
        timeMs: r.timeMs,
      },
    });
  } catch (err) {
    return handleError(err);
  }
}
