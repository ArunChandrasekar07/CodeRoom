<div align="center">

# CodeRoom

**Real-time collaborative coding interviews: shared editor, sandboxed execution, voice, AI interviewer, integrity signals, session replay and AI feedback.**

[**Live demo → coderoomx.vercel.app**](https://coderoomx.vercel.app)

![Next.js](https://img.shields.io/badge/Next.js-16-000?logo=nextdotjs)
![React](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Yjs](https://img.shields.io/badge/CRDT-Yjs-7c8cff)
![CI](https://github.com/ArunChandrasekar07/CodeRoom/actions/workflows/ci.yml/badge.svg)

</div>

CodeRoom is a CoderPad-style interview platform. An interviewer signs in, creates a room and shares the link. The candidate
opens it with no account, and both edit the same code live with cursors, run it in a sandbox, talk over built-in voice, and
get a replayable record of the whole session plus an advisory AI report.

**One room = one interviewer + one candidate**, like a real interview.

## Contents

[Features](#features) · [How an interview runs](#how-an-interview-runs) · [Architecture](#architecture) · [Getting started](#getting-started) · [Deploying](#deploying-vercel--supabase--render) · [Testing](#testing) · [Limits](#limits-and-honesty) · [Layout](#project-layout) · [Roadmap](#roadmap)

## Features

### The room

| Feature | Details |
| --- | --- |
| Live collaborative editor | Monaco + Yjs CRDT, multi-cursor presence, avatars labelled interviewer / candidate |
| One candidate per room | A second candidate sees "This room already has a candidate". The same person can refresh or reopen the link; the seat frees as soon as they leave. The interviewer is never blocked |
| Sandboxed execution | JavaScript, TypeScript, Python, Java and C++ with no network, CPU / memory / process limits, output cap and queue backpressure |
| Problems | 5 built-in problems with server-only hidden tests, verdicts AC / WA / TLE / RE / OLE / CE, custom problems, and AI-generated problems with sandbox-verified tests |
| Timer | 30 / 45 / 60 / 90 min limit; everyone sees the clock, which turns amber then red |
| End / reopen | **End interview** closes the room (the candidate becomes read-only, new joins see "interview has ended"); the owner keeps the replay and can reopen it |
| Works on phones | The room, paste log and call popups are laid out for phone-width screens |

### Talking

| Feature | Details |
| --- | --- |
| Voice call | Peer-to-peer WebRTC; signalling travels through the Yjs awareness channel, so no media passes through any server |
| Call popups | When the interviewer starts a call, the candidate gets a clear **Join** banner. When the candidate starts one, the interviewer only sees a small note that disappears after 5 s, or at once if they leave |
| Live captions | Browser speech recognition shared as captions plus a transcript. Your own words are not echoed back to you, and captions pause for everyone while the AI interviewer runs |
| AI voice interviewer | The interviewer picks a focus and 4, 6, 8, 10 or 12 questions. The candidate's browser speaks each question and listens for the answer (or takes a typed one). Every question is asked **and answered**, then the AI gives one closing thank-you. It resumes after a refresh and the interviewer can stop it any time |

### Integrity

| Feature | Details |
| --- | --- |
| Paste detection | When the candidate pastes 40+ characters from **outside** the editor, the interviewer sees a "N pasted" chip, a log of who pasted what size and when, and a short live notice. Code copied or cut inside the editor is not flagged. Pastes show as markers in the replay and feed the report. Pasting is not blocked: blocking is unreliable and hurts legitimate use, so CodeRoom makes it visible instead |
| Signed grades | `/api/grade` signs each verdict with HMAC; the report ignores grade events whose signature does not verify |
| Hidden tests stay hidden | Tests never reach the browser; AI-generated suites are encrypted (AES-256-GCM, bound to the room) before entering shared state |
| Live notices | Candidate joined / left, large pastes |

### After the interview

| Feature | Details |
| --- | --- |
| Session replay | Durable per-room event log. The replay has a scrubber, play / speed controls and markers for runs, submissions, notes, spoken lines and pastes. The marker panel is resizable (drag, keyboard or double-click to reset) |
| AI report | Facts (verdicts, timings, run counts, paste volume) are computed; the model only writes prose and is advisory with no hire / no-hire verdict. Without an AI key you get a rule-based report |
| Private notes and scorecard | Owner-only ratings, recommendation and free text, saved under owner-only row-level security |
| Shareable report | Revocable read-only link (`/r/<token>`) with the report and scorecard. Notes and code are never included |
| Dashboard | Interview history, edit title / candidate / time limit, reopen, delete on demand |

### Interviewer-only AI tools

- **Problem generator:** describe a topic and difficulty. The model drafts the problem, a Python reference solution and test *inputs*. The server runs the reference in the sandbox, rejects it if it contradicts its own examples, takes expected outputs from that run (not from the model), and needs at least 4 surviving tests.
- **Copilot:** reads the candidate's current code and suggests observations and follow-ups. A **Send to candidate** button shows a chosen question as a banner on the candidate's screen (and marks it on the replay). Everything else stays private.
- **Provider fallback:** Gemini, then Groq, then OpenRouter, so a quota error on one falls through to the next. Groq's JSON mode is retried without it if the model rejects it, and falls back to a second model.

## How an interview runs

1. Interviewer signs in (email or Google), creates an interview, optionally sets a time limit, and copies the invite link.
2. Candidate opens the link, types their name, and lands in the room. Only one candidate can hold the seat.
3. They pick or generate a problem, code together, run and submit. Hidden tests grade server-side.
4. Voice, captions or the AI interviewer run alongside. The interviewer sees paste signals and writes private notes.
5. The interviewer ends the interview, opens **Replay & report**, generates the report and optionally shares a read-only link.

## Architecture

```
Browser (Next.js 16 + Monaco + Yjs)
   │  Yjs updates + awareness (WebSocket)
   ▼
Sync server (server/)  ──► per-room event log (Supabase table, or JSONL in DATA_DIR)  ──► GET /replay/:room (owner only)
   ▲
   │ replay fetch
Next.js API routes (src/app/api)
   ├─ /api/run          ─┐
   ├─ /api/grade        ─┴─► Runner service (runner/): queue ─► sandboxed process or Docker container
   ├─ /api/generate         ─► LLM drafts problem ─► reference solution run in the runner ─► sealed tests
   ├─ /api/copilot          ─► LLM suggests follow-ups from the candidate's code (owner only)
   ├─ /api/ai-interview     ─► one spoken-style AI interviewer turn (rate-limited, live rooms only)
   ├─ /api/report           ─► analyze replay + verify grade signatures ─► Gemini / Groq / OpenRouter ─► validated JSON
   └─ /api/rooms, /api/interviews ─► room existence, access and interview metadata (Supabase, row-level security)

Browser A  ◄── WebRTC audio (peer to peer) ──►  Browser B
        signalling = SDP/ICE messages carried in Yjs awareness through the same sync server
```

**Design notes**

- **Room access.** Only interviewers have accounts. A room exists only if an interviewer created it (a row in `interviews`); any other code is rejected by the room page, `/api/rooms`, `/api/run`, `/api/grade` and the sync server's WebSocket. Candidates join anonymously with the invite link. Replays and reports are owner-only. If Supabase auth is configured but `SUPABASE_SERVICE_KEY` is missing, the app fails closed instead of opening every room.
- **Replay authorization.** The sync server checks the caller's login against the room's owner: `401` means the login expired (sign in again), `403` means it belongs to someone else.
- **One candidate per room.** A candidate publishes a seat claim over Yjs awareness, waits for presence to sync, and takes the seat only if no other candidate (by per-browser id) holds it. A seated candidate is never displaced; simultaneous joiners are tie-broken so exactly one wins. This check runs in the browser, so it is an interview-etiquette rule, not a security boundary.
- **Grade proofs.** `/api/grade` signs `(room, problem, language, code hash, verdict, passed/total, time)` with `SIGNING_SECRET`; replayed or forged grades are ignored by the report.
- **Reports are advisory.** The model sees the candidate's code as untrusted data and its JSON output is validated.
- **Voice stack.** Only Google STUN is configured, no TURN relay, so very strict networks can fail to connect. Speech to text and text to speech use the browser's Web Speech API (no cost; CodeRoom uploads no audio). Spoken lines are stored as `say` events in the same log, which is why they replay and reach the report.
- **Execution safety.** The local backend wraps each run in new user, network and PID namespaces with `ulimit` caps and refuses to start without them unless `RUNNER_ALLOW_WEAK_ISOLATION=1`. The Docker backend uses no network, cgroup limits, a read-only filesystem and dropped capabilities.

## Getting started

Requires Node.js 22+. Python 3, a JDK and g++ are needed locally to run those languages.

```bash
git clone https://github.com/ArunChandrasekar07/CodeRoom.git
cd CodeRoom
npm install
npm run dev        # creates .env.local with random secrets, then starts web :3000, sync :1234, runner :8080
```

Open http://localhost:3000, start a room, open the same URL in a second window, pick a problem and submit. Add
`GEMINI_API_KEY`, `GROQ_API_KEY` or `OPENROUTER_API_KEY` to `.env.local` for AI features.

If `npm run dev` stops with "user/network namespaces are unavailable", your OS blocks `unshare`. Run the runner through Docker,
or for local experiments only set `RUNNER_ALLOW_WEAK_ISOLATION=1` (code then runs **with** network access).

To run the whole stack without a real Supabase project: `node scripts/mock-supabase.mjs` is an offline stand-in.

### Configuration

Copy `.env.example` for the full list. The ones that matter in production:

| Variable | Where | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SYNC_URL` | web | `wss://` URL of the sync server |
| `SYNC_HTTP_URL` | web (server) | HTTP base of the sync server, used for reports |
| `RUNNER_URL`, `RUNNER_SECRET` | web + runner | Where the runner is, and the shared bearer secret |
| `SIGNING_SECRET` | web | Signs grade proofs (falls back to `RUNNER_SECRET`) |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | web | Project URL and publishable key; enables sign-in |
| `SUPABASE_SERVICE_KEY` | web (server) | Secret key for room checks, delete and share links. Never public |
| `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` | sync | Where recordings are stored and how room ownership is checked (or use `DATA_DIR` on a persistent disk) |
| `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY` | web (server) | Optional, tried in that order. Set them for **Production** on Vercel and redeploy after changing |
| `GEMINI_MODEL`, `GROQ_MODEL`, `OPENROUTER_MODEL` | web (server) | Optional model overrides |
| `ALLOWED_ORIGINS`, `REPLAY_ALLOW_ORIGIN` | sync | Optional: restrict to your web origin |
| `NEXT_PUBLIC_SITE_URL` | web | Public origin for share cards; set it with a custom domain |

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Web, sync server and runner together |
| `npm test` | Web / sync / grading / report suites, then the runner suite |
| `npm run typecheck` / `npm run build` | Strict TypeScript, production build |
| `bash tests/rls/run.sh` | Row-level security tests against a throwaway local Postgres (not in CI) |
| `node scripts/loadtest.mjs` | Runner and sync load test |

## Deploying (Vercel + Supabase + Render)

This is how the live demo runs.

1. **Supabase** (accounts, interviews, recordings): create a project, open SQL Editor, paste `supabase/schema.sql`, Run. Copy the
   **Project URL**, the **publishable key** and the **secret key** (`sb_secret_...`). Re-run the whole schema after upgrades: it adds
   columns idempotently (`ended_at`, `duration_min`, `notes`, `scorecard`, `share_token`).
2. **Render** (sync server + runner): New > Blueprint > select this repo (it reads `render.yaml`). Fill `SUPABASE_URL`,
   `SUPABASE_SERVICE_KEY` and `RUNNER_SECRET` (any long random string). Note both service URLs.
3. **Vercel** (web): import the repo and set `NEXT_PUBLIC_SYNC_URL=wss://<sync>.onrender.com`,
   `SYNC_HTTP_URL=https://<sync>.onrender.com`, `RUNNER_URL=https://<runner>.onrender.com`, `RUNNER_SECRET` (same value),
   `SIGNING_SECRET`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_KEY` and at least one AI key.
   Deploy.
4. In Supabase > Authentication > URL Configuration set **Site URL** to your Vercel URL and add `https://<your-app>.vercel.app/**`
   to Redirect URLs. Google sign-in is optional (Authentication > Providers > Google).
5. Optional hardening: set `ALLOWED_ORIGINS=https://<your-app>.vercel.app` on the sync service.

**Operational notes**

- Render's free tier sleeps when idle, so the first request can take about a minute. Ping `/healthz` or use a paid instance before a real interview.
- **Supabase free projects pause after a week of inactivity**, and a free account can keep only two active projects. A paused project takes sign-in down with it. Open the dashboard (or schedule a keep-alive request) so it never pauses.
- On Render the runner cannot use namespaces, so submitted code runs as the unprivileged user `nobody` with process / CPU / memory / time / output limits, **but can reach the network**. Fine for a portfolio demo; for untrusted public traffic use a VM with Docker (`runner/Dockerfile`, `RUNNER_BACKEND=docker`).
- A 512 MB free instance can be tight for Java compilation; use a larger instance if Java runs fail.
- `docker-compose.yml` is for local use only.

## Testing

| Layer | What runs | Status |
| --- | --- | --- |
| Type-check | `npm run typecheck` (strict) | clean |
| Web / sync / grading / report / AI / access | `npm run test:web` | 127 tests pass |
| Runner | `npm --prefix runner test` | 21 of 23 pass; the 2 skipped need a root runner for the sandbox-uid check |
| CI | GitHub Actions: typecheck, tests, production build on every push | green |
| Row-level security | `tests/rls/run.sh` against real Postgres | run locally, not in CI |

Beyond the automated suite, every release was also checked in a real Chromium (Playwright, fake microphone and stubbed speech
APIs, a mock Supabase): two-person rooms, one-candidate seating, paste detection on desktop and phone sizes, voice popups, header
layout at 1280 to 1920 px, captions, the AI interviewer (question counting, closing, refresh, leave and rejoin), replay and
report. Those browser scripts are not part of this repository.

## Limits and honesty

- Candidates are anonymous (capability links). Treat invite links as private. Only interviewers have accounts, and replays and reports are owner-only.
- The one-candidate rule and paste detection run in the browser. They are interview signals, not tamper-proof proctoring: someone modifying the page could bypass them. Detection is deliberately visible-only; nothing blocks pasting.
- Paste detection sees pastes into the editor, not text typed from another screen or a second device.
- Problem choice is enforced in the interface (the shared document itself is not a security boundary); the AI tools are owner-only on the server.
- Voice: no TURN relay, so a call may not connect on strict networks. Speech recognition quality depends on the browser (Chrome, Edge and Safari work).
- AI features use live Gemini / Groq / OpenRouter on the deployed app, but the automated tests use mocked model replies. Free-tier quotas apply, which is why providers fall back in order. Default model names are env-overridable; check them against current provider docs.
- Not verified: the Docker runner backend, Windows, and real phones (phone sizes were tested with browser emulation).

## Measured

Earlier measurement on a 2-vCPU sandbox, everything on one machine, `node scripts/loadtest.mjs`:

- Runner, 60 Python runs at concurrency 8 (runner concurrency 2, namespace isolation): 50 req/s, p50 132 ms, p95 321 ms, no failures.
- Sync server, 20 rooms x 4 clients: every edit reached the other 3 clients with p50 0.1 ms, p95 0.7 ms (loopback, so network latency is not included).
- Per-IP WebSocket cap (`MAX_CONN_PER_IP`, default 30): of 80 test clients from one address, 30 connected and the rest were rejected, as designed.

## Project layout

```
src/app            Routes: landing, /login, /dashboard, /room/[id], /replay/[id], /r/[token], /api/{run,grade,report,generate,copilot,ai-interview,rooms,interviews}
src/components     Landing, room workspace (RoomWorkspace, RoomFull, VoiceControls, AiInterviewer, CopilotPanel, NotesPanel), replay view, dashboard, report
src/lib            Room ids, languages, public problems, starters, scorecard, speech helpers, Supabase client
src/server         Judge, grader, signing, rate limit, runner client, report, LLM client, problem generator, copilot, AI interviewer, room access, hidden tests
server/            Yjs sync server: durable event log, owner-checked replay endpoint (+ Dockerfile)
runner/            Sandboxed execution service (+ Dockerfiles)
supabase/          schema.sql with tables and row-level security policies
scripts/           Env bootstrap, hidden-test generator, mock Supabase, load test
tests/             Node test-runner suites (+ RLS tests)
```

## Roadmap

- [x] Live rooms, CRDT editor, presence
- [x] Sandboxed multi-language runner
- [x] Problem bank, hidden tests, signed verdicts
- [x] Durable event log, replay, AI report
- [x] Accounts, interview history, owner-only data, shareable reports
- [x] AI problem generator with verified tests, interviewer copilot
- [x] Voice call, live captions, AI voice interviewer
- [x] Paste detection with interviewer log and replay markers
- [x] One interviewer + one candidate per room
- [ ] Server-enforced candidate seat
- [ ] TURN relay for strict networks
- [ ] Team workspaces

## License

MIT, see [LICENSE](LICENSE).
