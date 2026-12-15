"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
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
  onInCall,
  crowded,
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
  /** Tells the room header when this person is in the call (the header gets crowded with the paste chip). */
  onInCall?: (inCall: boolean) => void;
  /** Header is crowded (paste chip + live call): on narrow laptops the call-state button keeps only its icon. */
  crowded?: boolean;
}) {
  const call = useVoiceCall(awareness, myId);
  const inCallCb = useRef(onInCall);
  inCallCb.current = onInCall;
  useEffect(() => inCallCb.current?.(call.inCall), [call.inCall]);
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
  // Who turned the call on decides how loud we are. The interviewer starting it asks the candidate to join (big banner with a Join
  // button). A candidate starting it is only a small passing note for the interviewer, who can use the Voice button when ready.
  const interviewerCalling = call.callers.find((c) => c.role === "interviewer");
  const showInvite = role === "candidate" && !call.inCall && !!interviewerCalling && !dismissedCall && !disabled;
  const [toast, setToast] = useState<string | null>(null);
  const seenCallers = useRef<Set<number> | null>(null);
  // The note and its 5 s timer live outside the effect: the effect re-runs on every roster change, and its cleanup used to
  // cancel the timer, so a caller who left right after joining left the note stuck on screen.
  const toastFor = useRef<{ id: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const clearToast = () => {
    if (toastFor.current) clearTimeout(toastFor.current.timer);
    toastFor.current = null;
    setToast(null);
  };
  useEffect(() => {
    const now = new Set(call.callers.map((c) => c.id));
    const known = seenCallers.current;
    seenCallers.current = now;
    if (toastFor.current && !now.has(toastFor.current.id)) clearToast(); // they already left: nothing to announce any more
    if (known === null) return; // people already in the call when the page opened are not announced
    const fresh = call.callers.filter((c) => !known.has(c.id) && !(role === "candidate" && c.role === "interviewer"));
    if (fresh.length === 0 || call.inCall) return;
    if (toastFor.current) clearTimeout(toastFor.current.timer);
    setToast(`${fresh[0].name} turned on the voice call`);
    toastFor.current = { id: fresh[0].id, timer: setTimeout(clearToast, 5000) };
  }, [call.callers, call.inCall, role]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (toastFor.current) clearTimeout(toastFor.current.timer); }, []);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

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
            <span className={crowded ? "hidden min-[1320px]:inline" : "hidden lg:inline"}>{call.muted ? "Muted" : call.peers.length ? "Live" : "Waiting…"}</span>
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
      {mounted &&
        createPortal(
          <>
            {showInvite && interviewerCalling && (
              <div role="alert" data-testid="call-invite" className="fixed inset-x-0 top-[4.5rem] z-[60] mx-auto flex w-[min(92vw,30rem)] items-center gap-3 rounded-xl border border-brand/40 bg-surface px-4 py-3 shadow-2xl shadow-black/50">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand/15 text-brand-soft">
                  <Mic size={16} />
                </span>
                <span className="min-w-0 flex-1 text-sm text-slate-100">
                  <b className="font-semibold">{interviewerCalling.name}</b> turned on the voice call.
                  <span className="mt-0.5 block text-xs text-muted">Press Join to talk. Your microphone stays off until you do.</span>
                </span>
                <button type="button" onClick={() => void call.join()} className="btn-primary !px-4 !py-1.5 text-xs">
                  Join
                </button>
                <button type="button" onClick={() => setDismissedCall(true)} aria-label="Dismiss" className="shrink-0 rounded-md px-1.5 text-muted hover:text-slate-200">
                  ✕
                </button>
              </div>
            )}
            {toast && !showInvite && (
              <div role="status" data-testid="call-toast" className="fixed inset-x-0 top-[4.5rem] z-[60] mx-auto w-fit max-w-[92vw] rounded-full border border-line bg-surface px-4 py-1.5 text-xs text-slate-200 shadow-xl shadow-black/40">
                <Mic size={12} className="mr-1.5 inline text-accent" />
                {toast}
              </div>
            )}
          </>,
          document.body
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
