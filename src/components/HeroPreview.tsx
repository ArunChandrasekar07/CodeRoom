"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Interactive, scripted preview of the editor for the landing hero.
 * Nothing here talks to a server: it types a solution, then "runs" it so visitors can see the product loop.
 */
const CODE = [
  "function twoSum(nums, target) {",
  "  const seen = new Map();",
  "  for (let i = 0; i < nums.length; i++) {",
  "    const need = target - nums[i];",
  "    if (seen.has(need)) return [seen.get(need), i];",
  "    seen.set(nums[i], i);",
  "  }",
  "}",
].join("\n");

const TESTS = [
  { name: "basic", ms: 2 },
  { name: "duplicates", ms: 1 },
  { name: "no solution", ms: 1 },
];

const KEYWORDS = /\b(function|const|let|for|if|return|new)\b/g;

function Highlight({ line }: { line: string }) {
  const parts: React.ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  KEYWORDS.lastIndex = 0;
  while ((m = KEYWORDS.exec(line))) {
    if (m.index > last) parts.push(line.slice(last, m.index));
    parts.push(
      <span key={m.index} className="text-brand-soft">
        {m[0]}
      </span>,
    );
    last = m.index + m[0].length;
  }
  if (last < line.length) parts.push(line.slice(last));
  // colour the function name
  return <>{parts.map((p, i) => (typeof p === "string" ? <Name key={i} text={p} /> : p))}</>;
}

function Name({ text }: { text: string }) {
  const i = text.indexOf("twoSum");
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <span className="text-accent">twoSum</span>
      {text.slice(i + 6)}
    </>
  );
}

type RunState = "idle" | "running" | "done";

export function HeroPreview() {
  // Start fully rendered so the page is complete without JS / with reduced motion.
  const [n, setN] = useState(CODE.length);
  const [run, setRun] = useState<RunState>("done");
  const [passed, setPassed] = useState(TESTS.length);
  const timers = useRef<number[]>([]);
  const typing = useRef(false);
  const userRan = useRef(false);

  const clear = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };
  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };

  const doRun = useCallback(() => {
    clear();
    typing.current = false;
    setN(CODE.length);
    setRun("running");
    setPassed(0);
    TESTS.forEach((_, i) => later(() => setPassed(i + 1), 650 + i * 450));
    later(() => setRun("done"), 650 + TESTS.length * 450);
  }, []);

  const start = useCallback(() => {
    clear();
    userRan.current = false;
    typing.current = true;
    setRun("idle");
    setPassed(0);
    setN(0);
    let i = 0;
    const tick = () => {
      if (!typing.current) return;
      i += 1 + (CODE[i] === " " ? 1 : 0);
      if (i >= CODE.length) {
        setN(CODE.length);
        typing.current = false;
        later(() => {
          if (!userRan.current) doRun();
        }, 900);
        return;
      }
      setN(i);
      later(tick, CODE[i] === "\n" ? 150 : 16 + ((i * 7) % 16));
    };
    later(tick, 700);
  }, [doRun]);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    start();
    return clear;
  }, [start]);

  const lines = CODE.slice(0, n).split("\n");
  const total = CODE.split("\n").length;
  const typingNow = n < CODE.length;
  const busy = run === "running";

  return (
    <div className="relative mx-auto mt-16 w-full max-w-4xl animate-rise text-left [animation-delay:200ms]">
      <div className="hero-glow absolute -inset-x-10 -top-10 h-72 rounded-full bg-brand/20 blur-[110px]" aria-hidden />
      <div className="hero-tilt relative overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_30px_120px_-30px_rgba(124,140,255,0.4)]">
        <div className="flex items-center justify-between border-b border-line bg-elevated/60 px-4 py-3">
          <div className="flex items-center gap-1.5" aria-hidden>
            <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
          </div>
          <span className="font-mono text-xs text-muted">k7x-m2q-p9d · two-sum.js</span>
          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 font-mono text-[10px] text-subtle sm:flex">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" /> 2 online
            </span>
            <div className="flex -space-x-2">
              <span title="Arun · interviewer" className="grid h-6 w-6 place-items-center rounded-full border-2 border-surface bg-brand text-[10px] font-bold text-bg">A</span>
              <span title="Rahul · candidate" className="grid h-6 w-6 place-items-center rounded-full border-2 border-surface bg-accent text-[10px] font-bold text-bg">R</span>
            </div>
          </div>
        </div>
        <div className="grid md:grid-cols-[1fr_260px]">
          <pre className="min-h-[216px] overflow-hidden p-5 font-mono text-[13px] leading-6 text-slate-300" aria-label="Code editor preview">
            <code>
              {Array.from({ length: total }, (_, i) => {
                const text = lines[i];
                const isCursor = typingNow && i === lines.length - 1;
                const showFlag = !typingNow ? i === 3 : isCursor;
                return (
                  <div key={i} className="whitespace-pre">
                    <span className="inline-block w-5 select-none text-subtle">{i + 1}</span>
                    {text !== undefined && <Highlight line={text} />}
                    {showFlag && text !== undefined && (
                      <>
                        <span className="ml-1 inline-block rounded bg-brand px-1.5 text-[10px] font-semibold text-bg">Arun</span>
                        <span className="inline-block h-4 w-0.5 translate-y-0.5 animate-blink bg-brand" />
                      </>
                    )}
                  </div>
                );
              })}
            </code>
          </pre>
          <div className="border-t border-line bg-bg/60 p-5 font-mono text-xs md:border-l md:border-t-0">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-muted">OUTPUT</span>
              {run === "done" ? (
                <span className="rounded bg-accent/15 px-2 py-0.5 text-accent">12 ms</span>
              ) : (
                <span className="rounded bg-elevated px-2 py-0.5 text-subtle">{busy ? "running" : "ready"}</span>
              )}
            </div>
            <p className="min-h-5 text-slate-300">
              {run === "done" ? "[ 0, 1 ]" : busy ? <span className="text-muted">Running in sandbox…</span> : <span className="text-subtle">Press Run</span>}
            </p>
            <p className="mt-6 text-muted">TESTS</p>
            <ul className="mt-2 space-y-1.5">
              {TESTS.map((t, i) => {
                const ok = i < passed;
                return (
                  <li key={t.name} className={`flex justify-between transition-colors duration-300 ${ok ? "text-accent" : "text-subtle"}`}>
                    <span>{ok ? "✓" : "○"} {t.name}</span>
                    <span>{ok ? `${t.ms}ms` : "–"}</span>
                  </li>
                );
              })}
            </ul>
            <button
              type="button"
              onClick={() => {
                userRan.current = true;
                doRun();
              }}
              disabled={busy}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-line bg-elevated px-3 py-2 text-xs font-medium text-white transition hover:border-brand/60 hover:bg-brand/10 disabled:cursor-wait disabled:opacity-60"
            >
              {busy ? "Running…" : run === "done" ? "↻ Run again" : "▶ Run"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
