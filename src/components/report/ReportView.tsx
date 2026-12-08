import type { Report } from "@/server/report";

export function ReportView({ report: r }: { report: Report }) {
  const f = r.facts;
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-white">Session report</h2>
        <span className="rounded-full border border-line px-2 py-0.5 font-mono text-[11px] text-muted">
          {r.source === "heuristic" ? "rule-based" : `AI · ${r.source}`}
        </span>
      </div>
      {r.note && <p className="text-xs text-amber-300">{r.note}</p>}
      <dl className="grid grid-cols-2 gap-2 font-mono text-xs">
        {[
          ["Problem", f.problemTitle ?? "Free coding"],
          ["Solved", f.solved ? `Yes (min ${f.firstSolvedMinute})` : "No"],
          ["Duration", `${f.durationMin} min (${f.activeMin} active)`],
          ["Runs / submits", `${f.runs} / ${f.attempts.length}`],
          ["Large pastes", String(f.largeInserts)],
          ["Final = verified", f.finalCodeIsVerifiedSolution ? "Yes" : "No"],
        ].map(([k, v]) => (
          <div key={k} className="rounded-lg border border-line bg-surface/60 p-2">
            <dt className="text-subtle">{k}</dt>
            <dd className="mt-0.5 text-slate-200">{v}</dd>
          </div>
        ))}
      </dl>
      {f.unverifiedGradeClaims > 0 && (
        <p className="text-xs text-amber-300">{f.unverifiedGradeClaims} grade record(s) failed signature verification and were ignored.</p>
      )}
      <Section title="Summary">{r.summary}</Section>
      <Section title="Approach">{r.approach}</Section>
      <Section title="Complexity">{r.complexity}</Section>
      <Section title="Code quality">{r.codeQuality}</Section>
      <List title="Strengths" items={r.strengths} />
      <List title="Areas to probe" items={r.areasToProbe} />
      <p className="border-t border-line pt-3 text-xs text-subtle">{r.disclaimer}</p>
    </div>
  );
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) =>
  children ? (
    <div>
      <h3 className="mb-1 font-mono text-[11px] uppercase tracking-widest text-subtle">{title}</h3>
      <p>{children}</p>
    </div>
  ) : null;

const List = ({ title, items }: { title: string; items: string[] }) =>
  items.length ? (
    <div>
      <h3 className="mb-1 font-mono text-[11px] uppercase tracking-widest text-subtle">{title}</h3>
      <ul className="list-disc space-y-1 pl-5">
        {items.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ul>
    </div>
  ) : null;
