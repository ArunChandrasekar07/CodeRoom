"use client";

import { useEffect, useRef, useState } from "react";
import { Captions, Headphones, Mic, MicOff, PhoneOff } from "lucide-react";
import type { Awareness } from "y-protocols/awareness";
import { createRecognizer, sttSupported, type Recognizer } from "@/lib/speech";
import { useVoiceCall } from "./useVoiceCall";

export interface SayLine {
  t: number;
  role: "ai" | "interviewer" | "candidate";
  by: string;
  text: string;
  /** Which AI interview run this line belongs to (AiState.run); absent for plain captions. */
  run?: number;
}

/** Plays the other person's audio. Kept mounted for the whole call. */
function RemoteAudio({ stream }: { stream: MediaStream }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);
  return <audio ref={ref} autoPlay playsInline />;
}

export function VoiceControls({
  awareness,
  myId,
  role,
  name,
  captionsOn,
  onCaptions,
  onSay,
  disabled,
  captionsLocked,
}: {
  awareness: Awareness | null;
  myId: number;
  role: "interviewer" | "candidate";
  name: string;
  captionsOn: boolean;
  onCaptions: (on: boolean) => void;
  onSay: (line: SayLine) => void;
  disabled?: boolean;
  /** True while the AI interviewer runs: captions are paused for everyone so no microphone transcribes the AI or the candidate. */
  captionsLocked?: boolean;
}) {
  const call = useVoiceCall(awareness, myId);
  const [capErr, setCapErr] = useState<string | null>(null);
  // Offer to join when someone else starts the call; dismissed until the call empties and someone starts a new one.
  const [dismissedCall, setDismissedCall] = useState(false);
  const sttOk = sttSupported();
  const say = useRef(onSay);
  say.current = onSay;
  // The parent passes fresh callbacks on every render. Keep them in refs so a re-render (timer ticks, cursors, new captions)
  // never tears down and restarts the speech recogniser, which would cut words off mid-sentence.
  const setCaptions = useRef(onCaptions);
  setCaptions.current = onCaptions;

  // Live captions: the browser listens to YOUR microphone and shares what you said as text, so both sides (and the replay) get a transcript.
  useEffect(() => {
    if (!captionsOn) return;
    let stopped = false;
    const rec: Recognizer | null = createRecognizer({
      continuous: true,
      onFinal: (text) => say.current({ t: Date.now(), role, by: name, text: text.slice(0, 300) }),
      onEnd: () => {
        if (!stopped) setTimeout(() => !stopped && rec?.start(), 250); // the browser ends sessions on silence; keep going
      },
      onError: (c) => {
        if (c === "not-allowed" || c === "service-not-allowed") {
          setCapErr("Microphone access was blocked for captions.");
          stopped = true;
          setCaptions.current(false);
        }
      },
    });
    rec?.start();
    return () => {
      stopped = true;
      rec?.stop();
    };
  }, [captionsOn, role, name]);

  useEffect(() => {
    if (call.callers.length === 0) setDismissedCall(false);
  }, [call.callers.length]);
  const showInvite = !call.inCall && call.callers.length > 0 && !dismissedCall && !disabled;

  const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-xs font-medium text-slate-200 transition hover:border-brand/50 disabled:opacity-50";
  const err = call.error || capErr;

  return (
    <div className="flex items-center gap-1.5">
      {!call.inCall ? (
        <button type="button" onClick={call.join} disabled={disabled} className={btn} title="Talk to the other person in this room" aria-label="Join voice call">
          <Headphones size={14} />
          <span className="hidden lg:inline">Voice</span>
        </button>
      ) : (
        <>
          <button type="button" onClick={call.toggleMute} className={`${btn} ${call.muted ? "border-red-400/50 text-red-300" : "border-accent/50 text-accent"}`} aria-label={call.muted ? "Unmute" : "Mute"} aria-pressed={call.muted}>
            {call.muted ? <MicOff size={14} /> : <Mic size={14} />}
            <span className="hidden lg:inline">{call.muted ? "Muted" : call.peers.length ? "Live" : "Waiting…"}</span>
          </button>
          <button type="button" onClick={call.leave} className={btn} aria-label="Leave voice call" title="Leave the call">
            <PhoneOff size={14} />
          </button>
        </>
      )}
      {sttOk && (
        <button type="button" onClick={() => { setCapErr(null); onCaptions(!captionsOn); }} disabled={disabled || captionsLocked} className={`${btn} ${captionsOn ? "border-brand/60 text-brand-soft" : ""}`} aria-pressed={captionsOn} aria-label="Toggle live captions" title={captionsLocked ? "Captions are paused while the AI interviewer is running" : "Turn what you say into shared captions and a transcript"}>
          <Captions size={14} />
          <span className="hidden lg:inline">Captions</span>
        </button>
      )}
      {showInvite && (
        <div role="alert" data-testid="call-invite" className="fixed left-1/2 top-16 z-50 flex w-[min(94vw,26rem)] -translate-x-1/2 items-center gap-3 rounded-xl border border-accent/40 bg-surface/95 px-3 py-2.5 text-sm text-slate-100 shadow-2xl backdrop-blur">
          <Mic size={16} className="shrink-0 text-accent" />
          <span className="min-w-0 flex-1">
            <b className="font-semibold">{call.callers[0].name}</b> turned on the voice call.
            <span className="block text-xs text-muted">Join to talk. Your microphone only turns on when you press Join.</span>
          </span>
          <button type="button" onClick={() => void call.join()} className="shrink-0 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-bg">
            Join
          </button>
          <button type="button" onClick={() => setDismissedCall(true)} aria-label="Dismiss" className="shrink-0 rounded-md px-1.5 text-muted hover:text-slate-200">
            ✕
          </button>
        </div>
      )}
      {call.peers.map((p) => (
        <RemoteAudio key={p.id} stream={p.stream} />
      ))}
      {err && (
        <button type="button" onClick={() => { call.dismissError(); setCapErr(null); }} className="max-w-[16rem] truncate rounded-md border border-red-400/30 bg-red-400/10 px-2 py-1 text-[11px] text-red-200" title={err}>
          {err}
        </button>
      )}
    </div>
  );
}

export function CaptionBar({ lines }: { lines: SayLine[] }) {
  if (lines.length === 0) return null;
  return (
    <div aria-live="polite" data-testid="caption-bar" className="shrink-0 border-b border-line bg-black/40 px-4 py-1.5 text-center text-xs text-slate-200">
      {lines.slice(-2).map((l, i) => (
        <p key={l.t + ":" + i} className="truncate">
          <span className={l.role === "ai" ? "text-accent" : l.role === "interviewer" ? "text-brand-soft" : "text-amber-200"}>{l.role === "ai" ? "AI interviewer" : l.by}:</span> {l.text}
        </p>
      ))}
    </div>
  );
}
