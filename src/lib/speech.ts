// Thin wrappers over the browser's built-in speech APIs (no server, no cost).
// Recognition works in Chrome, Edge and Safari; speech synthesis works almost everywhere.
/* eslint-disable @typescript-eslint/no-explicit-any */

const win = () => (typeof window === "undefined" ? undefined : (window as any));

export const sttSupported = () => !!(win()?.SpeechRecognition || win()?.webkitSpeechRecognition);
export const ttsSupported = () => !!win()?.speechSynthesis && typeof win()?.SpeechSynthesisUtterance === "function";

export interface Recognizer {
  start(): void;
  stop(): void;
}

export function createRecognizer(o: {
  lang?: string;
  continuous?: boolean;
  onFinal: (text: string) => void;
  onInterim?: (text: string) => void;
  onEnd?: () => void;
  onError?: (code: string) => void;
}): Recognizer | null {
  const Ctor = win()?.SpeechRecognition || win()?.webkitSpeechRecognition;
  if (!Ctor) return null;
  const rec = new Ctor();
  rec.lang = o.lang || (typeof navigator !== "undefined" && navigator.language) || "en-US";
  rec.continuous = o.continuous ?? true;
  rec.interimResults = !!o.onInterim;
  rec.onresult = (ev: any) => {
    let interim = "";
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const r = ev.results[i];
      const text = String(r[0]?.transcript ?? "").trim();
      if (!text) continue;
      if (r.isFinal) o.onFinal(text);
      else interim += text + " ";
    }
    if (interim) o.onInterim?.(interim.trim());
  };
  rec.onerror = (ev: any) => o.onError?.(String(ev?.error ?? "error"));
  let running = false;
  rec.onend = () => {
    running = false;
    o.onEnd?.();
  };
  return {
    start() {
      if (running) return;
      running = true;
      try {
        rec.start();
      } catch {
        running = false;
      }
    },
    stop() {
      running = false;
      try {
        rec.stop();
      } catch {}
    },
  };
}

let current: any = null;

/** Speaks text aloud and resolves when finished (or after a safety timeout, since some browsers never fire `end`). */
export function speak(text: string, lang?: string): Promise<void> {
  const w = win();
  if (!ttsSupported()) return Promise.resolve();
  w.speechSynthesis.cancel();
  return new Promise((resolve) => {
    const u = new w.SpeechSynthesisUtterance(text);
    u.lang = lang || navigator.language || "en-US";
    u.rate = 1;
    const voices: any[] = w.speechSynthesis.getVoices?.() ?? [];
    const pick = voices.find((v) => v.lang?.startsWith((u.lang as string).slice(0, 2)) && /natural|google|samantha|aria|jenny/i.test(v.name)) ?? voices.find((v) => v.lang?.startsWith((u.lang as string).slice(0, 2)));
    if (pick) u.voice = pick;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (current === u) current = null;
      resolve();
    };
    const timer = setTimeout(finish, Math.max(4000, text.length * 120));
    u.onend = finish;
    u.onerror = finish;
    current = u;
    w.speechSynthesis.speak(u);
  });
}

export function stopSpeaking() {
  try {
    win()?.speechSynthesis?.cancel();
  } catch {}
  current = null;
}
