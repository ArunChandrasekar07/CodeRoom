import type { SharedGrade, SharedRun } from "@/lib/shared";
import type { CaseVerdict, Verdict } from "@/server/judge";

export const VERDICT_LABEL: Record<Verdict | CaseVerdict, string> = {
  AC: "Accepted",
  WA: "Wrong answer",
  TLE: "Time limit exceeded",
  RE: "Runtime error",
  OLE: "Output limit exceeded",
  CE: "Compile error",
  SKIP: "Not run",
};

export const verdictTone = (v: Verdict | CaseVerdict) =>
  v === "AC" ? "text-accent" : v === "TLE" || v === "OLE" ? "text-amber-300" : v === "SKIP" ? "text-subtle" : "text-rose-400";

const ago = (t: number) => {
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  return s < 5 ? "just now" : s < 60 ? `${s}s ago` : `${Math.round(s / 60)}m ago`;
};

export function ConsolePanel({
  run,
  stdin,
  onStdin,
  running,
}: {
  run: SharedRun | null;
  stdin: string;
  onStdin: (v: string) => void;
  running: boolean;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-line p-3">
        <label htmlFor="stdin" className="mb-1.5 block font-mono text-[11px] uppercase tracking-widest text-subtle">
          Input (stdin)
        </label>
        <textarea
          id="stdin"
          value={stdin}
          onChange={(e) => onStdin(e.target.value)}
          rows={3}
          spellCheck={false}
          placeholder="Optional. Passed to your program's standard input."
          className="w-full resize-y rounded-md border border-line bg-bg p-2 font-mono text-xs text-slate-200 placeholder:text-subtle focus:border-brand/60 focus:outline-none"
        />
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-4 font-mono text-[13px] leading-6" aria-live="polite">
        {running && <p className="text-brand-soft">Running…</p>}
        {!run && !running && <p className="text-subtle">Press Run (Ctrl/Cmd + Enter). Output is shared with everyone in the room.</p>}
        {run && (
          <>
            <p className="mb-2 text-[11px] text-subtle">
              {run.by} · {ago(run.at)}
              {typeof run.timeMs === "number" && ` · ${run.timeMs} ms`}
              {run.inBrowser && " · ran in your browser (runner not configured)"}
            </p>
            {run.error && <p className="text-rose-400">{run.error}</p>}
            {run.compileError && (
              <>
                <p className="mb-1 text-rose-400">Compile error</p>
                <pre className="whitespace-pre-wrap text-rose-300">{run.compileError}</pre>
              </>
            )}
            {run.stdout && <pre className="whitespace-pre-wrap text-slate-200">{run.stdout}</pre>}
            {run.stderr && <pre className="whitespace-pre-wrap text-rose-400">{run.stderr}</pre>}
            {run.timedOut && <p className="mt-2 text-amber-300">Stopped: time limit exceeded.</p>}
            {run.truncated && <p className="mt-2 text-amber-300">Stopped: output limit exceeded.</p>}
            {!run.error && !run.compileError && !run.timedOut && !run.truncated && typeof run.exitCode === "number" && run.exitCode !== 0 && (
              <p className="mt-2 text-rose-400">Exited with code {run.exitCode}.</p>
            )}
            {!run.error && !run.compileError && !run.stdout && !run.stderr && !run.timedOut && run.exitCode === 0 && (
              <p className="text-subtle">(no output)</p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export function TestsPanel({ result, grading }: { result: SharedGrade | null; grading: boolean }) {
  return (
    <div className="h-full overflow-auto p-4 text-sm" aria-live="polite">
      {grading && <p className="font-mono text-brand-soft">Grading against hidden tests…</p>}
      {!result && !grading && (
        <p className="leading-6 text-muted">Press Submit to grade the current code against hidden tests. Results are shared with the room.</p>
      )}
      {result?.error && <p className="text-rose-400">{result.error}</p>}
      {result?.grade && (
        <div className="space-y-4">
          <div>
            <p className={`text-xl font-semibold ${verdictTone(result.grade.verdict)}`}>{VERDICT_LABEL[result.grade.verdict]}</p>
            <p className="mt-1 font-mono text-xs text-muted">
              {result.grade.passed}/{result.grade.total} tests passed · slowest {result.grade.maxTimeMs} ms · {result.by} · {ago(result.at)}
            </p>
          </div>
          {result.grade.compileError && (
            <pre className="overflow-x-auto whitespace-pre-wrap rounded-lg border border-line bg-bg p-3 font-mono text-xs text-rose-300">
              {result.grade.compileError}
            </pre>
          )}
          <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line">
            {result.grade.cases.map((c, i) => (
              <li key={i} className="flex items-center justify-between gap-3 bg-surface/50 px-3 py-2">
                <span className="truncate text-slate-300">
                  <span className="mr-2 font-mono text-xs text-subtle">#{i + 1}</span>
                  {c.name}
                </span>
                <span className={`shrink-0 font-mono text-xs ${verdictTone(c.verdict)}`}>
                  {c.verdict}
                  {c.timeMs !== null && c.verdict !== "SKIP" && <span className="ml-2 text-subtle">{c.timeMs} ms</span>}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-subtle">Hidden test inputs and expected outputs are never shown.</p>
        </div>
      )}
    </div>
  );
}
