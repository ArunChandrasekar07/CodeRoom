"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Editor from "@monaco-editor/react";
import type { editor as MonacoEditor } from "monaco-editor";
import * as Y from "yjs";
import { WebsocketProvider } from "y-websocket";
import { Check, Copy, Film, LayoutDashboard, Lock, Power, Play, Send, Wifi, WifiOff } from "lucide-react";
import { Logo } from "@/components/Logo";
import { useAuth } from "@/components/auth/AuthProvider";
import { getSupabase } from "@/lib/supabase";
import { EDITOR_FONT, defineTheme, setupMonaco } from "@/components/monaco";
import { LANGUAGES, getLanguage, isLanguageId, type LanguageId } from "@/lib/languages";
import { PROBLEMS, getProblem } from "@/lib/problems";
import { randomIdentity } from "@/lib/room";
import { runJavaScript } from "@/lib/runner";
import { getStarter, isUntouchedStarter } from "@/lib/starters";
import { isBusy, type Busy, type SharedGrade, type SharedRun } from "@/lib/shared";
import type { Grade } from "@/server/judge";
import { ProblemPanel } from "./ProblemPanel";
import { ConsolePanel, TestsPanel } from "./ResultPanels";

setupMonaco();

type Status = "connecting" | "connected" | "disconnected";
type Tab = "problem" | "console" | "tests";
interface Peer {
  id: number;
  name: string;
  color: string;
  self: boolean;
}

const SYNC_URL = process.env.NEXT_PUBLIC_SYNC_URL || "ws://localhost:1234";

function loadIdentity() {
  try {
    const raw = sessionStorage.getItem("coderoom:identity");
    if (raw) return JSON.parse(raw) as { name: string; color: string };
  } catch {}
  const id = randomIdentity();
  try {
    sessionStorage.setItem("coderoom:identity", JSON.stringify(id));
  } catch {}
  return id;
}

function rememberRoom(roomId: string) {
  try {
    const list: { id: string; at: number }[] = JSON.parse(localStorage.getItem("coderoom:recent") || "[]");
    const next = [{ id: roomId, at: Date.now() }, ...list.filter((r) => r.id !== roomId)].slice(0, 8);
    localStorage.setItem("coderoom:recent", JSON.stringify(next));
  } catch {}
}

export function RoomWorkspace({ roomId }: { roomId: string }) {
  const identity = useMemo(loadIdentity, []);
  const { user } = useAuth();
  const [isOwner, setIsOwner] = useState(false);
  const router = useRouter();
  const [ended, setEnded] = useState(false);
  const [ending, setEnding] = useState(false);
  useEffect(() => {
    const sb = getSupabase();
    if (!user || !sb) {
      setIsOwner(false);
      return;
    }
    let off = false;
    // RLS only returns rows the signed-in user owns, so a hit means this user is the interviewer.
    void sb.from("interviews").select("id").eq("room", roomId).maybeSingle().then(({ data }) => {
      if (!off) setIsOwner(!!data);
    });
    return () => {
      off = true;
    };
  }, [user, roomId]);
  const ydoc = useMemo(() => new Y.Doc(), []);
  const meta = useMemo(() => ydoc.getMap<unknown>("meta"), [ydoc]);
  const events = useMemo(() => ydoc.getArray<Record<string, unknown>>("events"), [ydoc]);
  const [provider, setProvider] = useState<WebsocketProvider | null>(null);
  const [editor, setEditor] = useState<MonacoEditor.IStandaloneCodeEditor | null>(null);

  const [status, setStatus] = useState<Status>("connecting");
  const [peers, setPeers] = useState<Peer[]>([]);
  const [language, setLanguage] = useState<LanguageId>("javascript");
  const [problemId, setProblemId] = useState<string | null>(null);
  const [lastRun, setLastRun] = useState<SharedRun | null>(null);
  const [lastGrade, setLastGrade] = useState<SharedGrade | null>(null);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [tab, setTab] = useState<Tab>("console");
  const [stdin, setStdin] = useState("");
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [, tick] = useState(0);

  const problem = getProblem(problemId);
  const lang = getLanguage(language);
  const busyNow = isBusy(busy);
  const iAmBusy = busyNow && busy?.by === identity.name;

  useEffect(() => rememberRoom(roomId), [roomId]);

  // Connect to the sync server.
  useEffect(() => {
    const p = new WebsocketProvider(SYNC_URL, `coderoom-${roomId}`, ydoc, { connect: true });
    setProvider(p);
    p.awareness.setLocalStateField("user", identity);
    const onStatus = ({ status: s }: { status: Status }) => setStatus(s);
    p.on("status", onStatus);
    const syncPeers = () => {
      const list: Peer[] = [];
      p.awareness.getStates().forEach((state, clientId) => {
        const u = (state as { user?: { name: string; color: string } }).user;
        if (u) list.push({ id: clientId, name: u.name, color: u.color, self: clientId === ydoc.clientID });
      });
      setPeers(list);
      injectCursorStyles(list);
    };
    p.awareness.on("change", syncPeers);
    syncPeers();
    return () => {
      p.awareness.off("change", syncPeers);
      p.off("status", onStatus);
      p.destroy();
      setProvider(null);
    };
  }, [roomId, ydoc, identity]);

  // Mirror shared metadata into React state.
  useEffect(() => {
    // The page load already verified the room is open, so any "ended" flag that appears afterwards is a live end by the interviewer.
    // The shared flag only triggers a check; the database decides. A stale flag left from an earlier end (then reopened) is ignored.
    const verify = () => {
      void fetch(`/api/rooms/${roomId}?fresh=1`, { cache: "no-store" })
        .then((r) => setEnded(r.status === 410))
        .catch(() => {});
    };
    const onEnd = (ev: Y.YMapEvent<unknown>) => {
      if (ev.keysChanged.has("ended") && meta.get("ended")) verify();
    };
    meta.observe(onEnd);
    return () => meta.unobserve(onEnd);
  }, [meta, roomId]);

  // A stale flag from a previous end is cleared by the owner once they are back in a reopened room.
  useEffect(() => {
    if (isOwner && status === "connected" && meta.get("ended")) meta.delete("ended");
  }, [isOwner, status, meta]);

  const endInterview = async () => {
    const sb = getSupabase();
    if (!sb || !window.confirm("End this interview? The room closes for everyone. You can still view the replay and reopen it later.")) return;
    setEnding(true);
    const { error } = await sb.from("interviews").update({ ended_at: new Date().toISOString() }).eq("room", roomId);
    if (error) {
      setEnding(false);
      setNotice("Could not end the interview. Try again.");
      return;
    }
    setEnded(true);
    meta.set("ended", Date.now());
    setTimeout(() => router.push(`/replay/${roomId}`), 600);
  };

  useEffect(() => {
    editor?.updateOptions({ readOnly: ended });
  }, [editor, ended]);

  useEffect(() => {
    const read = () => {
      const l = meta.get("language");
      if (isLanguageId(l)) setLanguage(l);
      const pid = meta.get("problemId");
      setProblemId(typeof pid === "string" && getProblem(pid) ? pid : null);
      setLastRun((meta.get("lastRun") as SharedRun) ?? null);
      setLastGrade((meta.get("lastGrade") as SharedGrade) ?? null);
      setBusy((meta.get("run") as Busy) ?? null);
    };
    meta.observe(read);
    read();
    return () => meta.unobserve(read);
  }, [meta]);

  // Re-evaluate the busy expiry even if nobody clears the flag (a client that crashed mid-run).
  useEffect(() => {
    if (!busy) return;
    const id = setInterval(() => tick((n) => n + 1), 5000);
    return () => clearInterval(id);
  }, [busy]);

  // Bind Monaco to the shared text once both exist.
  useEffect(() => {
    if (!editor || !provider) return;
    let cancelled = false;
    let binding: { destroy: () => void } | null = null;
    import("y-monaco").then(({ MonacoBinding }) => {
      const model = editor.getModel();
      if (cancelled || !model) return;
      binding = new MonacoBinding(ydoc.getText("code"), model, new Set([editor]), provider.awareness);
    });
    return () => {
      cancelled = true;
      binding?.destroy();
    };
  }, [editor, provider, ydoc]);

  // Starter-code ownership. Only ONE client (the lowest id among present peers) ever writes a starter template,
  // so two people switching problem/language at the same moment can't interleave two starters into one file.
  // A starter is only replaced while the text is still an untouched starter; real edits are never overwritten.
  useEffect(() => {
    if (!provider) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reconcile = () => {
      if (!provider.synced) return;
      const ids: number[] = [];
      provider.awareness.getStates().forEach((_, id) => ids.push(id));
      if (ids.length && Math.min(...ids) !== ydoc.clientID) return;
      const ytext = ydoc.getText("code");
      const want = getStarter(
        typeof meta.get("problemId") === "string" ? (meta.get("problemId") as string) : null,
        isLanguageId(meta.get("language")) ? (meta.get("language") as LanguageId) : "javascript"
      );
      const cur = ytext.toString();
      if (cur === want) return;
      if (cur.length === 0 || isUntouchedStarter(cur)) {
        ydoc.transact(() => {
          if (!meta.get("language")) meta.set("language", "javascript");
          ytext.delete(0, ytext.length);
          ytext.insert(0, want);
        });
      }
    };
    // Wait briefly after any change so awareness has settled and simultaneous switches collapse to the final choice.
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(reconcile, 500);
    };
    meta.observe(schedule);
    provider.awareness.on("change", schedule);
    provider.on("sync", schedule);
    schedule();
    return () => {
      clearTimeout(timer);
      meta.unobserve(schedule);
      provider.awareness.off("change", schedule);
      provider.off("sync", schedule);
    };
  }, [provider, ydoc, meta]);

  const changeLanguage = (id: LanguageId) => {
    ydoc.transact(() => {
      meta.set("language", id);
      events.push([{ t: Date.now(), type: "language", language: id }]);
    });
  };

  const changeProblem = (id: string) => {
    const next = id === "" ? null : id;
    ydoc.transact(() => {
      if (next) meta.set("problemId", next);
      else meta.delete("problemId");
      events.push([{ t: Date.now(), type: "problem", problemId: next }]);
    });
    setTab(next ? "problem" : "console");
  };

  const setBusyFlag = (kind: "run" | "grade" | null) =>
    ydoc.transact(() => {
      if (kind) meta.set("run", { by: identity.name, since: Date.now(), kind } satisfies Busy);
      else if ((meta.get("run") as Busy | undefined)?.by === identity.name) meta.delete("run");
    });

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 5000);
  };

  const run = async () => {
    if (busyNow || !editor || ended) return;
    const code = ydoc.getText("code").toString();
    if (!code.trim()) return showNotice("Write some code first.");
    setTab("console");
    setBusyFlag("run");
    const base = { by: identity.name, at: Date.now(), language };
    let shared: SharedRun;
    try {
      const res = await fetch("/api/run", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ language, code, stdin, roomId }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (data.compile && data.compile.ok === false) {
          shared = { ...base, compileError: data.compile.message };
        } else {
          const r = data.result;
          shared = { ...base, ...r };
        }
      } else if (res.status === 503 && language === "javascript") {
        const r = await runJavaScript(code);
        shared = { ...base, stdout: r.stdout, stderr: r.stderr, timedOut: r.timedOut, timeMs: r.durationMs, exitCode: r.stderr ? 1 : 0, inBrowser: true };
      } else {
        shared = { ...base, error: data.error || `Run failed (${res.status}).` };
      }
    } catch {
      shared = { ...base, error: "Could not reach the server. Check your connection." };
    }
    ydoc.transact(() => {
      meta.set("lastRun", shared);
      events.push([
        {
          t: Date.now(),
          type: "run",
          language,
          exitCode: shared.exitCode ?? (shared.error ? -1 : 0),
          timeMs: shared.timeMs ?? 0,
          timedOut: !!shared.timedOut,
          compileError: !!shared.compileError,
        },
      ]);
    });
    setBusyFlag(null);
  };

  const submit = async () => {
    if (ended) return;
    if (busyNow || !editor || !problem) return;
    const code = ydoc.getText("code").toString();
    if (!code.trim()) return showNotice("Write some code first.");
    setTab("tests");
    setBusyFlag("grade");
    const base = { by: identity.name, at: Date.now(), problemId: problem.id, language };
    let shared: SharedGrade;
    let proof: { ts: number; codeHash: string; sig: string } | null = null;
    try {
      const res = await fetch("/api/grade", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ problemId: problem.id, language, code, roomId }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        shared = { ...base, grade: data.grade as Grade };
        proof = data.proof;
      } else {
        shared = { ...base, error: res.status === 503 ? "The grader is not available right now (runner service offline)." : data.error || `Grading failed (${res.status}).` };
      }
    } catch {
      shared = { ...base, error: "Could not reach the server. Check your connection." };
    }
    ydoc.transact(() => {
      meta.set("lastGrade", shared);
      if (shared.grade && proof) {
        events.push([
          {
            t: Date.now(),
            type: "grade",
            problemId: problem.id,
            language,
            verdict: shared.grade.verdict,
            passed: shared.grade.passed,
            total: shared.grade.total,
            maxTimeMs: shared.grade.maxTimeMs,
            codeHash: proof.codeHash,
            proofTs: proof.ts,
            sig: proof.sig,
          },
        ]);
      }
    });
    setBusyFlag(null);
  };

  // Ctrl/Cmd+Enter runs.
  const runRef = useRef(run);
  runRef.current = run;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        void runRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  const tabs: { id: Tab; label: string }[] = [
    { id: "problem", label: "Problem" },
    { id: "console", label: "Console" },
    { id: "tests", label: "Tests" },
  ];

  return (
    <div className="flex h-screen flex-col bg-bg">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-line bg-surface/80 px-4 backdrop-blur">
        <div className="flex items-center gap-5">
          <Link href="/" aria-label="Home">
            <Logo size={24} />
          </Link>
          <span className="hidden items-center gap-1.5 rounded-md border border-line bg-bg px-2.5 py-1 font-mono text-xs text-muted sm:flex">
            <Lock size={11} /> {roomId}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <div className="hidden items-center gap-1.5 text-xs sm:flex" role="status">
            {status === "connected" ? (
              <>
                <Wifi size={14} className="text-accent" /> <span className="text-accent">Live</span>
              </>
            ) : (
              <>
                <WifiOff size={14} className="text-amber-400" />
                <span className="text-amber-400">{status === "connecting" ? "Connecting" : "Offline"}</span>
              </>
            )}
          </div>
          <div className="flex -space-x-2" aria-label={`${peers.length} participant${peers.length === 1 ? "" : "s"}`}>
            {peers.map((p) => (
              <span
                key={p.id}
                title={p.self ? `${p.name} (you)` : p.name}
                style={{ background: p.color }}
                className="grid h-7 w-7 place-items-center rounded-full border-2 border-surface text-[11px] font-bold text-bg"
              >
                {p.name[0]}
              </span>
            ))}
          </div>
          {isOwner && (
            <>
              <Link href="/dashboard" className="btn-ghost !py-1.5 text-xs" title="Back to your interview history">
                <LayoutDashboard size={14} /> Dashboard
              </Link>
              <Link href={`/replay/${roomId}`} className="btn-ghost !py-1.5 text-xs" title="Replay this session and generate a report">
                <Film size={14} /> Replay &amp; report
              </Link>
              <button onClick={() => void endInterview()} disabled={ending || ended} className="btn-ghost !py-1.5 text-xs text-rose-300" title="Close the room for everyone">
                <Power size={14} /> End interview
              </button>
            </>
          )}
          <button onClick={copyLink} className="btn-ghost !py-1.5 text-xs">
            {copied ? <Check size={14} className="text-accent" /> : <Copy size={14} />}
            {copied ? "Copied" : "Invite"}
          </button>
        </div>
      </header>

      {ended && (
        <div role="alert" className="flex items-center justify-center gap-3 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm text-amber-200">
          The interviewer has ended this interview. Thank you! Your code stays visible here (read-only).
          <Link href={isOwner ? "/dashboard" : "/"} className="underline">{isOwner ? "Dashboard" : "Home"}</Link>
        </div>
      )}

      <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-line bg-bg px-4">
        <div className="flex min-w-0 items-center gap-2">
          <label htmlFor="problem" className="sr-only">
            Problem
          </label>
          <select
            id="problem"
            disabled={ended}
            value={problemId ?? ""}
            onChange={(e) => changeProblem(e.target.value)}
            className="max-w-[11rem] truncate rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs text-slate-200 focus:border-brand/60 focus:outline-none sm:max-w-none"
          >
            <option value="">Free coding</option>
            {PROBLEMS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} ({p.difficulty})
              </option>
            ))}
          </select>
          <label htmlFor="lang" className="sr-only">
            Language
          </label>
          <select
            id="lang"
            disabled={ended}
            value={language}
            onChange={(e) => changeLanguage(e.target.value as LanguageId)}
            className="rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs text-slate-200 focus:border-brand/60 focus:outline-none"
          >
            {LANGUAGES.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2">
          {busyNow && !iAmBusy && <span className="hidden text-xs text-muted sm:inline">{busy?.by} is {busy?.kind === "grade" ? "grading" : "running"}…</span>}
          <button onClick={run} disabled={busyNow || !editor || ended} className="btn-ghost !py-1.5 text-xs" title="Ctrl/Cmd + Enter">
            <Play size={13} /> {iAmBusy && busy?.kind === "run" ? "Running…" : "Run"}
          </button>
          <button
            onClick={submit}
            disabled={busyNow || !editor || !problem || ended}
            className="btn-primary !py-1.5 text-xs"
            title={problem ? "Grade against hidden tests" : "Pick a problem to submit"}
          >
            <Send size={13} /> {iAmBusy && busy?.kind === "grade" ? "Grading…" : "Submit"}
          </button>
        </div>
      </div>

      {notice && (
        <div role="alert" className="border-b border-amber-300/20 bg-amber-300/10 px-4 py-1.5 text-xs text-amber-200">
          {notice}
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-rows-[1fr_300px] md:grid-cols-[1fr_420px] md:grid-rows-1">
        <div className="min-h-0 min-w-0 border-b border-line md:border-b-0 md:border-r">
          <Editor
            height="100%"
            theme="coderoom"
            beforeMount={defineTheme}
            language={lang.monaco}
            onMount={(e) => setEditor(e)}
            loading={<div className="text-sm text-muted">Loading editor…</div>}
            options={{
              fontSize: 14,
              fontFamily: EDITOR_FONT,
              fontLigatures: true,
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              padding: { top: 16 },
              smoothScrolling: true,
              cursorSmoothCaretAnimation: "on",
              renderLineHighlight: "gutter",
              automaticLayout: true,
            }}
          />
        </div>
        <aside className="flex min-h-0 flex-col bg-surface/40">
          <div role="tablist" className="flex h-10 shrink-0 border-b border-line">
            {tabs.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`flex-1 font-mono text-xs uppercase tracking-widest transition ${
                  tab === t.id ? "border-b-2 border-brand text-white" : "text-muted hover:text-white"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1">
            {tab === "problem" && <div className="h-full overflow-auto"><ProblemPanel problem={problem ?? null} /></div>}
            {tab === "console" && <ConsolePanel run={lastRun} stdin={stdin} onStdin={setStdin} running={busyNow && busy?.kind === "run"} />}
            {tab === "tests" && <TestsPanel result={lastGrade} grading={busyNow && busy?.kind === "grade"} />}
          </div>
        </aside>
      </div>
    </div>
  );
}

function injectCursorStyles(peers: Peer[]) {
  let el = document.getElementById("coderoom-cursors") as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement("style");
    el.id = "coderoom-cursors";
    document.head.appendChild(el);
  }
  el.textContent = peers
    .filter((p) => !p.self)
    .map(
      (p) => `
.yRemoteSelection-${p.id} { background-color: ${p.color}; }
.yRemoteSelectionHead-${p.id} { border-color: ${p.color}; color: ${p.color}; }
.yRemoteSelectionHead-${p.id}::after { content: ${JSON.stringify(p.name)}; background: ${p.color}; }`
    )
    .join("\n");
}
