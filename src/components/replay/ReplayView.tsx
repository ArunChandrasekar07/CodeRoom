"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Editor from "@monaco-editor/react";
import * as Y from "yjs";
import { ArrowLeft, Pause, Play, Sparkles } from "lucide-react";
import { Logo } from "@/components/Logo";
import { ReportView } from "@/components/report/ReportView";
import { ScoreSummary } from "@/components/report/ScoreSummary";
import { newShareToken, parseScorecard, type Scorecard, emptyScorecard } from "@/lib/scorecard";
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

/** Gaps over 30 s (someone left the room open) are shortened to 2 s so playback and the timeline stay usable. */
export function compressIdle(ts: number[]): { times: number[]; skipped: number } {
  const GAP = 30_000, KEEP = 2_000;
  const out: number[] = [];
  let shift = 0;
  for (let i = 0; i < ts.length; i++) {
    if (i > 0) {
      const gap = ts[i] - ts[i - 1];
      if (gap > GAP) shift += gap - KEEP;
    }
    out.push(ts[i] - shift);
  }
  return { times: out, skipped: shift };
}

export function ReplayView({ roomId }: { roomId: string }) {
  const [recs, setRecs] = useState<Rec[] | null>(null);
  // Original timestamps, so event markers (which carry real times) can be placed on the idle-compressed timeline.
  const [orig, setOrig] = useState<number[]>([]);
  const [skippedMs, setSkippedMs] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [pos, setPos] = useState(0); // ms from start
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(8);
  // Height (px) of the timeline panel under the editor; null = automatic. Dragged by the divider, remembered per browser.
  const [panelH, setPanelH] = useState<number | null>(null);
  const colRef = useRef<HTMLDivElement | null>(null);
  const clampPanel = (h: number) => Math.round(Math.min(Math.max(h, 170), Math.max(200, (colRef.current?.clientHeight ?? 700) - 140)));
  useEffect(() => {
    try {
      const v = Number(localStorage.getItem("coderoom.replayPanelH"));
      if (Number.isFinite(v) && v >= 170) setPanelH(v);
    } catch {}
  }, []);
  const savePanel = (h: number | null) => {
    setPanelH(h);
    try {
      if (h === null) localStorage.removeItem("coderoom.replayPanelH");
      else localStorage.setItem("coderoom.replayPanelH", String(h));
    } catch {}
  };
  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startY = e.clientY;
    const panel = (e.currentTarget.nextElementSibling as HTMLElement | null)?.getBoundingClientRect().height ?? 200;
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    let last = panel;
    const move = (ev: PointerEvent) => {
      last = clampPanel(panel + (startY - ev.clientY));
      setPanelH(last);
    };
    const up = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", up);
      target.removeEventListener("pointercancel", up);
      savePanel(last);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
    target.addEventListener("pointercancel", up);
  };
  const nudgePanel = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const cur = (e.currentTarget.nextElementSibling as HTMLElement | null)?.getBoundingClientRect().height ?? 200;
    if (e.key === "ArrowUp") { e.preventDefault(); savePanel(clampPanel(cur + 24)); }
    else if (e.key === "ArrowDown") { e.preventDefault(); savePanel(clampPanel(cur - 24)); }
    else if (e.key === "Home" || e.key === "Escape") { e.preventDefault(); savePanel(null); }
  };
  const [report, setReport] = useState<Report | null>(null);
  const [reporting, setReporting] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const { token, user, loading: authLoading, enabled: authEnabled } = useAuth();
  const [card, setCard] = useState<Scorecard>(emptyScorecard());
  const [shareToken, setShareToken] = useState<string | null>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [saved, setSaved] = useState<{ title: string; at: string | null; ended: boolean } | null>(null);

  // If the signed-in user owns this interview, show its title and any report saved earlier.
  useEffect(() => {
    const sb = getSupabase();
    if (!sb || !user) return;
    let off = false;
    sb.from("interviews")
      .select("*")
      .eq("room", roomId)
      .maybeSingle()
      .then(({ data }) => {
        if (off || !data) return;
        setSaved({ title: data.title as string, at: (data.report_at as string | null) ?? null, ended: Boolean(data.ended_at) });
        if (data.report) setReport(data.report as Report);
        setCard(parseScorecard(data.scorecard));
        setShareToken((data.share_token as string | null) ?? null);
      });
    return () => {
      off = true;
    };
  }, [user, roomId]);

  useEffect(() => {
    if (authEnabled && authLoading) return;
    let off = false;
    setError(null); // a retry (for example after the login token refreshed) must not leave an old error on screen
    (async () => {
      try {
        const res = await fetch(`${SYNC_HTTP}/replay/${roomId}`, { cache: "no-store", headers: token ? { authorization: `Bearer ${token}` } : {} });
        if (res.status === 401) throw new Error("Your login expired or is missing. Refresh the page or sign in again as the interviewer.");
        if (res.status === 403) throw new Error("Only the interviewer who created this interview can view its replay.");
        if (res.status === 404) throw new Error("No recording exists for this room yet. Code something in it first.");
        if (!res.ok) throw new Error(`Could not load the recording (${res.status}).`);
        const data = (await res.json()) as { updates: { t: number; u: string }[]; truncated?: boolean };
        if (off) return;
        const { times, skipped } = compressIdle(data.updates.map((u) => u.t));
        setOrig(data.updates.map((u) => u.t));
        setSkippedMs(skipped);
        setRecs(data.updates.map((u, i) => ({ t: times[i], bytes: b64(u.u) })));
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
    const cmap = (t: number) => {
      let i = 0;
      while (i + 1 < orig.length && orig[i + 1] <= t) i++;
      const base = recs[i]?.t ?? 0;
      const room = (recs[i + 1]?.t ?? base) - base;
      return base + Math.min(Math.max(0, t - (orig[i] ?? t)), room);
    };
    for (const e of evs) {
      const t = cmap(e.t as number);
      if (e.type === "run") markers.push({ t, label: `Run · exit ${e.exitCode}`, tone: e.exitCode === 0 && !e.timedOut ? "info" : "bad" });
      else if (e.type === "say" && typeof e.text === "string") markers.push({ t, label: `${e.role === "ai" ? "AI" : e.role === "interviewer" ? "Interviewer" : "Candidate"}: ${e.text.slice(0, 70)}`, tone: "info" });
      else if (e.type === "paste") markers.push({ t, label: `Pasted · ${Number(e.lines) || 1} line${Number(e.lines) === 1 ? "" : "s"}, ${Number(e.n) || 0} chars`, tone: "bad" });
      else if (e.type === "ask" && typeof e.q === "string") markers.push({ t, label: `Asked · ${e.q.slice(0, 60)}`, tone: "info" });
      else if (e.type === "grade") markers.push({ t, label: `Submit · ${e.verdict} ${e.passed}/${e.total}`, tone: e.verdict === "AC" ? "ok" : "bad" });
    }
    const language = String(doc.getMap("meta").get("language") ?? "javascript");
    doc.destroy();
    return { markers, language };
  }, [recs, orig]);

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

  const setSharing = async (on: boolean) => {
    const sb = getSupabase();
    if (!sb) return;
    setShareBusy(true);
    const next = on ? newShareToken() : null;
    const { error: err } = await sb.from("interviews").update({ share_token: next }).eq("room", roomId);
    setShareBusy(false);
    if (err) return setReportError("Could not update sharing. " + err.message);
    setShareToken(next);
  };
  const shareUrl = shareToken && typeof window !== "undefined" ? `${window.location.origin}/r/${shareToken}` : "";
  const copyShare = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 1800);
    } catch {}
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
      <header className="flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line bg-surface/80 px-3 py-2 sm:px-4">
        <div className="flex min-w-0 items-center gap-3 sm:gap-4">
          <Link href="/" aria-label="Home">
            <Logo size={24} />
          </Link>
          <span className="hidden max-w-[40vw] truncate font-mono text-xs text-muted sm:inline">{saved?.title ? `${saved.title} · ` : "Replay · "}{roomId}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
          <div ref={colRef} className="flex min-h-0 flex-col border-line lg:border-r">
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
            <div
              role="separator"
              aria-orientation="horizontal"
              aria-label="Resize the timeline panel (drag, or use the up and down arrow keys; double-click to reset)"
              tabIndex={0}
              onPointerDown={startDrag}
              onKeyDown={nudgePanel}
              onDoubleClick={() => savePanel(null)}
              className="group relative z-10 -my-1 h-2 shrink-0 cursor-row-resize touch-none select-none outline-none"
            >
              <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-line transition-colors group-hover:h-[3px] group-hover:bg-brand/70 group-focus-visible:h-[3px] group-focus-visible:bg-brand group-active:h-[3px] group-active:bg-brand" />
              <span className="absolute left-1/2 top-1/2 h-1 w-10 -translate-x-1/2 -translate-y-1/2 rounded-full bg-slate-600 transition-colors group-hover:bg-brand-soft group-active:bg-brand" />
            </div>
            <div className="flex shrink-0 flex-col border-t border-line bg-surface/60" style={panelH !== null ? { height: panelH } : undefined}>
              <div className="shrink-0 px-4 pt-4">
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
              <div className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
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
                <span className="font-mono text-xs text-muted">{fmt(pos)} / {fmt(duration)}{skippedMs > 0 && <span className="block text-subtle sm:ml-2 sm:inline">{Math.round(skippedMs / 60_000)} min idle skipped</span>}</span>
              </div>
              </div>
              {/* Only this list scrolls, so the timeline, Play and Speed always stay where they are. */}
              <div className={`flex flex-wrap content-start gap-1.5 px-4 pb-4 pt-3 ${panelH === null ? "max-h-32 shrink-0 overflow-y-auto" : "min-h-0 flex-1 overflow-y-auto"}`}>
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
            <div className="mb-5">
              <ScoreSummary card={card} />
            </div>
            {report && <ReportView report={report} />}
            {report && saved && (
              <div className="mt-4 rounded-lg border border-line bg-surface/60 p-3 text-xs">
                {shareToken ? (
                  <div className="space-y-2">
                    <p className="text-muted">Anyone with this link can read the report and scorecard (not your notes or the code). Stop sharing to disable it.</p>
                    <input readOnly value={shareUrl} onFocus={(e) => e.currentTarget.select()} aria-label="Share link" className="w-full rounded-md border border-line bg-bg px-2 py-1.5 font-mono text-[11px] text-slate-200" />
                    <div className="flex gap-2">
                      <button onClick={() => void copyShare()} className="btn-primary !py-1.5 text-xs">{shareCopied ? "Copied" : "Copy link"}</button>
                      <button onClick={() => void setSharing(false)} disabled={shareBusy} className="btn-ghost !py-1.5 text-xs">Stop sharing</button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted">Need to show this to a hiring manager?</span>
                    <button onClick={() => void setSharing(true)} disabled={shareBusy} className="btn-ghost !py-1.5 text-xs">Create share link</button>
                  </div>
                )}
              </div>
            )}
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
