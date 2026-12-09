import {
  Activity,
  Bot,
  Boxes,
  ClipboardList,
  Gauge,
  History,
  Link2,
  Lock,
  ShieldCheck,
  Users,
  Zap,
} from "lucide-react";
import type React from "react";
import { Navbar } from "@/components/Navbar";
import { RoomLauncher } from "@/components/RoomLauncher";
import { HeroPreview } from "@/components/HeroPreview";
import { Logo } from "@/components/Logo";
import { ScrollEffects } from "@/components/ScrollEffects";
import { CountUp } from "@/components/CountUp";
import { SITE_DESCRIPTION, SITE_URL } from "@/lib/site";

type Status = "Live" | "Building" | "Planned";

const features: { icon: typeof Users; title: string; body: string; status: Status }[] = [
  {
    icon: Users,
    title: "Conflict-free live editing",
    body: "Multiple cursors and instant sync built on Yjs CRDTs. Edits merge deterministically, even after network drops.",
    status: "Live",
  },
  {
    icon: Boxes,
    title: "Sandboxed multi-language runner",
    body: "JavaScript, TypeScript, Python, Java and C++ run in a separate service with no network, CPU, memory and process limits, output caps and queue backpressure.",
    status: "Live",
  },
  {
    icon: ShieldCheck,
    title: "Hidden test grading",
    body: "Five problems with server-only hidden tests. Verdicts (AC, WA, TLE, RE, CE) are signed so tampering shows up in the report.",
    status: "Live",
  },
  {
    icon: History,
    title: "Session replay",
    body: "Every edit is logged server-side. Scrub through the interview like a video with run and submit markers.",
    status: "Live",
  },
  {
    icon: Bot,
    title: "AI interview report",
    body: "Verified facts come from the replay and grader; a Gemini or Groq model writes the assessment, with a rule-based fallback. Advisory only.",
    status: "Live",
  },
  {
    icon: Zap,
    title: "Accounts and interview history",
    body: "Interviewers sign in with email or Google and keep every interview with its replay and AI report. Candidates join with a link and never need an account.",
    status: "Live",
  },
  {
    icon: ClipboardList,
    title: "Interviewer toolkit",
    body: "Private notes and a scorecard only you can see, an interview timer with a limit, a custom problem option, live join and paste notices, and End interview.",
    status: "Live",
  },
  {
    icon: Link2,
    title: "Shareable reports",
    body: "Create a revocable read-only link with the report and scorecard for a hiring manager. Your private notes and the candidate's code are never included.",
    status: "Live",
  },
  {
    icon: Lock,
    title: "Private by default",
    body: "Only rooms an interviewer created exist. Random codes do nothing, ended rooms close, and replays and history are owner-only with row-level security.",
    status: "Live",
  },
];

const steps = [
  { n: "01", title: "Create a room", body: "One click generates an unguessable room code. No signup needed to join." },
  { n: "02", title: "Code together", body: "Interviewer and candidate edit the same document with live cursors and shared output." },
  { n: "03", title: "Run and grade", body: "Execute in the sandbox, run hidden tests, and see results stream back to both sides." },
  { n: "04", title: "Review the session", body: "Replay the interview and get a structured AI report to share with the hiring team." },
];

const badge: Record<Status, string> = {
  Live: "border-accent/30 bg-accent/10 text-accent",
  Building: "border-brand/30 bg-brand/10 text-brand-soft",
  Planned: "border-line bg-elevated text-muted",
};

const roadmap = [
  { phase: "Phase 1", title: "Live rooms", items: ["Next.js app", "CRDT editor with presence", "Shared output"], done: true },
  { phase: "Phase 2", title: "Sandbox runner", items: ["5 languages", "No-network namespaces or Docker", "Queue with backpressure"], done: true },
  { phase: "Phase 3", title: "Problems and grading", items: ["5 problems", "Hidden tests", "Signed verdicts"], done: true },
  { phase: "Phase 4", title: "Replay and AI report", items: ["Durable event log", "Timeline scrubber", "LLM or rule-based report"], done: true },
  { phase: "Phase 5", title: "Accounts and history", items: ["Supabase auth", "Interview dashboard", "Owner-only data (RLS)"], done: true },
  { phase: "Phase 6", title: "Interview toolkit", items: ["Notes and scorecard", "Timer and end/reopen", "Share links, custom problems"], done: true },
];

export default function Home() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "SoftwareApplication",
            name: "CodeRoom",
            url: SITE_URL,
            applicationCategory: "DeveloperApplication",
            operatingSystem: "Web",
            description: SITE_DESCRIPTION,
            offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
            author: { "@type": "Person", name: "Arun Chandrasekar", url: "https://github.com/ArunChandrasekar07" },
          }).replace(/</g, "\\u003c"),
        }}
      />
      <Navbar />
      <ScrollEffects />
      <main>
        {/* Hero */}
        <section className="relative overflow-hidden pb-24 pt-20 sm:pt-28">
          <div className="grid-bg absolute inset-0" aria-hidden />
          <div className="container-x relative text-center">
            <p className="eyebrow animate-rise">Technical interviews, rebuilt</p>
            <h1 className="mx-auto mt-5 max-w-3xl animate-rise text-4xl font-semibold leading-[1.08] tracking-tight text-white [animation-delay:80ms] sm:text-6xl">
              Interview like you are{" "}
              <span className="bg-gradient-to-r from-brand-soft via-brand to-accent bg-clip-text text-transparent">
                sitting side by side
              </span>
            </h1>
            <p className="mx-auto mt-6 max-w-2xl animate-rise text-base leading-7 text-muted [animation-delay:140ms] sm:text-lg">
              A real-time coding interview platform with a collaborative editor, sandboxed execution, session replay and
              AI-written feedback. Built on CRDTs, not polling.
            </p>
            <div className="animate-rise [animation-delay:180ms]">
              <RoomLauncher />
            </div>
            <HeroPreview />
          </div>
        </section>

        {/* Stats */}
        <section className="border-y border-line bg-surface/40">
          <div className="container-x grid grid-cols-2 gap-px py-10 text-center sm:grid-cols-4">
            {[
              [<CountUp key="a" to={5} />, "Languages sandboxed"],
              [<CountUp key="b" to={3} suffix=" s" />, "Hard execution timeout"],
              [<CountUp key="c" to={0} />, "Signups for candidates"],
              ["CRDT", "Conflict-free sync"],
            ].map(([v, l], i) => (
              <div key={String(l)} data-reveal="" style={{ "--d": `${i * 90}ms` } as React.CSSProperties} className="px-4 py-2">
                <div className="font-mono text-2xl font-semibold text-white">{v}</div>
                <div className="mt-1 text-xs text-muted">{l}</div>
              </div>
            ))}
          </div>
        </section>

        {/* Features */}
        <section id="features" className="container-x scroll-mt-20 py-24">
          <p className="eyebrow" data-reveal="">Features</p>
          <h2 data-reveal="" style={{ "--d": "80ms" } as React.CSSProperties} className="mt-3 max-w-2xl text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            Everything a technical interview needs, nothing it does not
          </h2>
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map(({ icon: Icon, title, body, status }, i) => (
              <article key={title} data-reveal="" style={{ "--d": `${(i % 3) * 90}ms` } as React.CSSProperties} className="card group p-6 transition hover:border-brand/40 hover:bg-elevated/60">
                <div className="flex items-center justify-between">
                  <span className="grid h-10 w-10 place-items-center rounded-lg border border-line bg-bg text-brand-soft transition group-hover:border-brand/40">
                    <Icon size={19} />
                  </span>
                  <span className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] ${badge[status]}`}>{status}</span>
                </div>
                <h3 className="mt-5 text-[17px] font-semibold text-white">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted">{body}</p>
              </article>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="scroll-mt-20 border-y border-line bg-surface/30 py-24">
          <div className="container-x">
            <p className="eyebrow">How it works</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">From link to hiring signal</h2>
            <ol data-steps="" className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {steps.map((s) => (
                <li key={s.n} className="step-item relative border-l-2 border-line pl-6">
                  <span className="step-n font-mono text-sm text-brand-soft transition-colors">{s.n}</span>
                  <h3 className="mt-2 text-base font-semibold text-white">{s.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted">{s.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Architecture */}
        <section id="architecture" className="container-x scroll-mt-20 py-24">
          <p className="eyebrow">Architecture</p>
          <h2 className="mt-3 max-w-2xl text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            Designed for correctness under concurrency
          </h2>
          <div className="mt-12 grid gap-4 lg:grid-cols-[1.2fr_1fr]">
            <div data-reveal="left" className="card overflow-x-auto p-6">
              <pre className="font-mono text-[12.5px] leading-6 text-slate-300">
{`Browser (Next.js + Monaco) ──► Supabase Auth + Postgres (RLS)
   │  Yjs updates + awareness
   ▼
Sync server (WebSocket)  ──►  Room state (CRDT doc)
   │
   ├──►  Append-only event log (disk) ─► Session replay
   │
Next.js API routes
   ├──►  /api/run, /api/grade ─► Runner service (bounded queue)
   │                              no network · cpu · mem · pid limits
   └──►  /api/report ─► replay facts + signed grades ─► Gemini / Groq`}
              </pre>
            </div>
            <div className="grid gap-4">
              {[
                { icon: Activity, t: "CRDT sync", b: "Concurrent edits converge without a central lock, so interviews never lose keystrokes." },
                { icon: Gauge, t: "Bounded execution", b: "Every run has a wall-clock limit and output cap so a runaway loop cannot stall a room." },
                { icon: ShieldCheck, t: "Isolation by design", b: "Untrusted code goes to containers with no network, not to the app server." },
              ].map(({ icon: Icon, t, b }) => (
                <div key={t} data-reveal="" className="card flex gap-4 p-5">
                  <Icon size={20} className="mt-0.5 shrink-0 text-accent" />
                  <div>
                    <h3 className="text-sm font-semibold text-white">{t}</h3>
                    <p className="mt-1 text-sm leading-6 text-muted">{b}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Roadmap */}
        <section id="roadmap" className="scroll-mt-20 border-t border-line bg-surface/30 py-24">
          <div className="container-x">
            <p className="eyebrow">Roadmap</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">Shipping in public</h2>
            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {roadmap.map((r, i) => (
                <div key={r.phase} data-reveal="scale" style={{ "--d": `${(i % 3) * 90}ms` } as React.CSSProperties} className={`card p-5 ${r.done ? "border-accent/30" : ""}`}>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs text-muted">{r.phase}</span>
                    {r.done && <span className="font-mono text-[11px] text-accent">shipped</span>}
                  </div>
                  <h3 className="mt-3 text-sm font-semibold text-white">{r.title}</h3>
                  <ul className="mt-3 space-y-1.5 text-xs text-muted">
                    {r.items.map((i) => (
                      <li key={i}>– {i}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="container-x py-24 text-center" data-reveal="">
          <h2 className="mx-auto max-w-2xl text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            Open a room and invite someone in 10 seconds
          </h2>
          <div className="mt-8">
            <a href="#start" className="btn-primary h-12 px-6 text-[15px]">
              Create interview room
            </a>
          </div>
        </section>
      </main>

      <footer className="border-t border-line py-10">
        <div className="container-x flex flex-col items-center justify-between gap-4 text-sm text-muted sm:flex-row">
          <Logo size={22} />
          <p>Built by Arun Chandrasekar · VIT Vellore</p>
        </div>
      </footer>
    </>
  );
}
