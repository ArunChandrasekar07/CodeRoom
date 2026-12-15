"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Editor from "@monaco-editor/react";
import type { editor as MonacoEditor } from "monaco-editor";
import * as Y from "yjs";
import { WebsocketProvider } from "y-websocket";
import { Check, ClipboardPaste, Copy, Film, LayoutDashboard, Lock, Power, Timer, Play, Send, Wifi, WifiOff } from "lucide-react";
import { Logo } from "@/components/Logo";
import { useAuth } from "@/components/auth/AuthProvider";
import { getSupabase } from "@/lib/supabase";
import { EDITOR_FONT, defineTheme, setupMonaco } from "@/components/monaco";
import { LANGUAGES, getLanguage, isLanguageId, type LanguageId } from "@/lib/languages";
import { PROBLEMS, getProblem } from "@/lib/problems";
import { runJavaScript } from "@/lib/runner";
import { getStarter, isUntouchedStarter } from "@/lib/starters";
import { isBusy, type Busy, type SharedGrade, type SharedRun } from "@/lib/shared";
import type { Grade } from "@/server/judge";
import { ProblemPanel, type CustomProblem } from "./ProblemPanel";
import { NotesPanel } from "./NotesPanel";
import { CopilotPanel } from "./CopilotPanel";
import { CaptionBar, VoiceControls, type SayLine } from "./VoiceControls";
import { AiCandidateDock, AiOwnerPanel, parseAi, type AiState } from "./AiInterviewer";
import { formatClock } from "@/lib/scorecard";
import { ConsolePanel, TestsPanel } from "./ResultPanels";
import { RoomFull } from "./RoomFull";

setupMonaco();

type Status = "connecting" | "connected" | "disconnected";
type Tab = "problem" | "console" | "tests" | "notes" | "copilot";
interface Peer {
  id: number;
  name: string;
  color: string;
  role?: string;
  self: boolean;
}

export interface RoomIdentity {
  name: string;
  color: string;
  role: "interviewer" | "candidate";
  /** Same person across tabs (account id, or a per-browser id for candidates). */
  uid: string;
}
export interface RoomDetails {
  title: string;
  candidate: string | null;
  durationMin: number | null;
}
export interface RoomWorkspaceProps {
  roomId: string;
  identity: RoomIdentity;
  /** Signed-in interviewer who created this room: sees notes, replay, end button. */
  isOwner: boolean;
  /** May choose the problem. The owner, or everyone when accounts are switched off (local dev). */
  canControl: boolean;
  details: RoomDetails | null;
}

const SYNC_URL = process.env.NEXT_PUBLIC_SYNC_URL || "ws://localhost:1234";

function rememberRoom(roomId: string) {
  try {
    const list: { id: string; at: number }[] = JSON.parse(localStorage.getItem("coderoom:recent") || "[]");
    const next = [{ id: roomId, at: Date.now() }, ...list.filter((r) => r.id !== roomId)].slice(0, 8);
    localStorage.setItem("coderoom:recent", JSON.stringify(next));
  } catch {}
}

export function RoomWorkspace({ roomId, identity: idProp, isOwner, canControl, details }: RoomWorkspaceProps) {
  const identity = useMemo(() => idProp, [idProp.name, idProp.color, idProp.role, idProp.uid]); // eslint-disable-line react-hooks/exhaustive-deps
  const router = useRouter();
  const [ended, setEnded] = useState(false);
  const [ending, setEnding] = useState(false);
  const ydoc = useMemo(() => new Y.Doc(), []);
  const meta = useMemo(() => ydoc.getMap<unknown>("meta"), [ydoc]);
  const events = useMemo(() => ydoc.getArray<Record<string, unknown>>("events"), [ydoc]);
  const [provider, setProvider] = useState<WebsocketProvider | null>(null);
  const [editor, setEditor] = useState<MonacoEditor.IStandaloneCodeEditor | null>(null);

  const [status, setStatus] = useState<Status>("connecting");
  const [peers, setPeers] = useState<Peer[]>([]);
  // One interviewer + one candidate per room. A candidate claims the seat before anything else is shown.
  const needsSeat = !isOwner && identity.role === "candidate";
  const [inCall, setInCall] = useState(false);
  const [seat, setSeat] = useState<"checking" | "seated" | "full">(needsSeat ? "checking" : "seated");
  const [language, setLanguage] = useState<LanguageId>("javascript");
  const [problemId, setProblemId] = useState<string | null>(null);
  const [lastRun, setLastRun] = useState<SharedRun | null>(null);
  const [lastGrade, setLastGrade] = useState<SharedGrade | null>(null);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [tab, setTab] = useState<Tab>("console");
  const [stdin, setStdin] = useState("");
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [ask, setAsk] = useState<{ q: string; at: number } | null>(null);
  const [ai, setAi] = useState<AiState | null>(null);
  const [says, setSays] = useState<SayLine[]>([]);
  const [captionsOn, setCaptionsOn] = useState(false);
  const [dismissedAsk, setDismissedAsk] = useState<number>(0);
  const [custom, setCustom] = useState<CustomProblem | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [limitMin, setLimitMin] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [, tick] = useState(0);

  const problem = getProblem(problemId);
  const lang = getLanguage(language);
  const busyNow = isBusy(busy);
  const iAmBusy = busyNow && busy?.byId === ydoc.clientID;

  useEffect(() => rememberRoom(roomId), [roomId]);

  // Connect to the sync server.
  useEffect(() => {
    const p = new WebsocketProvider(SYNC_URL, `coderoom-${roomId}`, ydoc, { connect: true });
    setProvider(p);
    // Candidates stay invisible (no "user") until they hold the seat, so a turned-away second candidate never shows up for the interviewer.
    if (needsSeat) p.awareness.setLocalStateField("seat", { uid: identity.uid, at: Date.now(), claimed: false });
    else p.awareness.setLocalStateField("user", identity);
    const onStatus = ({ status: s }: { status: Status }) => setStatus(s);
    p.on("status", onStatus);
    const syncPeers = () => {
      const list: Peer[] = [];
      p.awareness.getStates().forEach((state, clientId) => {
        const u = (state as { user?: { name: string; color: string; role?: string } }).user;
        if (u) list.push({ id: clientId, name: u.name, color: u.color, role: u.role, self: clientId === ydoc.clientID });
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
  }, [roomId, ydoc, identity]); // eslint-disable-line react-hooks/exhaustive-deps

  // Claim the candidate seat once presence has synced. A seated candidate is never displaced; a later one is turned away.
  // Same person (same browser id) in another tab or after a refresh is fine. Two simultaneous joiners: the lower (time, id) wins.
  useEffect(() => {
    if (!provider || !needsSeat || seat !== "checking") return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let decided = false;
    const decide = () => {
      if (decided) return;
      decided = true;
      const mine = (provider.awareness.getLocalState() as { seat?: { uid: string; at: number } } | null)?.seat;
      let taken = false;
      let lose = false;
      provider.awareness.getStates().forEach((st, id) => {
        if (id === ydoc.clientID) return;
        const s = st as { user?: { role?: string; uid?: string }; seat?: { uid: string; at: number; claimed: boolean } };
        if (s.user?.role === "candidate" && s.user.uid !== identity.uid) taken = true;
        const o = s.seat;
        if (o && o.uid !== identity.uid) {
          if (o.claimed) taken = true;
          else if (mine && (o.at < mine.at || (o.at === mine.at && o.uid < identity.uid))) lose = true;
        }
      });
      if (taken || lose) {
        provider.awareness.setLocalState(null);
        provider.disconnect();
        setSeat("full");
        return;
      }
      provider.awareness.setLocalStateField("seat", { ...(mine ?? { uid: identity.uid, at: Date.now() }), claimed: true });
      provider.awareness.setLocalStateField("user", identity);
      setSeat("seated");
    };
    const settle = () => {
      clearTimeout(timer);
      timer = setTimeout(decide, 800); // awareness arrives right after the first sync
    };
    if (provider.synced) settle();
    else provider.once("sync", settle);
    const fallback = setTimeout(decide, 5000); // offline or slow server: do not hang the join screen
    return () => {
      clearTimeout(timer);
      clearTimeout(fallback);
      provider.off("sync", settle);
    };
  }, [provider, needsSeat, seat, ydoc, identity]);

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

  // The owner publishes the time limit chosen when the room was created.
  useEffect(() => {
    if (!isOwner || status !== "connected" || !details) return;
    const want = details.durationMin;
    if (want && meta.get("limitMin") !== want) meta.set("limitMin", want);
    if (!want && meta.get("limitMin") !== undefined) meta.delete("limitMin");
  }, [isOwner, status, details, meta]);

  // Timer: ticks once a second while running and the room is open.
  useEffect(() => {
    if (!startedAt || ended) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [startedAt, ended]);

  const startTimer = () => meta.set("startedAt", Date.now());

  // Candidates should see the statement when the interviewer picks or changes the problem.
  const customKey = custom ? `${custom.title}|${custom.statement}` : "";
  useEffect(() => {
    if (!canControl && (problemId || customKey)) setTab("problem");
  }, [problemId, customKey, canControl]);

  // Interviewer-only live notices: who joined or left, and large pastes by the candidate.
  const peersSeen = useRef<Map<number, string> | null>(null);
  // Everything pasted into the editor from outside it, newest last. Interviewer-only and in memory (live view, never stored).
  const [pastes, setPastes] = useState<{ who: string; n: number; lines: number; at: number }[]>([]);
  const pastesKnown = useRef<number | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  useEffect(() => {
    if (!isOwner || !provider) return;
    const check = () => {
      const current = new Map<number, string>();
      provider.awareness.getStates().forEach((st, id) => {
        const u = (st as { user?: { name: string; role?: string; uid?: string } }).user;
        // Another tab of the same person is not a new arrival.
        if (u && id !== ydoc.clientID && u.uid !== identity.uid) current.set(id, u.name);
      });
      const prev = peersSeen.current;
      if (prev) {
        current.forEach((name, id) => !prev.has(id) && showNotice(`${name} joined the room.`));
        prev.forEach((name, id) => !current.has(id) && showNotice(`${name} left the room.`));
      }
      peersSeen.current = current;
    };
    const t = setTimeout(check, 1500); // first snapshot, so people already inside are not announced
    provider.awareness.on("change", check);
    return () => {
      clearTimeout(t);
      provider.awareness.off("change", check);
    };
  }, [isOwner, provider, ydoc, identity.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  // The interviewer reads pastes from the shared event log, so the count survives reloads and a late join. Only new ones raise a notice.
  useEffect(() => {
    if (!isOwner) return;
    const read = () => {
      const list: { who: string; n: number; lines: number; at: number }[] = [];
      for (const e of events.toArray()) {
        if (e.type === "paste") list.push({ who: String(e.by ?? "Candidate"), n: Number(e.n) || 0, lines: Number(e.lines) || 1, at: Number(e.t) || 0 });
      }
      setPastes(list.slice(-100));
      if (pastesKnown.current !== null && list.length > pastesKnown.current) {
        const p = list[list.length - 1];
        showNotice(`${p.who} pasted ${p.lines} line${p.lines === 1 ? "" : "s"} (${p.n} characters) into the editor.`);
      }
      pastesKnown.current = list.length;
    };
    read();
    events.observe(read);
    return () => events.unobserve(read);
  }, [isOwner, events]); // eslint-disable-line react-hooks/exhaustive-deps

  // Candidates record large outside pastes in the event log (the interviewer sees them live; they also appear in the replay).
  useEffect(() => {
    if (!editor || !provider || isOwner) return;
    // Code the candidate copied or cut INSIDE the editor and pastes back (moving a block around) is not outside help.
    const norm = (t: string) => t.replace(/\r\n/g, "\n").replace(/[ \t]+$/gm, "").trim();
    let inside = "";
    const remember = () => {
      const model = editor.getModel();
      const sel = editor.getSelection();
      if (!model || !sel) return;
      inside = norm(sel.isEmpty() ? model.getLineContent(sel.startLineNumber) : model.getValueInRange(sel));
    };
    const dom = editor.getDomNode();
    dom?.addEventListener("copy", remember, true);
    dom?.addEventListener("cut", remember, true);
    const d = editor.onDidPaste((ev) => {
      const text = editor.getModel()?.getValueInRange(ev.range) ?? "";
      if (text.length >= 40 && norm(text) !== inside) {
        events.push([{ t: Date.now(), type: "paste", by: identity.name, n: text.length, lines: text.split("\n").length }]);
      }
    });
    return () => {
      d.dispose();
      dom?.removeEventListener("copy", remember, true);
      dom?.removeEventListener("cut", remember, true);
    };
  }, [editor, provider, isOwner, events, identity.name]);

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
      setCustom(parseCustom(meta.get("customProblem")));
      const a = meta.get("ask") as { q?: unknown; at?: unknown } | undefined;
      setAsk(a && typeof a.q === "string" && typeof a.at === "number" ? { q: a.q.slice(0, 300), at: a.at } : null);
      setAi(parseAi(meta.get("aiInterview")));
      const st = meta.get("startedAt");
      setStartedAt(typeof st === "number" ? st : null);
      const lm = meta.get("limitMin");
      setLimitMin(typeof lm === "number" && lm > 0 && lm <= 240 ? lm : null);
    };
    meta.observe(read);
    read();
    return () => meta.unobserve(read);
  }, [meta]);

  // Spoken lines (voice captions and the AI interview) live in the shared event log.
  useEffect(() => {
    const read = () => {
      const out: SayLine[] = [];
      for (const e of events.toArray()) {
        if (e.type !== "say" || typeof e.text !== "string") continue;
        const role = e.role === "ai" || e.role === "interviewer" ? e.role : "candidate";
        out.push({ t: Number(e.t) || 0, role, by: String(e.by ?? ""), text: e.text.slice(0, 600), run: typeof e.run === "number" ? e.run : undefined });
      }
      setSays(out.slice(-40));
    };
    events.observe(read);
    read();
    return () => events.unobserve(read);
  }, [events]);

  const onSay = useCallback(
    (l: SayLine) => {
      events.push([{ t: l.t, type: "say", by: l.by, role: l.role, text: l.text, ...(l.run !== undefined ? { run: l.run } : {}) }]);
    },
    [events]
  );
  // The browser has one speech recogniser; while the AI interviewer is talking with the candidate it owns it.
  const aiTalking = !!ai?.on && !isOwner;
  // While the AI interview runs nobody's captions listen: the interviewer's microphone would only pick up the AI's voice and the
  // candidate's answers from the speakers and save them under the interviewer's name.
  const aiRunning = !!ai?.on;
  useEffect(() => {
    if (aiRunning) setCaptionsOn(false);
  }, [aiRunning]);
  const [dockKept, setDockKept] = useState(false);
  useEffect(() => {
    if (aiTalking) setDockKept(true);
  }, [aiTalking]);
  const startAi = (maxTurns: number, focus: string) => {
    const now = Date.now();
    meta.set("aiInterview", { on: true, maxTurns, focus, at: now, run: now });
  };
  // Stopping or finishing keeps the run id, so the transcript and the question count stay attached to that run.
  const stopAi = () => meta.set("aiInterview", { on: false, maxTurns: ai?.maxTurns ?? 8, focus: ai?.focus ?? "", at: Date.now(), run: ai?.run ?? Date.now(), done: true });
  const finishAi = useCallback(() => {
    const cur = parseAi(meta.get("aiInterview"));
    if (!cur || !cur.on) return; // already finished or stopped
    meta.set("aiInterview", { on: false, maxTurns: cur.maxTurns, focus: cur.focus, at: Date.now(), run: cur.run, done: true });
  }, [meta]);
  // The one candidate who drives the AI interview: lowest client id among non-interviewer peers.
  const aiDriver = (() => {
    const ids = peers.filter((p) => p.role !== "interviewer").map((p) => p.id);
    return ids.length === 0 || Math.min(...ids) === ydoc.clientID;
  })();
  const aiContext = useCallback(
    () => ({
      code: ydoc.getText("code").toString(),
      language,
      problemTitle: problem?.title ?? custom?.title,
      problemStatement: problem?.statement ?? custom?.statement,
    }),
    [ydoc, language, problem, custom]
  );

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
    if (!canControl) return;
    if (id === "__custom") return setCustomOpen(true);
    const next = id === "" ? null : id;
    ydoc.transact(() => {
      if (next) meta.set("problemId", next);
      else meta.delete("problemId");
      meta.delete("customProblem");
      events.push([{ t: Date.now(), type: "problem", problemId: next }]);
    });
    setTab(next ? "problem" : "console");
  };

  const saveCustom = (c: CustomProblem) => {
    if (!canControl) return;
    ydoc.transact(() => {
      meta.delete("problemId");
      meta.set("customProblem", c);
      events.push([{ t: Date.now(), type: "problem", problemId: null, custom: c.title }]);
    });
    setCustomOpen(false);
    setTab("problem");
  };

  const setBusyFlag = (kind: "run" | "grade" | null) =>
    ydoc.transact(() => {
      if (kind) meta.set("run", { by: identity.name, byId: ydoc.clientID, since: Date.now(), kind } satisfies Busy);
      else if ((meta.get("run") as Busy | undefined)?.byId === ydoc.clientID) meta.delete("run");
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

  const sendAsk = (q: string) => {
    const text = q.trim().slice(0, 300);
    if (!text || ended) return;
    meta.set("ask", { q: text, at: Date.now() });
    events.push([{ t: Date.now(), type: "ask", q: text }]);
  };
  const clearAsk = () => meta.delete("ask");

  const submit = async () => {
    if (ended) return;
    const suite = !problem ? custom?.suite : undefined;
    if (busyNow || !editor || (!problem && !suite)) return;
    const code = ydoc.getText("code").toString();
    if (!code.trim()) return showNotice("Write some code first.");
    setTab("tests");
    setBusyFlag("grade");
    const base = { by: identity.name, at: Date.now(), problemId: problem?.id ?? "ai-custom", language };
    let shared: SharedGrade;
    let proof: { ts: number; codeHash: string; sig: string } | null = null;
    let signedProblemId = problem?.id ?? "ai-custom";
    try {
      const res = await fetch("/api/grade", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ problemId: problem?.id, suite, language, code, roomId }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        shared = { ...base, grade: data.grade as Grade };
        proof = data.proof;
        if (typeof data.problemId === "string") signedProblemId = data.problemId;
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
            problemId: signedProblemId,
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

  // Paste chip + live call fill the header on laptop screens: only then does the longest button drop its label (icon + tooltip).
  const crowded = isOwner && pastes.length > 0 && inCall;
  const tabs: { id: Tab; label: string }[] = [
    { id: "problem", label: "Problem" },
    { id: "console", label: "Console" },
    { id: "tests", label: "Tests" },
    ...(isOwner ? [{ id: "notes" as Tab, label: "Notes" }, { id: "copilot" as Tab, label: "AI" }] : []),
  ];

  if (seat === "full") return <RoomFull />;
  if (seat === "checking") {
    return (
      <div className="grid h-screen place-items-center text-sm text-muted">
        <span className="animate-pulse font-mono">Joining room…</span>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col bg-bg">
      <header className="relative z-30 flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line bg-surface/80 px-3 py-2 backdrop-blur sm:px-4">
        <div className="flex items-center gap-3 sm:gap-5">
          <Link href="/" aria-label="Home">
            <Logo size={24} />
          </Link>
          <span className="hidden items-center gap-1.5 rounded-md border border-line bg-bg px-2.5 py-1 font-mono text-xs text-muted sm:flex">
            <Lock size={11} /> {roomId}
          </span>
        </div>
        <div className={`flex flex-wrap items-center gap-2 ${crowded ? "sm:gap-2 min-[1320px]:gap-3" : "sm:gap-3"}`}>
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
          {(startedAt || isOwner) && (
            <TimerChip startedAt={startedAt} now={now} limitMin={limitMin} canStart={isOwner && !ended} onStart={startTimer} />
          )}
          <div className="flex -space-x-2" aria-label={`${peers.length} participant${peers.length === 1 ? "" : "s"}`}>
            {peers.map((p) => (
              <span
                key={p.id}
                title={`${p.name}${p.role === "interviewer" ? " (interviewer)" : p.role === "candidate" ? " (candidate)" : ""}${p.self ? " (you)" : ""}`}
                style={{ background: p.color }}
                className="grid h-7 w-7 place-items-center rounded-full border-2 border-surface text-[11px] font-bold text-bg"
              >
                {p.name[0]}
              </span>
            ))}
          </div>
          {isOwner && pastes.length > 0 && (
            <div className="sm:relative">
              <button onClick={() => setPasteOpen((o) => !o)} className="btn-ghost !py-1.5 text-xs !border-amber-400/40 text-amber-300" aria-label={`${pastes.length} paste${pastes.length === 1 ? "" : "s"} from outside the editor`} aria-expanded={pasteOpen} title="Code pasted into the editor from outside it. Click for details.">
                <ClipboardPaste size={14} /> <span>{pastes.length}</span>
                <span className="hidden sm:inline">pasted</span>
              </button>
              {pasteOpen && (
                <div role="dialog" aria-label="Paste log" className="absolute inset-x-3 top-full z-40 mt-1 rounded-xl border border-line bg-surface p-3 text-xs shadow-2xl sm:inset-x-auto sm:right-0 sm:mt-2 sm:w-72">
                  <p className="mb-2 font-semibold text-slate-100">Pasted from outside the editor</p>
                  <ul className="max-h-56 space-y-1.5 overflow-y-auto">
                    {[...pastes].reverse().map((p, i) => (
                      <li key={i} className="flex justify-between gap-2 text-slate-300">
                        <span className="truncate">{p.who}: {p.lines} line{p.lines === 1 ? "" : "s"}, {p.n} chars</span>
                        <span className="shrink-0 font-mono text-muted">{new Date(p.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-[11px] text-muted">A flag, not proof. Ask them to walk through that part of the code.</p>
                </div>
              )}
            </div>
          )}
          {isOwner && (
            <button onClick={copyLink} className="btn-ghost !py-1.5 text-xs" aria-label="Copy invite link">
              {copied ? <Check size={14} className="text-accent" /> : <Copy size={14} />}
              <span className="hidden sm:inline">{copied ? "Copied" : "Invite"}</span>
            </button>
          )}
          {!ended && (
            <VoiceControls awareness={provider?.awareness ?? null} myId={ydoc.clientID} role={isOwner ? "interviewer" : "candidate"} name={identity.name} captionsOn={captionsOn && !aiRunning} captionsLocked={aiRunning} onInCall={setInCall} crowded={crowded} onCaptions={(on) => setCaptionsOn(on && !aiRunning)} onSay={onSay} />
          )}
          {isOwner && (
            <>
              <span aria-hidden className="hidden h-5 w-px bg-line sm:block" />
              <Link href="/dashboard" className="btn-ghost !py-1.5 text-xs" title="Back to your interview history" aria-label="Dashboard">
                <LayoutDashboard size={14} /> <span className="hidden sm:inline">Dashboard</span>
              </Link>
              <Link href={`/replay/${roomId}`} className="btn-ghost !py-1.5 text-xs" title="Replay this session and generate a report" aria-label="Replay and report">
                <Film size={14} /> <span className={crowded ? "hidden min-[1440px]:inline" : "hidden sm:inline"}>Replay &amp; report</span>
              </Link>
              <button onClick={() => void endInterview()} disabled={ending || ended} className="btn-ghost !py-1.5 text-xs text-rose-300" title="Close the room for everyone" aria-label="End interview">
                <Power size={14} /> <span className="hidden sm:inline">End interview</span>
              </button>
            </>
          )}
        </div>
      </header>

      {(captionsOn || ai?.on) && !ended && <CaptionBar lines={says.filter((l) => !(l.role === (isOwner ? "interviewer" : "candidate") && l.by === identity.name)).slice(-2)} />}

      {ask && !ended && (isOwner || ask.at !== dismissedAsk) && (
        <div role="status" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-brand/30 bg-brand/10 px-4 py-2 text-center text-sm text-slate-100">
          <span>
            <span className="font-semibold text-brand-soft">{isOwner ? "You asked:" : "Interviewer asks:"}</span> {ask.q}
          </span>
          <button type="button" onClick={isOwner ? clearAsk : () => setDismissedAsk(ask.at)} className="text-xs text-brand-soft underline">
            {isOwner ? "Clear" : "Dismiss"}
          </button>
        </div>
      )}

      {ended && (
        <div role="alert" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-center text-sm text-amber-200">
          The interviewer has ended this interview. Thank you! Your code stays visible here (read-only).
          <Link href={isOwner ? "/dashboard" : "/"} className="underline">{isOwner ? "Dashboard" : "Home"}</Link>
        </div>
      )}

      <div className="flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line bg-bg px-3 py-2 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <label htmlFor="problem" className="sr-only">
            Problem
          </label>
          {canControl ? (
            <select
              id="problem"
              disabled={ended}
              value={custom && !problemId ? "__custom" : problemId ?? ""}
              onChange={(e) => changeProblem(e.target.value)}
              className="max-w-[11rem] truncate rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs text-slate-200 focus:border-brand/60 focus:outline-none sm:max-w-none"
            >
              <option value="">Free coding</option>
              {PROBLEMS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} ({p.difficulty})
                </option>
              ))}
              <option value="__custom">{custom && !problemId ? `Custom: ${custom.title}` : "Custom problem…"}</option>
            </select>
          ) : (
            <span className="max-w-[14rem] truncate rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs text-slate-300" title="The interviewer chooses the problem">
              {problem ? `${problem.title} (${problem.difficulty})` : custom ? custom.title : "Waiting for the interviewer to pick a problem"}
            </span>
          )}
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
            disabled={busyNow || !editor || (!problem && !custom?.suite) || ended}
            className="btn-primary !py-1.5 text-xs"
            title={problem || custom?.suite ? "Grade against hidden tests" : "Pick a problem to submit"}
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
            {tab === "problem" && <div className="h-full overflow-auto"><ProblemPanel problem={problem ?? null} custom={custom} /></div>}
            {tab === "console" && <ConsolePanel run={lastRun} stdin={stdin} onStdin={setStdin} running={busyNow && busy?.kind === "run"} />}
            {tab === "notes" && isOwner && <NotesPanel roomId={roomId} initial={details} />}
            {tab === "copilot" && isOwner && (
              <div className="h-full space-y-3 overflow-auto p-3">
                <AiOwnerPanel ai={ai} says={says} onStart={startAi} onStop={stopAi} disabled={ended} />
                <CopilotPanel
                roomId={roomId}
                onSend={sendAsk}
                sentQ={ask?.q ?? null}
                getContext={() => ({
                  code: ydoc.getText("code").toString(),
                  language,
                  problemTitle: problem?.title ?? custom?.title,
                  problemStatement: problem?.statement ?? custom?.statement,
                })}
                />
              </div>
            )}
            {tab === "tests" && <TestsPanel result={lastGrade} grading={busyNow && busy?.kind === "grade"} />}
          </div>
        </aside>
      </div>
      {ai && (aiTalking || dockKept) && !isOwner && !ended && <AiCandidateDock key={ai.run} ai={ai} says={says} roomId={roomId} name={identity.name} driver={aiDriver} getContext={aiContext} onSay={onSay} onDone={finishAi} onClose={() => setDockKept(false)} />}
      {customOpen && canControl && <CustomProblemDialog roomId={roomId} minutes={limitMin} initial={custom} onCancel={() => setCustomOpen(false)} onSave={saveCustom} />}
    </div>
  );
}

function TimerChip({ startedAt, now, limitMin, canStart, onStart }: { startedAt: number | null; now: number; limitMin: number | null; canStart: boolean; onStart: () => void }) {
  if (!startedAt) {
    return canStart ? (
      <button onClick={onStart} aria-label="Start timer" className="btn-ghost !py-1.5 text-xs" title={limitMin ? `Start the ${limitMin} minute timer` : "Start the interview timer"}>
        <Timer size={14} /> <span className="hidden sm:inline">Start timer</span>
      </button>
    ) : null;
  }
  const elapsed = Math.max(0, now - startedAt);
  const limit = limitMin ? limitMin * 60_000 : null;
  const over = limit !== null && elapsed >= limit;
  const warn = limit !== null && !over && elapsed >= limit * 0.9;
  const tone = over ? "border-rose-400/40 text-rose-300" : warn ? "border-amber-300/40 text-amber-200" : "border-line text-slate-200";
  return (
    <span className={`flex items-center gap-1.5 rounded-md border bg-bg px-2.5 py-1 font-mono text-xs ${tone}`} role="timer" title={over ? "Time limit reached" : "Elapsed time"}>
      <Timer size={13} /> {formatClock(elapsed)}
      {limit !== null && <span className="text-subtle">/ {formatClock(limit)}</span>}
      {over && <span className="ml-1 font-semibold">Time&apos;s up</span>}
    </span>
  );
}

function CustomProblemDialog({ roomId, minutes, initial, onCancel, onSave }: { roomId: string; minutes: number | null; initial: CustomProblem | null; onCancel: () => void; onSave: (c: CustomProblem) => void }) {
  const { token } = useAuth();
  const [title, setTitle] = useState(initial?.title ?? "");
  const [statement, setStatement] = useState(initial?.statement ?? "");
  const [input, setInput] = useState(initial?.input ?? "");
  const [output, setOutput] = useState(initial?.output ?? "");
  const [extra, setExtra] = useState<Pick<CustomProblem, "difficulty" | "constraints" | "examples" | "suite" | "tests"> | null>(
    initial?.suite ? { difficulty: initial.difficulty, constraints: initial.constraints, examples: initial.examples, suite: initial.suite, tests: initial.tests } : null
  );
  const [topic, setTopic] = useState("");
  const [diff, setDiff] = useState<"Easy" | "Medium" | "Hard">("Medium");
  const [genBusy, setGenBusy] = useState(false);
  const [genErr, setGenErr] = useState<string | null>(null);
  const ok = title.trim().length > 0 && statement.trim().length > 0;
  const field = "w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm text-white placeholder:text-subtle focus:border-brand/60 focus:outline-none focus:ring-2 focus:ring-brand/30";

  const generate = async () => {
    setGenBusy(true);
    setGenErr(null);
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ roomId, topic, difficulty: diff, minutes }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Generation failed (${res.status}).`);
      const p = data.problem as CustomProblem;
      setTitle(p.title);
      setStatement(p.statement);
      setInput(p.input);
      setOutput(p.output);
      setExtra({ difficulty: p.difficulty, constraints: p.constraints, examples: p.examples, suite: p.suite, tests: p.tests });
    } catch (e) {
      setGenErr((e as Error).message);
    } finally {
      setGenBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Custom problem">
      <form
        className="card w-full max-w-lg space-y-3 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (ok)
            onSave({
              title: title.trim().slice(0, 100),
              statement: statement.trim().slice(0, 4000),
              input: input.trim().slice(0, 1000),
              output: output.trim().slice(0, 1000),
              ...(extra ?? {}),
            });
        }}
      >
        <h2 className="text-lg font-semibold text-white">Custom problem</h2>
        <div className="space-y-2 rounded-lg border border-brand/30 bg-brand/5 p-3">
          <p className="text-xs font-medium text-white">Generate with AI</p>
          <p className="text-xs text-muted">Describe what you want. The AI writes the problem and a reference solution; the server runs it to verify the hidden tests before you share anything.</p>
          <div className="flex gap-2">
            <input className={field} value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={300} placeholder="e.g. sliding window on strings" aria-label="Topic" disabled={genBusy} />
            <select className={`${field} !w-28 shrink-0`} value={diff} onChange={(e) => setDiff(e.target.value as typeof diff)} aria-label="Difficulty" disabled={genBusy}>
              <option>Easy</option>
              <option>Medium</option>
              <option>Hard</option>
            </select>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="min-h-4 text-xs text-muted" role="status">
              {genBusy ? "Writing the problem and verifying tests (up to a minute)…" : genErr ? <span className="text-red-300">{genErr}</span> : extra?.suite ? <span className="text-accent">✓ {extra.tests} verified hidden tests attached. Edit the text below if you like.</span> : ""}
            </span>
            <button type="button" onClick={generate} disabled={genBusy || topic.trim().length < 3} className="btn-ghost shrink-0 !py-1.5 text-xs">
              {genBusy ? "Generating…" : extra?.suite ? "Regenerate" : "Generate"}
            </button>
          </div>
        </div>
        <p className="text-xs text-muted">Or write your own. Hand-written problems can be run with custom input; automatic grading needs the AI generator or a built-in problem.</p>
        <input className={field} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} placeholder="Title, for example: Design an LRU cache" />
        <textarea className={`${field} h-32 resize-y`} value={statement} onChange={(e) => setStatement(e.target.value)} maxLength={4000} placeholder="Problem statement" />
        <textarea className={`${field} h-16 resize-y`} value={input} onChange={(e) => setInput(e.target.value)} maxLength={1000} placeholder="Input format (optional)" />
        <textarea className={`${field} h-16 resize-y`} value={output} onChange={(e) => setOutput(e.target.value)} maxLength={1000} placeholder="Expected output (optional)" />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onCancel} className="btn-ghost text-xs">Cancel</button>
          <button type="submit" disabled={!ok || genBusy} className="btn-primary text-xs">Share with candidate</button>
        </div>
      </form>
    </div>
  );
}

function parseCustom(v: unknown): CustomProblem | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.title !== "string" || typeof o.statement !== "string" || !o.title || !o.statement) return null;
  return {
    title: o.title.slice(0, 100),
    statement: o.statement.slice(0, 4000),
    input: typeof o.input === "string" ? o.input.slice(0, 1000) : "",
    output: typeof o.output === "string" ? o.output.slice(0, 1000) : "",
    difficulty: o.difficulty === "Easy" || o.difficulty === "Medium" || o.difficulty === "Hard" ? o.difficulty : undefined,
    constraints: Array.isArray(o.constraints) ? o.constraints.filter((c) => typeof c === "string").slice(0, 6).map((c) => String(c).slice(0, 200)) : undefined,
    examples: Array.isArray(o.examples)
      ? o.examples
          .map((e) => e as Record<string, unknown>)
          .filter((e) => typeof e?.input === "string" && typeof e?.output === "string")
          .slice(0, 3)
          .map((e) => ({ input: String(e.input).slice(0, 1500), output: String(e.output).slice(0, 1500) }))
      : undefined,
    suite: typeof o.suite === "string" && o.suite.length < 60_000 ? o.suite : undefined,
    tests: typeof o.tests === "number" ? o.tests : undefined,
  };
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
