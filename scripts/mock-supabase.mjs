// Tiny stand-in for Supabase (Auth + the two tables) so the whole stack can be exercised offline.
// Emulates what matters: per-user row ownership (like RLS), service-key-only recordings, email+password auth.
// Usage: node scripts/mock-supabase.mjs [port]   (anon key: "sb_publishable_mock", service key: "sb_secret_mock")
import http from "node:http";
import { randomUUID } from "node:crypto";

export const ANON = "sb_publishable_mock";
export const SERVICE = "sb_secret_mock";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (sub, email) => `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub, email, role: "authenticated", aud: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 })}.mocksig`;
const subOf = (h) => {
  const m = String(h || "").match(/^Bearer\s+[^.]+\.([^.]+)\./);
  if (!m) return null;
  try { return JSON.parse(Buffer.from(m[1], "base64url").toString()).sub ?? null; } catch { return null; }
};

export function createMock() {
  const users = new Map(); // email -> {id, email, password}
  const interviews = [];
  const updates = [];
  let uid = 0;

  const session = (u) => {
    const access_token = jwt(u.id, u.email);
    return { access_token, token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: `r-${u.id}`, user: { id: u.id, aud: "authenticated", role: "authenticated", email: u.email, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } };
  };

  const match = (r, q) => {
    for (const [k, v] of q.entries()) {
      if (["select", "order", "limit", "offset"].includes(k)) continue;
      const [op, val] = [v.slice(0, v.indexOf(".")), v.slice(v.indexOf(".") + 1)];
      const cur = r[k];
      if (op === "eq" && String(cur) !== val) return false;
      if (op === "gt" && !(Number(cur) > Number(val))) return false;
      if (op === "lt" && !(Number(cur) < Number(val))) return false;
    }
    return true;
  };

  const srv = http.createServer((req, res) => {
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*" };
    const done = (status, body, extra = {}) => {
      res.writeHead(status, { "content-type": "application/json", ...cors, ...extra });
      res.end(body === undefined ? "" : JSON.stringify(body));
    };
    if (req.method === "OPTIONS") return done(204);
    const u = new URL(req.url, "http://x");
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const body = raw ? JSON.parse(raw) : {};
      const apikey = req.headers.apikey;
      const me = subOf(req.headers.authorization);

      if (u.pathname === "/auth/v1/signup") {
        if (users.has(body.email)) return done(422, { code: 422, error_code: "user_already_exists", msg: "User already registered" });
        const user = { id: randomUUID(), email: body.email, password: body.password };
        users.set(body.email, user);
        return done(200, session(user));
      }
      if (u.pathname === "/auth/v1/token") {
        if (u.searchParams.get("grant_type") === "refresh_token") {
          const user = [...users.values()].find((x) => `r-${x.id}` === body.refresh_token);
          return user ? done(200, session(user)) : done(400, { error: "invalid_grant" });
        }
        const user = users.get(body.email);
        if (!user || user.password !== body.password) return done(400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" });
        return done(200, session(user));
      }
      if (u.pathname === "/auth/v1/user") {
        const user = [...users.values()].find((x) => x.id === me);
        return user ? done(200, session(user).user) : done(401, { msg: "invalid JWT" });
      }
      if (u.pathname === "/auth/v1/logout") return done(204);

      if (u.pathname === "/rest/v1/interviews") {
        if (!me && apikey === SERVICE && req.method === "GET") {
          // service role bypasses RLS
          return done(200, interviews.filter((r) => match(r, u.searchParams)).slice(0, Number(u.searchParams.get("limit") || 1000)));
        }
        if (!me) return done(401, { message: "permission denied" });
        const mine = interviews.filter((r) => r.owner_id === me);
        if (req.method === "GET") {
          let rows = mine.filter((r) => match(r, u.searchParams));
          if (u.searchParams.get("order")?.startsWith("created_at.desc")) rows = rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
          return done(200, rows.slice(0, Number(u.searchParams.get("limit") || 1000)));
        }
        if (req.method === "POST") {
          const items = Array.isArray(body) ? body : [body];
          for (const it of items) {
            if (!/^[a-z0-9]{3}-[a-z0-9]{3}-[a-z0-9]{3}$/.test(it.room || "") || !it.title) return done(400, { message: "check constraint" });
            if (interviews.some((r) => r.room === it.room)) return done(409, { code: "23505", message: "duplicate key" });
            interviews.push({ id: randomUUID(), owner_id: me, room: it.room, title: it.title, candidate: it.candidate ?? null, duration_min: it.duration_min ?? null, created_at: new Date(Date.now() + interviews.length).toISOString(), report: null, report_at: null, ended_at: null });
          }
          return done(201);
        }
        if (req.method === "PATCH") {
          const rows = mine.filter((r) => match(r, u.searchParams));
          rows.forEach((r) => Object.assign(r, body, { owner_id: me }));
          return done(200, rows);
        }
        if (req.method === "DELETE") {
          const rows = mine.filter((r) => match(r, u.searchParams));
          rows.forEach((r) => interviews.splice(interviews.indexOf(r), 1));
          return done(204);
        }
      }
      if (u.pathname === "/rest/v1/coderoom_updates") {
        if (apikey !== SERVICE) return done(401, { message: "permission denied" });
        if (req.method === "POST") {
          for (const r of body) updates.push({ id: ++uid, ...r });
          return done(201);
        }
        if (req.method === "GET") return done(200, updates.filter((r) => match(r, u.searchParams)).slice(0, Number(u.searchParams.get("limit") || 1000)));
        if (req.method === "DELETE") {
          for (let i = updates.length - 1; i >= 0; i--) if (match(updates[i], u.searchParams)) updates.splice(i, 1);
          return done(204);
        }
      }
      done(404, { message: "not found" });
    });
  });
  return { srv, users, interviews, updates };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.argv[2] || 54321);
  const m = createMock();
  m.srv.listen(port, "127.0.0.1", () => console.log(`[mock-supabase] http://127.0.0.1:${port}`));
  setInterval(() => console.log(`[mock-supabase] users=${m.users.size} interviews=${m.interviews.length} updates=${m.updates.length}`), 5000).unref();
}
