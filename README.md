<div align="center">

# CodeRoom

**Real-time collaborative coding interviews with sandboxed execution, voice, session replay and AI feedback.**

![Next.js](https://img.shields.io/badge/Next.js-16-000?logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Yjs](https://img.shields.io/badge/CRDT-Yjs-7c8cff)
![CI](https://github.com/ArunChandrasekar07/CodeRoom/actions/workflows/ci.yml/badge.svg)

</div>

CodeRoom is a CoderPad-style interview platform. An interviewer opens a room, shares the link, and both people edit the same
code live with cursors, run it, and see shared output. No signup is required to join.

## What works today

| Feature | Status |
| --- | --- |
| Live collaborative editor (Monaco + Yjs CRDT), multi-cursor presence | **Live** |
| Unguessable room codes, join by link or code, recent rooms (browser-local) | **Live** |
| Runner service: JS, TS, Python, Java, C++ with no network, CPU/memory/process limits, output cap, queue backpressure | **Live** |
| 5 problems with server-only hidden tests, verdicts AC / WA / TLE / RE / OLE / CE | **Live** |
| HMAC-signed grade proofs, so report generation can reject forged results | **Live** |
| Durable per-room event log (survives restarts), session replay with scrubber | **Live** |
| AI report (Gemini or Groq) with rule-based fallback; advisory only, no hire / no-hire verdict | **Live** |
| AI problem generator with sandbox-verified hidden tests, and an interviewer-only AI copilot | **Live** |
| In-room voice call (WebRTC), live captions with a transcript, and an AI voice interviewer | **Live** |
| Accounts (email + Google), interviewer dashboard, saved replays and reports, delete-on-demand; owner-only data enforced by Postgres row level security | **Live** |

## Architecture

```
Browser (Next.js 16 + Monaco + Yjs)
   │  Yjs updates + awareness (WebSocket)
   ▼
Sync server (server/)  ──► append-only JSONL event log per room (DATA_DIR)  ──► GET /replay/:room
   ▲
   │ replay fetch
Next.js API routes (src/app/api)
   ├─ /api/run     ─┐
   ├─ /api/grade   ─┴─► Runner service (runner/): queue ─► sandboxed process or Docker container
   ├─ /api/generate     ─► LLM drafts problem ─► reference solution run in the runner ─► sealed tests
   ├─ /api/copilot      ─► LLM suggests follow-ups from the candidate's code (owner only)
   ├─ /api/ai-interview ─► one spoken-style AI interviewer turn (rate-limited, live rooms only)
   └─ /api/report  ─► analyze replay + verify grade signatures ─► Gemini / Groq ─► validated JSON

Browser A  ◄── WebRTC audio (peer to peer) ──►  Browser B
        signalling = SDP/ICE messages carried in Yjs awareness through the same sync server
```

- **Hidden tests never reach the browser.** They live in `src/server/problem-tests.json`, are used only in API routes, and
  the production client bundle was checked to contain none of them.
- **Grade proofs.** `/api/grade` signs `(room, problem, language, code hash, verdict, passed/total, time)` with
  `SIGNING_SECRET`. The report ignores any grade event whose signature does not verify or that was replayed.
- **Reports are advisory.** Facts (verdicts, timings, run counts, paste volume) are computed, not generated. The model only
  writes prose, sees the code as untrusted data, and its JSON output is validated. Without a key you get a rule-based report.
- **Voice stack.** Audio is peer to peer (WebRTC), so no media passes through any server and the sync server gained no new code. Signalling messages (offer, answer, with ICE candidates bundled in) travel through the Yjs awareness channel; the peer with the lower client ID makes the offer. Only Google STUN is configured, no TURN relay, so very strict networks can fail to connect. Speech to text and text to speech use the browser's built-in Web Speech API (no cost, no audio uploaded by CodeRoom). Spoken lines are appended to the same event log as everything else (`say` events), which is why they replay and reach the report for free.
- **Execution safety.** The local backend wraps each run in new user, network and PID namespaces with `ulimit` caps and
  refuses to start without them unless `RUNNER_ALLOW_WEAK_ISOLATION=1`. The Docker backend uses no network, cgroup limits, a
  read-only filesystem and dropped capabilities. Both need a host that supports them (see Deploying).

## Getting started

Requires Node.js 22+ (for `node --env-file-if-exists`). Python 3, a JDK and g++ are needed locally to run those languages.

```bash
git clone https://github.com/ArunChandrasekar07/CodeRoom.git
cd CodeRoom
npm install
npm run dev        # creates .env.local with random secrets, then starts web :3000, sync :1234, runner :8080
```

Open http://localhost:3000, start a room, open the same URL in a second window, pick a problem and submit.
Add `GEMINI_API_KEY`, `GROQ_API_KEY` or `OPENROUTER_API_KEY` to `.env.local` for AI-written reports.

If `npm run dev` stops with "user/network namespaces are unavailable", your OS blocks `unshare`. Run the runner through
Docker, or for local experiments only set `RUNNER_ALLOW_WEAK_ISOLATION=1` (code then runs **with** network access).

### Configuration

Copy `.env.example` for the full list. The ones you must set in production:

| Variable | Where | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SYNC_URL` | web | `wss://` URL of the sync server |
| `RUNNER_URL`, `RUNNER_SECRET` | web + runner | Where the runner is and the shared bearer secret |
| `SIGNING_SECRET` | web | Signs grade proofs (falls back to `RUNNER_SECRET`) |
| `SYNC_HTTP_URL` | web (server) | HTTP base of the sync server for reports |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | web | Project URL + publishable key, enables sign-in |
| `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` | web (server) | Lets delete also remove the recording (service key is secret) |
| `GEMINI_API_KEY` / `GROQ_API_KEY` / `OPENROUTER_API_KEY` | web (server) | Optional, tried in that order (so a quota error on one falls through to the next): AI reports, problem generator, copilot, AI interviewer |
| `GEMINI_MODEL`, `GROQ_MODEL`, `OPENROUTER_MODEL` | web (server) | Optional model overrides (Gemini models are auto-discovered if the default is retired) |
| `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` | sync | Where recordings are stored (or use `DATA_DIR` on a persistent disk) |
| `ALLOWED_ORIGINS`, `REPLAY_ALLOW_ORIGIN` | sync | Optional: restrict to your web origin |

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Web, sync server and runner together |
| `npm test` | Web/sync/grading/report suites, then the runner suite |
| `npm run typecheck` / `npm run build` | Strict TypeScript, production build |
| `bash tests/rls/run.sh` | Row level security tests against a throwaway local Postgres (not in CI) |
| `node scripts/mock-supabase.mjs` | Offline stand-in for Supabase to run the whole stack locally |

### Deploying with Vercel + Supabase + Render only

1. **Supabase** (stores recordings): create a project, open SQL Editor, paste `supabase/schema.sql`, Run. Then
   Project Settings > API Keys: copy the **Project URL** and the **secret key** (`sb_secret_...`, or the legacy `service_role` key).
2. **Render** (sync server + runner): New > Blueprint > select this repo (it reads `render.yaml`). Fill in `SUPABASE_URL`,
   `SUPABASE_SERVICE_KEY`, and `RUNNER_SECRET` (any long random string; keep a copy). Deploy and note both service URLs.
3. **Vercel** (web): import the repo and set `NEXT_PUBLIC_SYNC_URL=wss://<sync>.onrender.com`,
   `SYNC_HTTP_URL=https://<sync>.onrender.com`, `RUNNER_URL=https://<runner>.onrender.com`, `RUNNER_SECRET` (same value),
   `SIGNING_SECRET` (another random string) and `GEMINI_API_KEY`. Deploy.
4. **Accounts:** in Vercel also set `NEXT_PUBLIC_SUPABASE_URL` (Project URL), `NEXT_PUBLIC_SUPABASE_ANON_KEY` (the
   **publishable** key) and `SUPABASE_SERVICE_KEY` (the **secret** key, never public), then redeploy. In Supabase go to
   Authentication > URL Configuration: set **Site URL** to your Vercel URL and add `https://<your-app>.vercel.app/**` under
   Redirect URLs. For quick testing you can turn off Authentication > Sign In / Providers > Email > "Confirm email".
   Google sign-in is optional: enable it under Authentication > Sign In / Providers > Google (needs a Google Cloud OAuth client).
5. Optional hardening: on the sync service set `ALLOWED_ORIGINS=https://<your-app>.vercel.app`.

Notes for this setup:

- Render's free tier sleeps after idle time, so the first request can take about a minute. Use a paid instance, or ping
  `/healthz`, before a real interview.
- On Render the runner cannot use namespaces, so submitted code runs as the unprivileged user `nobody` (it cannot read the
  runner's secrets, and process/CPU/memory/time/output limits apply) **but can reach the network**. Fine for a portfolio demo;
  for untrusted public traffic use a VM with Docker (`runner/Dockerfile`, `RUNNER_BACKEND=docker`).
- A 512 MB free instance may be tight for Java compilation. If Java runs fail, move the runner to a larger instance.
- Without Supabase, the sync server falls back to files in `DATA_DIR`, which needs a persistent disk.
- `docker-compose.yml` is for local use only (the container is the only boundary and code there can reach the network).

## SEO and social sharing

Favicon (`<>` mark, `.ico` + SVG + Apple touch icon), web manifest, 1200x630 Open Graph and Twitter card (85 KB, small enough for
WhatsApp), canonical URL, `robots.txt`, `sitemap.xml` and JSON-LD are built in. The public origin comes from
`NEXT_PUBLIC_SITE_URL` (or Vercel's production URL); set it if you add a custom domain. Invite links (`/room/...`) show the
same card when pasted in chat apps and are `noindex`. Unknown URLs get a branded 404, errors get a friendly retry page, and
common wrong paths (`/join/<id>`, `/signin`, `/app`, ...) redirect to the right place.

## Limits and honesty

- Candidates join anonymous rooms by link (capability URLs). Only interviewers have accounts. Anyone with a room link can open its replay, so treat links as private.
- The Supabase store and the sign-in flow are tested against a mock Supabase (plus the SQL policies against real Postgres), not a live Supabase project; the Render blueprint is not yet deployed.
- Verified: unit and integration tests, local browser end-to-end (two users, run, submit, replay, report), runner isolation
  checks on Linux. Not verified: real Gemini/Groq calls, the Docker backend, Windows, deployed hosts.
- Voice: the WebRTC call, captions and AI interviewer are tested in a real browser with fake audio devices and stubbed speech APIs. Real speech accuracy depends on the browser (recognition works in Chrome, Edge, Safari), and there is no TURN relay, so a call may not connect on strict networks. The AI interviewer and generator were tested with mocked model replies, not live Gemini/Groq output.
- The default model names are env-overridable (`GEMINI_MODEL`, `GROQ_MODEL`); check them against current provider docs.

## Measured (2-vCPU sandbox, everything on one machine, `node scripts/loadtest.mjs`)

- Runner, 60 Python runs at concurrency 8 (runner concurrency 2, namespace isolation): 50 req/s, p50 132 ms, p95 321 ms, no failures, no 429s.
- Sync server, 20 rooms x 4 clients: every edit reached the other 3 clients with p50 0.1 ms, p95 0.7 ms (loopback, so network latency is not included).
- Per-IP WebSocket cap (`MAX_CONN_PER_IP`, default 30): of 80 test clients from one address, 30 connected and the rest were rejected, as designed (the sync figure above is for those 30).

## Project layout

```
src/app            Routes: landing, /room/[id], /replay/[id], /api/{run,grade,report,generate,copilot,ai-interview}
src/components     Landing, room workspace, voice call + captions, AI interviewer, replay view
src/lib            Room ids, languages, problems (public), starters, speech helpers
src/server         Judge, grader, signing, rate limit, runner client, report, LLM client, problem generator, copilot, AI interviewer, hidden tests
server/            Yjs sync server with durable event log (+ Dockerfile)
runner/            Sandboxed execution service (+ Dockerfile)
scripts/           Hidden-test generator, env bootstrap
tests/             Node test runner suites
```

## Roadmap

- [x] Live rooms, CRDT editor, presence
- [x] Sandboxed multi-language runner
- [x] Problem bank, hidden tests, signed verdicts
- [x] Durable event log, replay, AI report
- [x] Accounts, interview history, owner-only data
- [x] Shareable read-only report links
- [x] AI problem generator with verified hidden tests, interviewer AI copilot
- [x] In-room voice call, live captions and transcript, AI voice interviewer
- [ ] TURN relay for strict networks
- [ ] Team workspaces

## License

MIT, see [LICENSE](LICENSE).

## Room access model

Only interviewers sign in. A room exists only if an interviewer created it from the home page or dashboard (a row in `interviews`). Typing any other code in the valid format is rejected: the room page 404s, `/api/rooms/:id`, `/api/run`, `/api/grade` refuse it, and the sync server rejects the WebSocket. Candidates join anonymously with the invite link. Replays and reports are owner-only. This requires `SUPABASE_SERVICE_KEY` on Vercel and `SUPABASE_URL` + `SUPABASE_SERVICE_KEY` on the Render sync service.

**Ending an interview:** the owner's room has an **End interview** button. It closes the room (candidates connected live become read-only, new joins see "This interview has ended", run/grade/WebSocket refuse). The owner keeps the replay and report and can **Reopen** it. If Supabase auth is configured but `SUPABASE_SERVICE_KEY` is missing, the web app fails closed (errors) instead of opening every room. Run the whole `supabase/schema.sql` again to add the `ended_at` column.

## Interview tools

- **Names and roles:** candidates enter their name once when they open the invite link; the interviewer joins under their account name. Avatars are labelled interviewer / candidate.
- **Private notes and scorecard:** an owner-only Notes tab (ratings, recommendation, free text) autosaves to the interview row under owner-only row security. The candidate never receives it.
- **Timer:** set a time limit (30/45/60/90 min) when creating or editing an interview, then press Start timer in the room. Everyone sees the clock; it turns amber and then red.
- **Interviewer-only problem choice,** including a **custom problem** (title and statement shared with the candidate; hand-written problems are run-only, grading needs a built-in or AI-generated problem). This is enforced in the interface; the shared document itself is not a security boundary.
- **AI problem generator:** describe a topic and difficulty. The model writes the problem, a Python reference solution and test *inputs*. The server runs the reference solution in the sandbox: it is rejected if it disagrees with its own examples, and the expected outputs come from that run, not from the model. Tests the reference cannot answer are dropped, and at least 4 must survive. The verified suite is encrypted (AES-256-GCM, bound to the room) before it enters the shared room state, so candidates can submit against it but cannot read it.
- **AI copilot:** an owner-only tab that reads the candidate's current code and suggests observations and follow-up questions. It is on demand and rate-limited. Each suggested question has a **Send to candidate** button that shows it as a banner on the candidate's screen (and marks it on the replay); everything else stays private. Both AI features are interviewer-only on the server and need at least one of `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`.
- **Voice:** a **Voice** button in the room header starts a peer-to-peer WebRTC call (signalling over the Yjs awareness channel, Google STUN only, no TURN, so very strict networks may fail to connect). **Captions** turns your speech into shared captions and a transcript using the browser's built-in speech recognition (Chrome, Edge, Safari). Transcript lines are stored in the session log, show in the replay, and feed the AI report; they are never part of the public report.
- **AI voice interviewer:** from the AI tab the interviewer picks a focus and 4 to 12 questions and starts it. The candidate's browser speaks each question, listens for the spoken answer (or takes a typed one), and calls `POST /api/ai-interview`, which is rate-limited per IP and per room and only works for a live room. It resumes after a refresh and stops when the interviewer stops it or the question limit is reached.
- **Live notices** for the interviewer: candidate joined or left, and large pastes.
- **Share a report:** on the replay page, create a revocable read-only link (`/r/<token>`) with the report and scorecard. Notes and code are never included.
- **Edit later:** change title, candidate and time limit from the dashboard.

Run the whole `supabase/schema.sql` again to add `duration_min`, `notes`, `scorecard` and `share_token`. The share page needs `SUPABASE_SERVICE_KEY` on Vercel.
