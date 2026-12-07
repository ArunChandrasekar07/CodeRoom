import type { CaseResult } from "./judge";

export class RunnerError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "RunnerError";
    this.status = status;
  }
}

export interface ExecuteResponse {
  compile: { ok: boolean; stderr: string; timedOut: boolean } | null;
  results: CaseResult[];
}

/** Calls the runner service. The secret never leaves the server. */
export async function execute(language: string, code: string, inputs: string[]): Promise<ExecuteResponse> {
  const url = process.env.RUNNER_URL;
  const secret = process.env.RUNNER_SECRET;
  if (!url || !secret) {
    throw new RunnerError(503, "Code execution is not configured on this deployment.");
  }

  let res: Response;
  try {
    res = await fetch(`${url.replace(/\/$/, "")}/execute`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${secret}` },
      body: JSON.stringify({ language, code, inputs }),
      signal: AbortSignal.timeout(100_000),
      cache: "no-store",
    });
  } catch {
    throw new RunnerError(503, "The code runner is unreachable right now.");
  }

  if (res.status === 429) throw new RunnerError(429, "The runner is busy. Try again in a few seconds.");
  if (res.status === 400 || res.status === 413) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new RunnerError(400, body.error || "The runner rejected this request.");
  }
  if (!res.ok) throw new RunnerError(502, "The code runner failed. Try again.");
  return (await res.json()) as ExecuteResponse;
}
