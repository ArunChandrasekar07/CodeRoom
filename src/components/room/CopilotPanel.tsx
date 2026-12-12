"use client";

import { useRef, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";

interface Suggestion {
  observations: string[];
  questions: { q: string; why: string }[];
  generatedAt: number;
}

export interface CopilotContext {
  code: string;
  language: string;
  problemTitle?: string;
  problemStatement?: string;
}

/** Private to the interviewer. Nothing here is written to the shared room, so the candidate never sees it. */
export function CopilotPanel({ roomId, getContext, onSend, sentQ }: { roomId: string; getContext: () => CopilotContext; onSend?: (q: string) => void; sentQ?: string | null }) {
  const { token } = useAuth();
  const [data, setData] = useState<Suggestion | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const lastAt = useRef(0);

  const ask = async () => {
    if (busy || Date.now() - lastAt.current < 3000) return;
    lastAt.current = Date.now();
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch("/api/copilot", {
        method: "POST",
        headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ roomId, ...getContext() }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Request failed (${res.status}).`);
      setData(j.copilot as Suggestion);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const copy = async (i: number, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(i);
      setTimeout(() => setCopied(null), 1500);
    } catch {}
  };

  return (
    <div className="h-full space-y-4 overflow-auto p-4 text-sm text-slate-300">
      <div>
        <p className="font-medium text-white">AI copilot</p>
        <p className="mt-1 text-xs text-muted">Reads the candidate&apos;s current code and suggests what to ask next. Only you can see this.</p>
      </div>
      <button type="button" onClick={ask} disabled={busy} className="btn-primary w-full text-xs">
        {busy ? "Reading the code…" : data ? "Refresh suggestions" : "Suggest follow-up questions"}
      </button>
      {err && <p className="rounded-lg border border-red-400/30 bg-red-400/10 p-3 text-xs text-red-200" role="alert">{err}</p>}
      {data && (
        <>
          {data.observations.length > 0 && (
            <div>
              <h3 className="mb-1.5 font-mono text-[11px] uppercase tracking-widest text-subtle">What the code shows</h3>
              <ul className="list-disc space-y-1 pl-5 text-muted">
                {data.observations.map((o, i) => (
                  <li key={i}>{o}</li>
                ))}
              </ul>
            </div>
          )}
          {data.questions.length > 0 && (
            <div>
              <h3 className="mb-1.5 font-mono text-[11px] uppercase tracking-widest text-subtle">Ask next</h3>
              <ol className="space-y-2">
                {data.questions.map((q, i) => (
                  <li key={i} className="rounded-lg border border-line bg-bg p-3">
                    <p className="text-slate-100">{q.q}</p>
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <span className="text-xs text-subtle">{q.why}</span>
                      <span className="flex shrink-0 items-center gap-3">
                        <button type="button" onClick={() => copy(i, q.q)} className="text-xs text-muted hover:underline">
                          {copied === i ? "Copied" : "Copy"}
                        </button>
                        {onSend && (
                          <button type="button" onClick={() => onSend(q.q)} disabled={sentQ === q.q} className="text-xs text-brand-soft hover:underline disabled:cursor-default disabled:text-accent disabled:no-underline">
                            {sentQ === q.q ? "Sent ✓" : "Send to candidate"}
                          </button>
                        )}
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          )}
          <p className="text-[11px] text-subtle">AI suggestions can be wrong. Use your judgement.</p>
        </>
      )}
    </div>
  );
}
