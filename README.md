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

> **Status:** Phase 1 shipped (live rooms). Sandboxed multi-language execution, grading, replay and AI reports are on the
> [roadmap](#roadmap). Nothing below is claimed as working unless it is marked **Live**.

## Features

| Feature | Status |
| --- | --- |
| Live collaborative editor (Monaco + Yjs CRDT), multi-cursor presence | **Live** |
| Unguessable room codes, join by link or code | **Live** |
| Shared JavaScript execution in a terminable Web Worker (3 s timeout, 64 KB output cap) | **Live** |
| Shared language selection, output visible to every participant | **Live** |
| Multi-language Docker sandbox behind a Redis job queue | Planned (Phase 3) |
| Problem bank and hidden test grading | Planned (Phase 4) |
| Event-sourced session replay and AI interview report | Planned (Phase 5) |

## Architecture

```
Browser (Next.js 16 + Monaco)
   │  Yjs updates + awareness over WebSocket
   ▼
Sync server (Node, ws + y-protocols)  ──►  in-memory CRDT doc per room
   │
   ├──► Run request ─► Redis queue ─► Docker sandbox     (Phase 3)
   ├──► Event log (Postgres) ───────► Session replay      (Phase 5)
   └──► Replay + test results ──────► AI report           (Phase 5)
```

**Why CRDTs?** Two people typing at the same position converge to the same text without a central lock or last-writer-wins
data loss. This is covered by an automated test (`tests/sync.test.mjs`) that fires conflicting concurrent inserts from two
clients and asserts both documents converge, then verifies a late joiner receives the full state.

**Execution safety (current).** JavaScript runs in a Web Worker that is terminated on timeout, with `fetch`, `XMLHttpRequest`,
`WebSocket` and nested workers disabled. This is best-effort isolation for a client-side runner, **not** a security boundary.
Untrusted multi-language code will run in network-less, resource-limited containers in Phase 3.

## Getting started

Requires Node.js 20+.

```bash
git clone https://github.com/ArunChandrasekar07/CodeRoom.git
cd CodeRoom
cp .env.example .env.local
npm install
npm run dev        # web on :3000, sync server on :1234
```

Open http://localhost:3000, create a room, and open the same URL in a second window to see live collaboration.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Web app and sync server together |
| `npm run build` / `npm start` | Production build and serve |
| `npm run typecheck` | Strict TypeScript check |
| `npm test` | CRDT convergence, late-joiner and health-check tests |

### Deploying

- **Web:** deploy to Vercel (set `NEXT_PUBLIC_SYNC_URL=wss://your-sync-host`).
- **Sync server:** a long-lived WebSocket process, so it cannot run on serverless functions. Use `server/Dockerfile` on
  Fly.io, Railway or Render, and terminate TLS in front of it so the browser connects over `wss://`.

## Project layout

```
src/app            Next.js routes (landing, /room/[id])
src/components     UI: landing sections, room workspace, editor binding
src/lib            Room ids, language templates, JS runner
server/            Yjs sync server (+ Dockerfile)
tests/             Node test runner suites
```

## Roadmap

- [x] **Phase 1:** live rooms, CRDT editor, presence, JS runner
- [ ] **Phase 2:** Supabase auth, interview history, persistent rooms
- [ ] **Phase 3:** Docker sandbox service, Redis queue, CPU/memory/PID/network limits, load test (k6)
- [ ] **Phase 4:** problem bank, hidden tests, per-case timing
- [ ] **Phase 5:** event-sourced replay with timeline scrubber, LLM-written report

## License

MIT, see [LICENSE](LICENSE).
