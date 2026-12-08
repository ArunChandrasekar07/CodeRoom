"use client";

import { useEffect, useRef, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { CRITERIA, RECOMMENDATIONS, emptyScorecard, parseScorecard, type CriterionId, type RecommendationId, type Scorecard } from "@/lib/scorecard";

type Save = "idle" | "saving" | "saved" | "error";

/** Interviewer-only: details, private notes and a scorecard. Lives in the database under owner-only row security, never in the shared room. */
export function NotesPanel({ roomId, initial }: { roomId: string; initial: { title: string; candidate: string | null } | null }) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [candidate, setCandidate] = useState(initial?.candidate ?? "");
  const [notes, setNotes] = useState("");
  const [card, setCard] = useState<Scorecard>(emptyScorecard());
  const [loaded, setLoaded] = useState(false);
  const [save, setSave] = useState<Save>("idle");
  const dirty = useRef(false);

  useEffect(() => {
    const sb = getSupabase();
    if (!sb) return;
    let off = false;
    void sb
      .from("interviews")
      .select("title,candidate,notes,scorecard")
      .eq("room", roomId)
      .maybeSingle()
      .then(({ data }) => {
        if (off || !data) return;
        setTitle((data.title as string) ?? "");
        setCandidate((data.candidate as string | null) ?? "");
        setNotes((data.notes as string | null) ?? "");
        setCard(parseScorecard(data.scorecard));
        setLoaded(true);
      });
    return () => {
      off = true;
    };
  }, [roomId]);

  // Debounced autosave once something has been edited.
  useEffect(() => {
    if (!loaded || !dirty.current) return;
    const sb = getSupabase();
    if (!sb) return;
    setSave("saving");
    const t = setTimeout(async () => {
      const { error } = await sb
        .from("interviews")
        .update({ title: title.trim() || "Untitled interview", candidate: candidate.trim() || null, notes: notes || null, scorecard: card })
        .eq("room", roomId);
      setSave(error ? "error" : "saved");
    }, 800);
    return () => clearTimeout(t);
  }, [title, candidate, notes, card, loaded, roomId]);

  const touch = <T,>(set: (v: T) => void) => (v: T) => {
    dirty.current = true;
    set(v);
  };
  const rate = (id: CriterionId, n: number) =>
    touch(setCard)({ ...card, ratings: { ...card.ratings, [id]: card.ratings[id] === n ? undefined : n } as Scorecard["ratings"] });
  const recommend = (id: RecommendationId) => touch(setCard)({ ...card, recommendation: card.recommendation === id ? null : id });

  const input = "w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm text-white placeholder:text-subtle focus:border-brand/60 focus:outline-none focus:ring-2 focus:ring-brand/30";
  return (
    <div className="h-full space-y-5 overflow-auto p-5 text-sm text-slate-300">
      <p className="text-xs text-subtle">Private. Only you can see this. The candidate never receives it.</p>
      <div className="grid gap-2">
        <label className="font-mono text-[11px] uppercase tracking-widest text-subtle" htmlFor="n-title">Interview title</label>
        <input id="n-title" className={input} value={title} maxLength={120} onChange={(e) => touch(setTitle)(e.target.value)} />
        <label className="mt-1 font-mono text-[11px] uppercase tracking-widest text-subtle" htmlFor="n-cand">Candidate</label>
        <input id="n-cand" className={input} value={candidate} maxLength={80} placeholder="Name (optional)" onChange={(e) => touch(setCandidate)(e.target.value)} />
      </div>

      <div className="space-y-3">
        <h3 className="font-mono text-[11px] uppercase tracking-widest text-subtle">Scorecard</h3>
        {CRITERIA.map((c) => (
          <div key={c.id} className="flex items-center justify-between gap-3">
            <span>{c.label}</span>
            <div className="flex gap-1" role="radiogroup" aria-label={c.label}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={card.ratings[c.id] === n}
                  onClick={() => rate(c.id, n)}
                  className={`h-8 w-8 rounded-md border font-mono text-xs transition ${
                    (card.ratings[c.id] ?? 0) >= n ? "border-brand/60 bg-brand/20 text-white" : "border-line text-muted hover:text-white"
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
        ))}
        <div className="flex flex-wrap gap-1.5 pt-1" role="radiogroup" aria-label="Recommendation">
          {RECOMMENDATIONS.map((r) => (
            <button
              key={r.id}
              type="button"
              role="radio"
              aria-checked={card.recommendation === r.id}
              onClick={() => recommend(r.id)}
              className={`rounded-md border px-3 py-1.5 text-xs transition ${
                card.recommendation === r.id ? "border-brand/60 bg-brand/20 text-white" : "border-line text-muted hover:text-white"
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-2">
        <label className="font-mono text-[11px] uppercase tracking-widest text-subtle" htmlFor="n-notes">Notes</label>
        <textarea id="n-notes" className={`${input} h-40 resize-y`} value={notes} maxLength={10000} placeholder="What did you observe? Follow-ups to ask…" onChange={(e) => touch(setNotes)(e.target.value)} />
      </div>
      <p className="text-xs text-subtle" role="status">
        {!loaded ? "Loading…" : save === "saving" ? "Saving…" : save === "saved" ? "Saved" : save === "error" ? "Could not save. Check your connection." : "Changes save automatically."}
      </p>
    </div>
  );
}
