import { RunnerError } from "./runner-client";
import { RoomConfigError } from "./rooms";

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...headers },
  });

export const fail = (status: number, error: string, headers?: Record<string, string>) => json({ error }, status, headers);

export function handleError(err: unknown) {
  if (err instanceof RunnerError) {
    return fail(err.status, err.message, err.status === 429 ? { "retry-after": "3" } : undefined);
  }
  if (err instanceof RoomConfigError) {
    console.error("[api] config error:", err.message);
    return fail(503, err.message);
  }
  console.error("[api] unexpected error:", err);
  return fail(500, "Something went wrong on the server.");
}

export async function readJson(req: Request, maxBytes = 200_000): Promise<Record<string, unknown> | null> {
  const text = await req.text();
  if (text.length > maxBytes) return null;
  try {
    const v = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
