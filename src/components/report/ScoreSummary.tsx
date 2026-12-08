import { CRITERIA, RECOMMENDATIONS, hasScores, type Scorecard } from "@/lib/scorecard";

export function ScoreSummary({ card }: { card: Scorecard }) {
  if (!hasScores(card)) return null;
  const rec = RECOMMENDATIONS.find((r) => r.id === card.recommendation);
  return (
    <div className="space-y-3 rounded-lg border border-line bg-surface/60 p-3">
      <div className="flex items-center justify-between">
        <h3 className="font-mono text-[11px] uppercase tracking-widest text-subtle">Interviewer scorecard</h3>
        {rec && <span className="rounded-full border border-brand/40 px-2 py-0.5 text-[11px] text-brand">{rec.label}</span>}
      </div>
      <dl className="space-y-1.5 text-xs">
        {CRITERIA.filter((c) => card.ratings[c.id]).map((c) => (
          <div key={c.id} className="flex items-center justify-between gap-3">
            <dt className="text-muted">{c.label}</dt>
            <dd className="font-mono text-slate-200" aria-label={`${card.ratings[c.id]} out of 5`}>
              {"●".repeat(card.ratings[c.id] ?? 0)}
              <span className="text-line">{"●".repeat(5 - (card.ratings[c.id] ?? 0))}</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
