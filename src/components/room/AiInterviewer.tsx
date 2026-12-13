"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bot, Mic, Send, Square } from "lucide-react";
import { createRecognizer, speak, stopSpeaking, sttSupported, ttsSupported, type Recognizer } from "@/lib/speech";
import type { SayLine } from "./VoiceControls";

/** Shared in the room's meta map, so everyone sees whether the AI interviewer is running. */
export interface AiState {
  on: boolean;
  maxTurns: number;
  focus: string;
  at: number;
  /** Stable id of one interview run (the start time). Lines are tagged with it so old runs never count. */
  run: number;
  done: boolean;
}

export function parseAi(v: unknown): AiState | null {
  const o = v as Partial<AiState> | undefined;
  if (!o || typeof o !== "object" || typeof o.at !== "number") return null;
  return {
    on: o.on === true,
    maxTurns: typeof o.maxTurns === "number" ? Math.min(Math.max(Math.round(o.maxTurns), 3), 15) : 8,
    focus: typeof o.focus === "string" ? o.focus.slice(0, 200) : "",
    at: o.at,
    run: typeof o.run === "number" ? o.run : o.at,
    done: o.done === true,
  };
}

/** Only the lines of the current interview run, so earlier runs and plain captions never inflate the count. */
const runLines = (says: SayLine[], ai: AiState | null) => (ai ? says.filter((s) => s.run === ai.run) : []);
const aiLines = (says: SayLine[], ai: AiState | null) => runLines(says, ai).filter((s) => s.role === "ai");

/** Interviewer side: start or stop the AI interviewer, and watch the conversation. */
export function AiOwnerPanel({ ai, says, onStart, onStop, disabled }: { ai: AiState | null; says: SayLine[]; onStart: (maxTurns: number, focus: string) => void; onStop: () => void; disabled?: boolean }) {
  const [turns, setTurns] = useState(8);
  const [focus, setFocus] = useState("");
  const running = !!ai?.on;
  const asked = Math.min(aiLines(says, ai).length, ai?.maxTurns ?? 0);
  const convo = runLines(says, ai).filter((s) => s.role === "ai" || s.role === "candidate").slice(-8);
  const field = "w-full rounded-lg border border-line bg-bg px-3 py-2 text-xs text-white placeholder:text-subtle focus:border-brand/60 focus:outline-none focus:ring-2 focus:ring-brand/30";

  return (
    <div className="space-y-3 rounded-lg border border-brand/30 bg-brand/5 p-3">
      <div className="flex items-center gap-2">
        <Bot size={15} className="text-brand-soft" />
        <p className="text-sm font-medium text-white">AI voice interviewer</p>
      </div>
      <p className="text-xs text-muted">
        Starts a spoken interview with the candidate. They hear the questions and answer out loud (or type). You do not need to be here. Share the room code and review the transcript and report afterwards.
      </p>
      {!running ? (
        <>
          <input className={field} value={focus} onChange={(e) => setFocus(e.target.value)} maxLength={200} placeholder="Optional focus, e.g. complexity and edge cases" aria-label="Interview focus" />
          <div className="flex items-center gap-2">
            <select className={`${field} !w-auto`} value={turns} onChange={(e) => setTurns(Number(e.target.value))} aria-label="Number of questions">
              {[4, 6, 8, 10, 12].map((n) => (
                <option key={n} value={n}>
                  {n} questions
                </option>
              ))}
            </select>
            <button type="button" disabled={disabled} onClick={() => onStart(turns, focus.trim())} className="btn-primary flex-1 text-xs">
              {ai?.done ? "Run another AI interview" : "Start AI interviewer"}
            </button>
          </div>
        </>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-accent">
            Running · {asked} of {ai!.maxTurns} questions asked
          </span>
          <button type="button" onClick={onStop} className="btn-ghost inline-flex items-center gap-1.5 !py-1.5 text-xs">
            <Square size={12} /> Stop
          </button>
        </div>
      )}
      {ai?.done && !running && <p className="text-xs text-accent">The AI interview finished. Open the replay and report to review it.</p>}
      {convo.length > 0 && (
        <ul className="max-h-48 space-y-1.5 overflow-auto border-t border-line pt-2 text-xs">
          {convo.map((l, i) => (
            <li key={l.t + ":" + i}>
              <span className={l.role === "ai" ? "text-accent" : "text-amber-200"}>{l.role === "ai" ? "AI" : l.by}:</span> <span className="text-slate-300">{l.text}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type Phase = "idle" | "speaking" | "listening" | "thinking" | "done" | "error";

interface Ctx {
  code: string;
  language: string;
  problemTitle?: string;
  problemStatement?: string;
}

/** Candidate side: speaks the AI's questions, listens for the answer, and sends it on. Runs only in the candidate's browser. */
export function AiCandidateDock({ ai, says, roomId, name, driver, getContext, onSay: emitSay, onDone, onClose }: { ai: AiState; says: SayLine[]; roomId: string; name: string; driver: boolean; getContext: () => Ctx; onSay: (l: SayLine) => void; onDone: () => void; onClose: () => void }) {
  const [complete, setComplete] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [err, setErr] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [interim, setInterim] = useState("");
  const [started, setStarted] = useState(false);
  const rec = useRef<Recognizer | null>(null);
  const alive = useRef(true);
  const busy = useRef(false);
  const aiRef = useRef(ai);
  aiRef.current = ai;
  const saysRef = useRef<SayLine[]>([]);
  saysRef.current = runLines(says, ai);
  const lastText = useRef("");
  // Every line this dock speaks is tagged with the run it belongs to.
  const onSay = useCallback((l: SayLine) => emitSay({ ...l, run: aiRef.current.run }), [emitSay]);
  const sttOk = sttSupported();

  const stopListening = useCallback(() => {
    rec.current?.stop();
    rec.current = null;
    setInterim("");
  }, []);

  const history = () => saysRef.current.filter((s) => s.role === "ai" || s.role === "candidate").map((s) => ({ role: s.role === "ai" ? "ai" : "candidate", text: s.text }));

  const listen = useCallback(() => {
    if (!alive.current) return;
    setPhase("listening");
    if (!sttOk) return;
    stopListening();
    const r = createRecognizer({
      continuous: false,
      onInterim: setInterim,
      onFinal: (text) => {
        if (!alive.current || busy.current) return;
        stopListening();
        void answer(text);
      },
      onEnd: () => {
        // Browsers end a listening session after a pause with no speech; keep listening until the candidate answers.
        if (alive.current && !busy.current && rec.current === r) setTimeout(() => alive.current && !busy.current && r?.start(), 300);
      },
      onError: (c) => {
        if (c === "not-allowed" || c === "service-not-allowed") {
          setErr("Microphone access is blocked, so type your answers below instead.");
          stopListening();
        }
      },
    });
    rec.current = r;
    r?.start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sttOk, stopListening]);

  const turn = useCallback(
    async (text: string) => {
      if (busy.current || !alive.current) return;
      busy.current = true;
      lastText.current = text;
      setErr(null);
      setPhase("thinking");
      const hist = history();
      const turnIndex = saysRef.current.filter((s) => s.role === "ai").length;
      try {
        const res = await fetch("/api/ai-interview", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ roomId, text, history: hist, turn: turnIndex, maxTurns: aiRef.current.maxTurns, focus: aiRef.current.focus, ...getContext() }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `The AI interviewer could not answer (${res.status}).`);
        if (!alive.current) return;
        onSay({ t: Date.now(), role: "ai", by: "AI interviewer", text: String(data.say) });
        setPhase("speaking");
        await speak(String(data.say));
        busy.current = false;
        if (data.done) {
          setComplete(true);
          setPhase("done");
          onDone();
        } else if (alive.current) listen();
      } catch (e) {
        busy.current = false;
        setErr((e as Error).message);
        setPhase("error");
      } finally {
        if (phase !== "speaking") busy.current = false;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [roomId, getContext, onSay, onDone, listen]
  );

  async function answer(text: string) {
    const t = text.trim().slice(0, 600);
    if (!t || busy.current) return;
    onSay({ t: Date.now(), role: "candidate", by: name, text: t });
    setTyped("");
    await turn(t);
  }

  const begin = () => {
    setStarted(true);
    const resumed = saysRef.current.some((s) => s.role === "ai");
    void turn(resumed ? "(The candidate reconnected and is ready to continue.)" : "");
  };

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      stopListening();
      stopSpeaking();
    };
  }, [stopListening]);

  // The interviewer stopped the AI.
  useEffect(() => {
    if (!ai.on && started && !complete) {
      alive.current = false;
      stopListening();
      stopSpeaking();
      setPhase("done");
    }
  }, [ai.on, started, complete, stopListening]);

  const lastAi = [...saysRef.current].reverse().find((s) => s.role === "ai");
  const status: Record<Phase, string> = {
    idle: "Ready when you are",
    speaking: "The interviewer is speaking…",
    listening: sttOk ? "Listening. Answer out loud, or type below." : "Type your answer below.",
    thinking: "Thinking…",
    done: complete ? "Interview complete. Thank you!" : "The AI interviewer was stopped.",
    error: "Something went wrong",
  };

  // Only ONE participant drives the interview (the lowest id among candidates). Anyone else watching must not
  // ask questions or say thank-you, or the same interview would be advanced once per open tab.
  if (!driver) {
    if (!ai.on) return null;
    return (
      <div role="status" className="fixed bottom-4 left-1/2 z-40 w-[min(94vw,28rem)] -translate-x-1/2 rounded-2xl border border-line bg-surface/95 p-3 text-center text-xs text-slate-300 shadow-2xl backdrop-blur">
        The AI interviewer is talking with another participant.
      </div>
    );
  }

  return (
    <div role="dialog" aria-label="AI interviewer" className="fixed bottom-4 left-1/2 z-40 w-[min(94vw,34rem)] -translate-x-1/2 rounded-2xl border border-brand/40 bg-surface/95 p-4 shadow-2xl backdrop-blur">
      <div className="flex items-center gap-2">
        <span className={`grid h-8 w-8 place-items-center rounded-full bg-brand/20 text-brand-soft ${phase === "speaking" ? "animate-pulse" : ""}`}>
          <Bot size={16} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-white">AI interviewer</p>
          <p className="text-xs text-muted" role="status">{status[phase]}</p>
        </div>
        {phase === "listening" && sttOk && <Mic size={16} className="animate-pulse text-accent" aria-label="Microphone is on" />}
      </div>

      {!started ? (
        <div className="mt-3 space-y-2">
          <p className="text-xs text-slate-300">
            The interviewer asked an AI to talk with you while you work. It will ask about your approach and your code, and you can answer by voice
            {ttsSupported() ? "" : " (this browser cannot read questions aloud, so you will see them as text)"}
            {sttOk ? "" : " or by typing (this browser cannot listen, so type your answers)"}.
          </p>
          <button type="button" onClick={begin} className="btn-primary w-full text-xs">Start voice interview</button>
        </div>
      ) : (
        <>
          {lastAi && <p className="mt-3 rounded-lg bg-bg p-3 text-sm text-slate-100">{lastAi.text}</p>}
          {interim && <p className="mt-2 text-xs italic text-muted">{interim}…</p>}
          {err && (
            <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-red-400/30 bg-red-400/10 p-2 text-xs text-red-200" role="alert">
              <span>{err}</span>
              {phase === "error" && (
                <button type="button" className="shrink-0 underline" onClick={() => void turn(lastText.current)}>
                  Retry
                </button>
              )}
            </div>
          )}
          {phase === "done" && (
            <button type="button" onClick={onClose} className="btn-ghost mt-3 w-full text-xs">
              Close
            </button>
          )}
          {phase !== "done" && (
            <form
              className="mt-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                stopListening();
                void answer(typed);
              }}
            >
              <input value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={600} placeholder="Type an answer…" aria-label="Type your answer" disabled={phase === "thinking" || phase === "speaking"} className="w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm text-white placeholder:text-subtle focus:border-brand/60 focus:outline-none focus:ring-2 focus:ring-brand/30 disabled:opacity-50" />
              <button type="submit" disabled={!typed.trim() || phase === "thinking" || phase === "speaking"} className="btn-primary !px-3" aria-label="Send answer">
                <Send size={14} />
              </button>
            </form>
          )}
        </>
      )}
    </div>
  );
}
