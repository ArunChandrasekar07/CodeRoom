import type { Problem } from "@/lib/problems";

const tone = { Easy: "text-accent border-accent/30 bg-accent/10", Medium: "text-amber-300 border-amber-300/30 bg-amber-300/10" };

export interface CustomProblem {
  title: string;
  statement: string;
  input: string;
  output: string;
  /** Set when the interviewer used the AI generator. */
  difficulty?: "Easy" | "Medium" | "Hard";
  constraints?: string[];
  examples?: { input: string; output: string }[];
  /** Sealed (encrypted) hidden tests. Opaque to everyone but the server. */
  suite?: string;
  tests?: number;
}

export function ProblemPanel({ problem, custom }: { problem: Problem | null; custom?: CustomProblem | null }) {
  if (!problem && custom) {
    return (
      <div className="space-y-5 p-5 text-sm leading-6 text-slate-300">
        <h2 className="text-lg font-semibold text-white">{custom.title}</h2>
        <p className="whitespace-pre-wrap">{custom.statement}</p>
        {custom.input && <Block title="Input">{custom.input}</Block>}
        {custom.output && <Block title="Output">{custom.output}</Block>}
        {custom.constraints && custom.constraints.length > 0 && (
          <div>
            <h3 className="mb-1.5 font-mono text-[11px] uppercase tracking-widest text-subtle">Constraints</h3>
            <ul className="list-disc space-y-1 pl-5 text-muted">
              {custom.constraints.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </div>
        )}
        {custom.examples?.map((ex, i) => (
          <div key={i}>
            <h3 className="mb-1.5 font-mono text-[11px] uppercase tracking-widest text-subtle">Example {i + 1}</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              <Code label="Input">{ex.input}</Code>
              <Code label="Output">{ex.output}</Code>
            </div>
          </div>
        ))}
        <p className="text-xs text-subtle">
          {custom.suite
            ? `AI-generated problem. Submit grades your code against ${custom.tests ?? "several"} hidden tests that were checked against a reference solution.`
            : "Custom problem from the interviewer. Run your code from the Console tab."}
        </p>
      </div>
    );
  }
  if (!problem) {
    return (
      <div className="p-5 text-sm leading-6 text-muted">
        <p className="font-medium text-white">Free-coding mode</p>
        <p className="mt-2">
          The interviewer can pick a problem in the toolbar to share a statement and enable hidden-test grading. Anyone in the room
          can run code with custom input from the Console tab.
        </p>
      </div>
    );
  }
  return (
    <div className="space-y-5 p-5 text-sm leading-6 text-slate-300">
      <div>
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold text-white">{problem.title}</h2>
          <span className={`rounded-full border px-2 py-0.5 font-mono text-[11px] ${tone[problem.difficulty]}`}>{problem.difficulty}</span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {problem.topics.map((t) => (
            <span key={t} className="rounded bg-elevated px-2 py-0.5 font-mono text-[11px] text-muted">
              {t}
            </span>
          ))}
        </div>
      </div>
      <p>{problem.statement}</p>
      <Block title="Input">{problem.input}</Block>
      <Block title="Output">{problem.output}</Block>
      <div>
        <h3 className="mb-1.5 font-mono text-[11px] uppercase tracking-widest text-subtle">Constraints</h3>
        <ul className="list-disc space-y-1 pl-5 text-muted">
          {problem.constraints.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </div>
      {problem.examples.map((ex, i) => (
        <div key={i}>
          <h3 className="mb-1.5 font-mono text-[11px] uppercase tracking-widest text-subtle">Example {i + 1}</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            <Code label="Input">{ex.input}</Code>
            <Code label="Output">{ex.output}</Code>
          </div>
          {ex.note && <p className="mt-1.5 text-xs text-muted">{ex.note}</p>}
        </div>
      ))}
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="mb-1.5 font-mono text-[11px] uppercase tracking-widest text-subtle">{title}</h3>
      <p className="text-muted">{children}</p>
    </div>
  );
}

function Code({ label, children }: { label: string; children: string }) {
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-bg">
      <div className="border-b border-line px-3 py-1 font-mono text-[10px] uppercase tracking-widest text-subtle">{label}</div>
      <pre className="overflow-x-auto p-3 font-mono text-xs text-slate-200">{children}</pre>
    </div>
  );
}
