import test from "node:test";
import assert from "node:assert/strict";
import { bearerToken, deleteInterview, getOwnedInterview, saveReport, supabaseEnv } from "../src/server/supabase-rest.ts";

const env = { url: "https://x.supabase.co", anonKey: "sb_publishable_abc", serviceKey: "sb_secret_svc" };
const TOKEN = "eyJhbGciOi.user-token.signature";
const ROW = { id: "1", room: "aaa-bbb-ccc", title: "t", candidate: null, created_at: "", report: null, report_at: null };

const recorder = (handler) => {
  const calls = [];
  const f = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || "GET", headers: init.headers || {}, body: init.body });
    return handler(String(url), init);
  };
  return { f, calls };
};
const ok = (body, status = 200) => new Response(JSON.stringify(body), { status });

test("supabaseEnv needs both URL and publishable key; strips trailing slash", () => {
  assert.equal(supabaseEnv({ NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co" }), null);
  const e = supabaseEnv({ NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co/", NEXT_PUBLIC_SUPABASE_ANON_KEY: "k", SUPABASE_SERVICE_KEY: "s" });
  assert.deepEqual(e, { url: "https://x.supabase.co", anonKey: "k", serviceKey: "s" });
});

test("bearerToken parses the header and rejects junk", () => {
  const mk = (h) => new Request("http://x", { headers: h ? { authorization: h } : {} });
  assert.equal(bearerToken(mk(`Bearer ${TOKEN}`)), TOKEN);
  assert.equal(bearerToken(mk("Bearer short")), null);
  assert.equal(bearerToken(mk("Basic abcdefghijklmnopqrstuvwxyz")), null);
  assert.equal(bearerToken(mk(null)), null);
});

test("getOwnedInterview sends the USER's token (so RLS applies), never the service key", async () => {
  const { f, calls } = recorder(() => ok([ROW]));
  assert.deepEqual(await getOwnedInterview(env, TOKEN, "aaa-bbb-ccc", f), ROW);
  assert.equal(calls[0].headers.authorization, `Bearer ${TOKEN}`);
  assert.equal(calls[0].headers.apikey, env.anonKey);
  assert.match(calls[0].url, /interviews\?room=eq\.aaa-bbb-ccc/);
});

test("getOwnedInterview returns null for someone else's room (RLS returns no rows) and bad tokens", async () => {
  assert.equal(await getOwnedInterview(env, TOKEN, "aaa-bbb-ccc", recorder(() => ok([])).f), null);
  assert.equal(await getOwnedInterview(env, TOKEN, "aaa-bbb-ccc", recorder(() => ok({}, 401)).f), null);
});

test("saveReport is true only when a row was actually updated", async () => {
  assert.equal(await saveReport(env, TOKEN, "aaa-bbb-ccc", { a: 1 }, recorder(() => ok([ROW])).f), true);
  assert.equal(await saveReport(env, TOKEN, "aaa-bbb-ccc", { a: 1 }, recorder(() => ok([])).f), false);
  assert.equal(await saveReport(env, TOKEN, "aaa-bbb-ccc", { a: 1 }, recorder(() => ok({}, 500)).f), false);
});

test("deleteInterview: non-owner never reaches the service key", async () => {
  const { f, calls } = recorder(() => ok([]));
  assert.equal(await deleteInterview(env, TOKEN, "aaa-bbb-ccc", f), "not_found");
  assert.equal(calls.length, 1, "only the ownership read happened");
  assert.ok(!calls.some((c) => c.url.includes("coderoom_updates")));
});

test("deleteInterview: owner deletes recording (service key) then the row (user token)", async () => {
  const { f, calls } = recorder((url, init) => (init.method === "DELETE" ? new Response(null, { status: 204 }) : ok([ROW])));
  assert.equal(await deleteInterview(env, TOKEN, "aaa-bbb-ccc", f), "deleted");
  const [read, delRec, delRow] = calls;
  assert.equal(read.method, "GET");
  assert.match(delRec.url, /coderoom_updates\?room=eq\.coderoom-aaa-bbb-ccc/);
  assert.equal(delRec.headers.apikey, env.serviceKey);
  assert.equal(delRec.headers.authorization, undefined, "sb_secret_ keys are not sent as Bearer");
  assert.match(delRow.url, /interviews\?room=eq\.aaa-bbb-ccc/);
  assert.equal(delRow.headers.authorization, `Bearer ${TOKEN}`);
});

test("deleteInterview refuses (and keeps the row) when the recording cannot be removed", async () => {
  const noKey = { ...env, serviceKey: undefined };
  const a = recorder(() => ok([ROW]));
  assert.equal(await deleteInterview(noKey, TOKEN, "aaa-bbb-ccc", a.f), "unavailable");
  assert.ok(!a.calls.some((c) => c.method === "DELETE"));
  const b = recorder((url, init) => (init.method === "DELETE" && url.includes("coderoom_updates") ? ok({}, 500) : ok([ROW])));
  assert.equal(await deleteInterview(env, TOKEN, "aaa-bbb-ccc", b.f), "unavailable");
  assert.ok(!b.calls.some((c) => c.method === "DELETE" && c.url.includes("interviews")));
});

test("roomState: open / ended / missing, fails closed without service key", async () => {
  const { roomState } = await import("../src/server/rooms.ts");
  const mk = (rows) => async () => new Response(JSON.stringify(rows), { status: 200 });
  const env = { url: "http://x", anonKey: "a", serviceKey: "sb_secret_x" };
  assert.equal(await roomState("aaa-aaa-aaa", env, mk([])), "missing");
  assert.equal(await roomState("bbb-bbb-bbb", env, mk([{ ended_at: "2026-01-01" }])), "ended");
  assert.equal(await roomState("ccc-ccc-ccc", env, mk([{ ended_at: null }])), "open");
  assert.equal(await roomState("ddd-ddd-ddd", null), "open");
  await assert.rejects(() => roomState("eee-eee-eee", { url: "http://x", anonKey: "a" }), /SUPABASE_SERVICE_KEY/);
  await assert.rejects(() => roomState("fff-fff-fff", env, async () => new Response("", { status: 500 })));
});
