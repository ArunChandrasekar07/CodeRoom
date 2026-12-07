// Pure judging logic. No imports, so it can be unit-tested directly by Node.

export interface CaseResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  signal: string | null;
  timedOut: boolean;
  truncated: boolean;
  timeMs: number;
}

export type CaseVerdict = "AC" | "WA" | "TLE" | "RE" | "OLE" | "SKIP";
export type Verdict = "AC" | "WA" | "TLE" | "RE" | "OLE" | "CE";

export interface GradeCase {
  name: string;
  verdict: CaseVerdict;
  timeMs: number | null;
}

export interface Grade {
  verdict: Verdict;
  passed: number;
  total: number;
  maxTimeMs: number;
  cases: GradeCase[];
  compileError?: string;
}

/** Trailing spaces and trailing blank lines are ignored; everything else must match exactly. */
export function normalizeOutput(s: string): string {
  const lines = s.replace(/\r\n/g, "\n").split("\n").map((l) => l.replace(/[ \t\r]+$/, ""));
  while (lines.length && lines[lines.length - 1] === "") lines.pop();
  return lines.join("\n");
}

export function judgeCase(r: CaseResult | undefined, expected: string): CaseVerdict {
  if (!r) return "SKIP";
  if (r.timedOut) return "TLE";
  if (r.truncated) return "OLE";
  if (r.exitCode !== 0 || r.signal) return "RE";
  return normalizeOutput(r.stdout) === normalizeOutput(expected) ? "AC" : "WA";
}

/** Removes server temp paths from compiler/runtime messages before they reach a browser. */
export function scrubPaths(text: string): string {
  return text.replace(/(?:\/[\w.\-]+)*\/coderoom-[A-Za-z0-9]+\/?/g, "").replace(/\/tmp\/[\w.\-/]*/g, "");
}

export function buildGrade(
  names: string[],
  expected: string[],
  compile: { ok: boolean; stderr: string; timedOut: boolean } | null,
  results: CaseResult[]
): Grade {
  const total = names.length;
  if (compile && !compile.ok) {
    return {
      verdict: "CE",
      passed: 0,
      total,
      maxTimeMs: 0,
      cases: names.map((name) => ({ name, verdict: "SKIP", timeMs: null })),
      compileError: compile.timedOut ? "Compilation timed out." : scrubPaths(compile.stderr).slice(0, 4000),
    };
  }

  const cases: GradeCase[] = names.map((name, i) => {
    const verdict = judgeCase(results[i], expected[i]);
    return { name, verdict, timeMs: results[i] ? results[i].timeMs : null };
  });
  const passed = cases.filter((c) => c.verdict === "AC").length;
  const firstBad = cases.find((c) => c.verdict !== "AC" && c.verdict !== "SKIP");
  return {
    verdict: passed === total ? "AC" : ((firstBad?.verdict ?? "WA") as Verdict),
    passed,
    total,
    maxTimeMs: Math.max(0, ...cases.map((c) => c.timeMs ?? 0)),
    cases,
  };
}
