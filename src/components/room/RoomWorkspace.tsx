"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Editor, { loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor";
import type { editor as MonacoEditor } from "monaco-editor";
import * as Y from "yjs";
import { WebsocketProvider } from "y-websocket";
import { Check, Copy, Lock, Play, Square, Wifi, WifiOff } from "lucide-react";
import { Logo } from "@/components/Logo";
import { LANGUAGES, getLanguage, type LanguageId } from "@/lib/languages";
import { randomIdentity } from "@/lib/room";
import { runJavaScript, type RunResult } from "@/lib/runner";

type Status = "connecting" | "connected" | "disconnected";
interface Peer {
  id: number;
  name: string;
  color: string;
  self: boolean;
}

// Use the locally bundled Monaco (same instance y-monaco binds to) instead of the CDN copy.
if (typeof window !== "undefined") {
  (self as unknown as { MonacoEnvironment: unknown }).MonacoEnvironment = {
    getWorker(_: string, label: string) {
      if (label === "typescript" || label === "javascript") {
        return new Worker(new URL("monaco-editor/esm/vs/language/typescript/ts.worker.js", import.meta.url));
      }
      return new Worker(new URL("monaco-editor/esm/vs/editor/editor.worker.js", import.meta.url));
    },
  };
  loader.config({ monaco });
}

function defineTheme(m: typeof monaco) {
  m.editor.defineTheme("coderoom", {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "comment", foreground: "5b6275", fontStyle: "italic" },
      { token: "keyword", foreground: "a5b0ff" },
      { token: "string", foreground: "2dd4bf" },
      { token: "number", foreground: "fbbf24" },
    ],
    colors: {
      "editor.background": "#07080b",
      "editorGutter.background": "#07080b",
      "editor.lineHighlightBackground": "#0d0f14",
      "editorLineNumber.foreground": "#3a4052",
      "editorLineNumber.activeForeground": "#8b93a7",
      "editorCursor.foreground": "#7c8cff",
      "editor.selectionBackground": "#7c8cff33",
      "editorIndentGuide.background1": "#161a23",
      "scrollbarSlider.background": "#232838aa",
    },
  });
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

export function RoomWorkspace({ roomId }: { roomId: string }) {
  const identity = useMemo(loadIdentity, []);
  const ydoc = useMemo(() => new Y.Doc(), []);
  const [provider, setProvider] = useState<WebsocketProvider | null>(null);
  const [editor, setEditor] = useState<MonacoEditor.IStandaloneCodeEditor | null>(null);

  const [status, setStatus] = useState<Status>("connecting");
  const [peers, setPeers] = useState<Peer[]>([]);
  const [language, setLanguage] = useState<LanguageId>("javascript");
  const [result, setResult] = useState<RunResult | null>(null);
  const [running, setRunning] = useState(false);
  const [copied, setCopied] = useState(false);

  const meta = useMemo(() => ydoc.getMap<unknown>("meta"), [ydoc]);

  // Connect to the sync server.
  useEffect(() => {
    const provider = new WebsocketProvider(SYNC_URL, `coderoom-${roomId}`, ydoc, { connect: true });
    setProvider(provider);
    provider.awareness.setLocalStateField("user", identity);

    const onStatus = ({ status: s }: { status: Status }) => setStatus(s);
    provider.on("status", onStatus);

    const syncPeers = () => {
      const list: Peer[] = [];
      provider.awareness.getStates().forEach((state, clientId) => {
        const u = (state as { user?: { name: string; color: string } }).user;
        if (u) list.push({ id: clientId, name: u.name, color: u.color, self: clientId === ydoc.clientID });
      });
      setPeers(list);
      injectCursorStyles(list);
    };
    provider.awareness.on("change", syncPeers);
    syncPeers();

    return () => {
      provider.awareness.off("change", syncPeers);
      provider.off("status", onStatus);
      provider.destroy();
      setProvider(null);
    };
  }, [roomId, ydoc, identity]);

  // Mirror shared metadata (language, last run) into React state.
  useEffect(() => {
    const read = () => {
      const lang = meta.get("language") as LanguageId | undefined;
      if (lang) setLanguage(lang);
      const last = meta.get("lastRun") as RunResult | undefined;
      if (last) setResult(last);
      setRunning(Boolean(meta.get("running")));
    };
    meta.observe(read);
    read();
    return () => meta.unobserve(read);
  }, [meta]);

  // Bind Monaco to the shared Y.Text once both the editor and the provider exist.
  useEffect(() => {
    if (!editor || !provider) return;
    let cancelled = false;
    let binding: { destroy: () => void } | null = null;
    let seeded = false;
    const ytext = ydoc.getText("code");

    // Seed the starter code only if, after the initial sync, the room is still empty.
    const seed = () => {
      if (seeded || cancelled) return;
      seeded = true;
      if (ytext.length === 0) {
        ydoc.transact(() => {
          if (!meta.get("language")) meta.set("language", "javascript");
          ytext.insert(0, getLanguage((meta.get("language") as string) || "javascript").starter);
        });
      }
    };

    import("y-monaco").then(({ MonacoBinding }) => {
      const model = editor.getModel();
      if (cancelled || !model) return;
      binding = new MonacoBinding(ytext, model, new Set([editor]), provider.awareness);
      if (provider.synced) seed();
      else provider.once("sync", seed);
    });

    return () => {
      cancelled = true;
      provider.off("sync", seed);
      binding?.destroy();
    };
  }, [editor, provider, ydoc, meta]);

  const changeLanguage = (id: LanguageId) => {
    const ytext = ydoc.getText("code");
    ydoc.transact(() => {
      meta.set("language", id);
      // Swap the starter only when the buffer is untouched (still equals a starter template).
      const current = ytext.toString();
      const isStarter = LANGUAGES.some((l) => l.starter === current);
      if (isStarter || current.trim() === "") {
        ytext.delete(0, ytext.length);
        ytext.insert(0, getLanguage(id).starter);
      }
    });
  };

  const run = async () => {
    const lang = getLanguage(language);
    if (!lang.runnable || running) return;
    ydoc.transact(() => meta.set("running", true));
    const res = await runJavaScript(ydoc.getText("code").toString());
    ydoc.transact(() => {
      meta.set("lastRun", res);
      meta.set("running", false);
    });
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  const lang = getLanguage(language);

  return (
    <div className="flex h-screen flex-col bg-bg">
      {/* Top bar */}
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

          <button onClick={copyLink} className="btn-ghost !py-1.5 text-xs">
            {copied ? <Check size={14} className="text-accent" /> : <Copy size={14} />}
            {copied ? "Copied" : "Invite"}
          </button>
        </div>
      </header>

      {/* Toolbar */}
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-line bg-bg px-4">
        <div className="flex items-center gap-2">
          <label htmlFor="lang" className="sr-only">
            Language
          </label>
          <select
            id="lang"
            value={language}
            onChange={(e) => changeLanguage(e.target.value as LanguageId)}
            className="rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs text-slate-200 focus:border-brand/60 focus:outline-none"
          >
            {LANGUAGES.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
                {l.runnable ? "" : " (editor only)"}
              </option>
            ))}
          </select>
        </div>
        <button onClick={run} disabled={!lang.runnable || running || !editor} className="btn-primary !py-1.5 text-xs">
          {running ? <Square size={13} /> : <Play size={13} />} {running ? "Running…" : "Run"}
        </button>
      </div>

      {/* Workspace */}
      <div className="grid min-h-0 flex-1 grid-rows-[1fr_220px] md:grid-cols-[1fr_380px] md:grid-rows-1">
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
              fontFamily: "JetBrains Mono, ui-monospace, Menlo, Consolas, monospace",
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
          <div className="flex h-10 shrink-0 items-center justify-between border-b border-line px-4">
            <span className="font-mono text-xs uppercase tracking-widest text-muted">Output</span>
            {result && (
              <span className={`font-mono text-xs ${result.stderr ? "text-rose-400" : "text-accent"}`}>
                {result.durationMs} ms
              </span>
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-auto p-4 font-mono text-[13px] leading-6">
            {!lang.runnable && (
              <p className="mb-3 rounded-md border border-line bg-bg p-3 text-xs leading-5 text-muted">
                {lang.label} execution arrives with the Docker sandbox service. You can still edit it together in real time.
              </p>
            )}
            {!result && lang.runnable && <p className="text-subtle">Press Run to execute. Output is shared with everyone in the room.</p>}
            {result?.stdout && <pre className="whitespace-pre-wrap text-slate-200">{result.stdout}</pre>}
            {result?.stderr && <pre className="whitespace-pre-wrap text-rose-400">{result.stderr}</pre>}
          </div>
        </aside>
      </div>
    </div>
  );
}

/** Per-client cursor colors for y-monaco's remote selection classes. */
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
