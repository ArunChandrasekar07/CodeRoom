import test from "node:test";
import assert from "node:assert/strict";
import { normalizeOutput, judgeCase, buildGrade, scrubPaths } from "../src/server/judge.ts";
import { signGrade, verifyGrade, hashCode } from "../src/server/signing.ts";
import { rateLimit } from "../src/server/ratelimit.ts";

const ok = (stdout, extra = {}) => ({ stdout, stderr: "", exitCode: 0, signal: null, timedOut: false, truncated: false, timeMs: 5, ...extra });

test("normalizeOutput ignores trailing whitespace and blank lines only", () => {
  assert.equal(normalizeOutput("1 2  \r\n3 4\n\n\n"), "1 2\n3 4");
  assert.notEqual(normalizeOutput(" 1 2"), "1 2");
  assert.notEqual(normalizeOutput("True"), "true");
});

test("judgeCase verdict priority: TLE, OLE, RE, WA, AC, SKIP", () => {
  assert.equal(judgeCase(ok("x", { timedOut: true }), "x"), "TLE");
  assert.equal(judgeCase(ok("x", { truncated: true }), "x"), "OLE");
  assert.equal(judgeCase(ok("x", { exitCode: 1 }), "x"), "RE");
  assert.equal(judgeCase(ok("x", { exitCode: null, signal: "SIGKILL" }), "x"), "RE");
  assert.equal(judgeCase(ok("y"), "x"), "WA");
  assert.equal(judgeCase(ok("x\n"), "x"), "AC");
  assert.equal(judgeCase(undefined, "x"), "SKIP");
});

test("buildGrade: all pass, first failure decides verdict, skipped after timeout", () => {
  const names = ["a", "b", "c"];
  const exp = ["1", "2", "3"];
  assert.equal(buildGrade(names, exp, null, [ok("1"), ok("2"), ok("3")]).verdict, "AC");

  const wa = buildGrade(names, exp, null, [ok("1"), ok("9"), ok("3")]);
  assert.deepEqual([wa.verdict, wa.passed, wa.total], ["WA", 2, 3]);

  const tle = buildGrade(names, exp, null, [ok("1"), ok("", { timedOut: true, timeMs: 5000 })]);
  assert.equal(tle.verdict, "TLE");
  assert.equal(tle.cases[2].verdict, "SKIP");
  assert.equal(tle.maxTimeMs, 5000);
});

test("buildGrade: compile error hides nothing useful but strips server paths", () => {
  const g = buildGrade(["a"], ["1"], { ok: false, stderr: "/tmp/coderoom-Ab12Cd/Main.java:3: error: oops", timedOut: false }, []);
  assert.equal(g.verdict, "CE");
  assert.ok(!g.compileError.includes("/tmp"));
  assert.match(g.compileError, /Main\.java:3: error: oops/);
});

test("scrubPaths removes temp directories", () => {
  assert.equal(scrubPaths("File \"/tmp/coderoom-xYz9/main.py\", line 2"), 'File "main.py", line 2');
});

test("grade proofs verify, and any tampering fails", () => {
  process.env.SIGNING_SECRET = "unit-test-secret";
  const f = { roomId: "abc-234-xyz", problemId: "two-sum", language: "python", codeHash: hashCode("print(1)"), verdict: "AC", passed: 7, total: 7, ts: 1700000000000 };
  const sig = signGrade(f);
  assert.equal(verifyGrade(f, sig), true);
  assert.equal(verifyGrade({ ...f, verdict: "WA" }, sig), false);
  assert.equal(verifyGrade({ ...f, passed: 6 }, sig), false);
  assert.equal(verifyGrade({ ...f, roomId: "abc-234-xyw" }, sig), false);
  assert.equal(verifyGrade(f, "00"), false);
  assert.equal(verifyGrade(f, "not-hex"), false);
});

test("rateLimit allows the limit then blocks, per key", () => {
  const key = "t:" + Math.random();
  for (let i = 0; i < 3; i++) assert.equal(rateLimit(key, 3, 60_000).ok, true);
  const blocked = rateLimit(key, 3, 60_000);
  assert.equal(blocked.ok, false);
  assert.ok(blocked.retryAfterSec >= 1);
  assert.equal(rateLimit("other:" + key, 3, 60_000).ok, true);
});
