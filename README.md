<div align="center">

# CodeRoom

**Real-time collaborative coding interviews with sandboxed execution, session replay and AI feedback.**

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
| Accounts, interview history, dashboards | Planned |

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
   └─ /api/report  ─► analyze replay + verify grade signatures ─► Gemini / Groq ─► validated JSON
```

- **Hidden tests never reach the browser.** They live in `src/server/problem-tests.json`, are used only in API routes, and
  the production client bundle was checked to contain none of them.
- **Grade proofs.** `/api/grade` signs `(room, problem, language, code hash, verdict, passed/total, time)` with
  `SIGNING_SECRET`. The report ignores any grade event whose signature does not verify or that was replayed.
- **Reports are advisory.** Facts (verdicts, timings, run counts, paste volume) are computed, not generated. The model only
  writes prose, sees the code as untrusted data, and its JSON output is validated. Without a key you get a rule-based report.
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
Add `GEMINI_API_KEY` or `GROQ_API_KEY` to `.env.local` for AI-written reports.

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
| `GEMINI_API_KEY` / `GROQ_API_KEY` | web (server) | Optional, for AI reports |
| `DATA_DIR`, `ALLOWED_ORIGINS`, `REPLAY_ALLOW_ORIGIN` | sync | Persistent disk path, allowed web origin |

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Web, sync server and runner together |
| `npm test` | Web/sync/grading/report suites, then the runner suite |
| `npm run typecheck` / `npm run build` | Strict TypeScript, production build |

### Deploying

- **Web:** Vercel. Set the variables above.
- **Sync server:** needs a long-lived WebSocket process **and a persistent disk** mounted at `DATA_DIR` (Fly.io volume,
  Railway volume, a VM). Free tiers with ephemeral disks lose recordings on restart. Terminate TLS so browsers use `wss://`.
- **Runner:** a VM with Docker or a host that allows unprivileged namespaces. Run it as a non-root user. `docker-compose.yml`
  is for local use: Docker's default seccomp profile blocks `unshare`, so inside it the container itself is the only boundary
  and code there **can reach the network**. Do not expose that configuration publicly.

## Limits and honesty

- Accounts and interview history are not built; rooms are anonymous capability links.
- Verified: unit and integration tests, local browser end-to-end (two users, run, submit, replay, report), runner isolation
  checks on Linux. Not verified: real Gemini/Groq calls, the Docker backend, Windows, deployed hosts.
- The default model names are env-overridable (`GEMINI_MODEL`, `GROQ_MODEL`); check them against current provider docs.

## Measured (2-vCPU sandbox, everything on one machine, `node scripts/loadtest.mjs`)

- Runner, 60 Python runs at concurrency 8 (runner concurrency 2): 85 req/s, p50 88 ms, p95 119 ms, no failures.
- Sync server, 20 rooms x 4 clients: every edit reached the other 3 clients with p50 0.1 ms, p95 1.1 ms (loopback, so network latency is not included).
- Per-IP WebSocket cap (`MAX_CONN_PER_IP`, default 30) rejected connections beyond 30 from one address, as designed.

## Project layout

```
src/app            Routes: landing, /room/[id], /replay/[id], /api/{run,grade,report}
src/components     Landing, room workspace, replay view
src/lib            Room ids, languages, problems (public), starters
src/server         Judge, grader, signing, rate limit, runner client, report, hidden tests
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
- [ ] Accounts, interview history, team workspaces (Supabase)

## License

MIT, see [LICENSE](LICENSE).
