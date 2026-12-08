"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Editor from "@monaco-editor/react";
import * as Y from "yjs";
import { ArrowLeft, Pause, Play, Sparkles } from "lucide-react";
import { Logo } from "@/components/Logo";
import { useAuth } from "@/components/auth/AuthProvider";
import { getSupabase } from "@/lib/supabase";
import { EDITOR_FONT, defineTheme, setupMonaco } from "@/components/monaco";
import { getLanguage } from "@/lib/languages";
import type { Report } from "@/server/report";

setupMonaco();

const SYNC_HTTP =
  process.env.NEXT_PUBLIC_SYNC_HTTP_URL || (process.env.NEXT_PUBLIC_SYNC_URL || "ws://localhost:1234").replace(/^ws(s?):\/\//, "http$1://");

interface Rec {
  t: number;
  bytes: Uint8Array;
}
interface Marker {
  t: number;
  label: string;
  tone: "ok" | "bad" | "info";
}

const b64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const fmt = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export function ReplayView({ roomId }: { roomId: string }) {
  const [recs, setRecs] = useState<Rec[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [pos, setPos] = useState(0); // ms from start
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(8);
  const [report, setReport] = useState<Report | null>(null);
  const [reporting, setReporting] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const { token, user, loading: authLoading, enabled: authEnabled } = useAuth();
  const [saved, setSaved] = useState<{ title: string; at: string | null; ended: boolean } | null>(null);

  // If the signed-in user owns this interview, show its title and any report saved earlier.
  useEffect(() => {
    const sb = getSupabase();
    if (!sb || !user) return;
    let off = false;
    sb.from("interviews")
      .select("title,report,report_at,ended_at")
      .eq("room", roomId)
      .maybeSingle()
      .then(({ data }) => {
        if (off || !data) return;
        setSaved({ title: data.title as string, at: (data.report_at as string | null) ?? null, ended: Boolean(data.ended_at) });
        if (data.report) setReport(data.report as Report);
      });
    return () => {
      off = true;
    };
  }, [user, roomId]);

  useEffect(() => {
    if (authEnabled && authLoading) return;
    let off = false;
    (async () => {
      try {
        const res = await fetch(`${SYNC_HTTP}/replay/${roomId}`, { cache: "no-store", headers: token ? { authorization: `Bearer ${token}` } : {} });
        if (res.status === 401) throw new Error("Sign in as the interviewer to view this replay.");
        if (res.status === 403) throw new Error("Only the interviewer who created this interview can view its replay.");
        if (res.status === 404) throw new Error("No recording exists for this room yet. Code something in it first.");
        if (!res.ok) throw new Error(`Could not load the recording (${res.status}).`);
        const data = (await res.json()) as { updates: { t: number; u: string }[]; truncated?: boolean };
        if (off) return;
        setRecs(data.updates.map((u) => ({ t: u.t, bytes: b64(u.u) })));
        setTruncated(!!data.truncated);
      } catch (e) {
        if (!off) setError(e instanceof Error ? e.message : "Could not reach the recording service.");
      }
    })();
    return () => {
      off = true;
    };
  }, [roomId, token, authEnabled, authLoading]);

  const start = recs?.[0]?.t ?? 0;
  const duration = recs && recs.length ? Math.max(1, recs[recs.length - 1].t - start) : 1;

  // Final-state pass: gives us the event markers and the language/problem for display.
  const final = useMemo(() => {
    if (!recs) return null;
    const doc = new Y.Doc();
    recs.forEach((r) => {
      try {
        Y.applyUpdate(doc, r.bytes);
      } catch {}
    });
    const evs = (doc.getArray("events").toJSON() as Record<string, unknown>[]).filter((e) => e && typeof e.t === "number");
    const markers: Marker[] = [];
    for (const e of evs) {
      const t = e.t as number;
      if (e.type === "run") markers.push({ t, label: `Run · exit ${e.exitCode}`, tone: e.exitCode === 0 && !e.timedOut ? "info" : "bad" });
      else if (e.type === "grade") markers.push({ t, label: `Submit · ${e.verdict} ${e.passed}/${e.total}`, tone: e.verdict === "AC" ? "ok" : "bad" });
    }
    const language = String(doc.getMap("meta").get("language") ?? "javascript");
    doc.destroy();
    return { markers, language };
  }, [recs]);

  // Incremental playback state: apply forward, rebuild when scrubbing backwards.
  const state = useRef<{ doc: Y.Doc; applied: number } | null>(null);
  const [text, setText] = useState("");
  const seek = useCallback(
    (ms: number) => {
      if (!recs) return;
      const target = start + ms;
      let n = 0;
      while (n < recs.length && recs[n].t <= target) n++;
      let s = state.current;
      if (!s || n < s.applied) {
        s?.doc.destroy();
        s = state.current = { doc: new Y.Doc(), applied: 0 };
      }
      for (; s.applied < n; s.applied++) {
        try {
          Y.applyUpdate(s.doc, recs[s.applied].bytes);
        } catch {}
      }
      setText(s.doc.getText("code").toString());
    },
    [recs, start]
  );

  useEffect(() => {
    if (recs) {
      setPos(duration);
      seek(duration);
    }
  }, [recs, duration, seek]);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      setPos((p) => {
        const next = Math.min(duration, p + 100 * speed);
        if (next >= duration) setPlaying(false);
        return next;
      });
    }, 100);
    return () => clearInterval(id);
  }, [playing, speed, duration]);

  useEffect(() => seek(pos), [pos, seek]);

  const togglePlay = () => {
    if (!playing && pos >= duration) setPos(0);
    setPlaying((p) => !p);
  };

  const generate = async () => {
    setReporting(true);
    setReportError(null);
    try {
      const res = await fetch("/api/report", {
        method: "POST",
        headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ roomId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Report failed (${res.status}).`);
      setReport(data.report as Report);
      if (data.saved) setSaved((p) => ({ title: p?.title ?? "", at: new Date().toISOString(), ended: p?.ended ?? false }));
    } catch (e) {
      setReportError(e instanceof Error ? e.message : "Report failed.");
    } finally {
      setReporting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-bg lg:h-screen">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-line bg-surface/80 px-4">
        <div className="flex items-center gap-4">
          <Link href="/" aria-label="Home">
            <Logo size={24} />
          </Link>
          <span className="font-mono text-xs text-muted">{saved?.title ? `${saved.title} · ` : "Replay · "}{roomId}</span>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/dashboard" className="btn-ghost !py-1.5 text-xs">
            <ArrowLeft size={14} /> Dashboard
          </Link>
          {saved && !saved.ended && (
            <Link href={`/room/${roomId}`} className="btn-ghost !py-1.5 text-xs">
              Back to room
            </Link>
          )}
          <button onClick={generate} disabled={!recs || reporting} className="btn-primary !py-1.5 text-xs">
            <Sparkles size={14} /> {reporting ? "Analyzing…" : report ? "Regenerate report" : "Generate report"}
          </button>
        </div>
      </header>

      {error && (
        <div className="grid flex-1 place-items-center p-6 text-center">
          <div className="flex max-w-md flex-col items-center gap-4">
            <p className="text-sm text-muted" role="alert">{error}</p>
            <div className="flex gap-2">
              {!user && <Link href={`/login?next=/replay/${roomId}`} className="btn-primary text-xs">Sign in</Link>}
              <Link href="/dashboard" className="btn-ghost text-xs">Go to dashboard</Link>
            </div>
          </div>
        </div>
      )}
      {!error && !recs && (
        <div className="grid flex-1 place-items-center text-sm text-muted">
          <span className="animate-pulse font-mono">Loading recording…</span>
        </div>
      )}

      {recs && final && (
        <div className="grid min-h-0 flex-1 lg:grid-cols-[1fr_420px]">
          <div className="flex min-h-0 flex-col border-line lg:border-r">
            <div className="h-[50vh] min-h-0 lg:h-auto lg:flex-1">
              <Editor
                height="100%"
                theme="coderoom"
                beforeMount={defineTheme}
                language={getLanguage(final.language).monaco}
                value={text}
                options={{ readOnly: true, fontSize: 14, fontFamily: EDITOR_FONT, minimap: { enabled: false }, scrollBeyondLastLine: false, padding: { top: 16 }, automaticLayout: true }}
              />
            </div>
            <div className="shrink-0 border-t border-line bg-surface/60 p-4">
              {truncated && <p className="mb-2 text-xs text-amber-300">This recording hit its size cap, so the start may be missing.</p>}
              <div className="relative">
                <input
                  type="range"
                  min={0}
                  max={duration}
                  value={pos}
                  onChange={(e) => {
                    setPlaying(false);
                    setPos(Number(e.target.value));
                  }}
                  aria-label="Timeline"
                  className="relative z-10 w-full accent-brand"
                />
                <div className="pointer-events-none absolute inset-x-0 top-5 h-3">
                  {final.markers.map((m, i) => (
                    <span
                      key={i}
                      title={`${fmt(m.t - start)} ${m.label}`}
                      style={{ left: `${Math.min(100, Math.max(0, ((m.t - start) / duration) * 100))}%` }}
                      className={`absolute h-3 w-0.5 ${m.tone === "ok" ? "bg-accent" : m.tone === "bad" ? "bg-rose-400" : "bg-slate-500"}`}
                    />
                  ))}
                </div>
              </div>
              <div className="mt-5 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <button onClick={togglePlay} className="btn-ghost !py-1.5 text-xs" aria-label={playing ? "Pause" : "Play"}>
                    {playing ? <Pause size={14} /> : <Play size={14} />} {playing ? "Pause" : "Play"}
                  </button>
                  <label className="flex items-center gap-1.5 text-xs text-muted">
                    Speed
                    <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="rounded-md border border-line bg-surface px-2 py-1 text-xs text-slate-200">
                      {[1, 4, 8, 16, 32].map((s) => (
                        <option key={s} value={s}>{s}×</option>
                      ))}
                    </select>
                  </label>
                </div>
                <span className="font-mono text-xs text-muted">{fmt(pos)} / {fmt(duration)}</span>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {final.markers.map((m, i) => (
                  <button
                    key={i}
                    onClick={() => {
                      setPlaying(false);
                      setPos(Math.max(0, m.t - start));
                    }}
                    className={`rounded border px-2 py-0.5 font-mono text-[11px] ${m.tone === "ok" ? "border-accent/40 text-accent" : m.tone === "bad" ? "border-rose-400/40 text-rose-300" : "border-line text-muted"}`}
                  >
                    {fmt(m.t - start)} {m.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <aside className="min-h-0 overflow-auto p-5 text-sm leading-6 text-slate-300">
            {!report && !reportError && (
              <p className="text-muted">
                Generate an advisory report from this recording: verified test results, how the solution evolved, and follow-up questions for the interviewer.
              </p>
            )}
            {reportError && <p className="text-rose-400" role="alert">{reportError}</p>}
            {report && <ReportView report={report} />}
            {report && (
              <p className="mt-3 text-xs text-subtle">
                {saved?.at
                  ? `Saved to your history on ${new Date(saved.at).toLocaleDateString()}.`
                  : user
                    ? "Not saved: only the interviewer who started this room from their dashboard can save reports."
                    : "Sign in as the interviewer to save reports to your history."}
              </p>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

function ReportView({ report: r }: { report: Report }) {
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
