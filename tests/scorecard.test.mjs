import test from "node:test";
import assert from "node:assert/strict";
import { parseScorecard, hasScores, newShareToken, formatClock, emptyScorecard } from "../src/lib/scorecard.ts";
import { getSharedInterview, isShareToken } from "../src/server/supabase-rest.ts";

test("parseScorecard keeps only valid ratings and recommendation", () => {
  const c = parseScorecard({ ratings: { problem: 4, code: 9, communication: "x", testing: 1.5, evil: 5 }, recommendation: "yes", extra: 1 });
  assert.deepEqual(c, { ratings: { problem: 4 }, recommendation: "yes" });
  assert.deepEqual(parseScorecard(null), emptyScorecard());
  assert.deepEqual(parseScorecard({ recommendation: "hire!!" }), emptyScorecard());
  assert.equal(hasScores(emptyScorecard()), false);
  assert.equal(hasScores(c), true);
});

test("share tokens are 32 hex chars and unique", () => {
  const a = newShareToken(), b = newShareToken();
  assert.match(a, /^[a-f0-9]{32}$/);
  assert.notEqual(a, b);
  assert.equal(isShareToken(a), true);
  assert.equal(isShareToken("../etc"), false);
  assert.equal(isShareToken(a + "0"), false);
});

test("formatClock", () => {
  assert.equal(formatClock(0), "00:00");
  assert.equal(formatClock(65_000), "01:05");
  assert.equal(formatClock(-5), "00:00");
  assert.equal(formatClock(75 * 60_000), "75:00");
});

test("getSharedInterview: needs service key and a valid token, never selects notes", async () => {
  const env = { url: "http://x", anonKey: "a", serviceKey: "sb_secret_x" };
  let seen = "";
  const f = async (u) => ((seen = String(u)), new Response(JSON.stringify([{ title: "t", candidate: null, created_at: "2026-01-01", report: null, report_at: null, scorecard: null }]), { status: 200 }));
  const tok = "a".repeat(32);
  assert.equal((await getSharedInterview(env, tok, f)).title, "t");
  assert.ok(!seen.includes("notes"), "notes must never be selected for a public share");
  assert.equal(await getSharedInterview(env, "bad", f), null);
  assert.equal(await getSharedInterview({ ...env, serviceKey: undefined }, tok, f), null);
  const none = async () => new Response("[]", { status: 200 });
  assert.equal(await getSharedInterview(env, tok, none), null);
});
