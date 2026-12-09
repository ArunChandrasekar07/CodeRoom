import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRunnerServer } from "../runner/src/server.mjs";
import { buildGrade, normalizeOutput } from "../src/server/judge.ts";
import { PROBLEMS } from "../src/lib/problems.ts";
import { getStarter } from "../src/lib/starters.ts";
import { SOLUTIONS } from "./fixtures/solutions.mjs";

const SECRET = "problems-test";
const BANK = JSON.parse(readFileSync(new URL("../src/server/problem-tests.json", import.meta.url), "utf8"));
const LANGS = ["javascript", "typescript", "python", "java", "cpp"];

let server;
let url;

before(async () => {
  server = createRunnerServer({
    port: 0, host: "127.0.0.1", secret: SECRET, allowNoAuth: false, backend: "local", useUnshare: process.env.TEST_RENDER_MODE !== "1" && process.env.TEST_NO_UNSHARE !== "1", sandboxUid: process.env.TEST_RENDER_MODE === "1" ? 65534 : null,
    allowWeakIsolation: false, dockerImage: "x", concurrency: 4, maxPending: 50, runTimeoutMs: 5000,
    compileTimeoutMs: 30000, maxOutputBytes: 64 * 1024, maxCodeBytes: 64 * 1024, maxInputBytes: 512 * 1024,
    maxBodyBytes: 3 * 1024 * 1024, maxInputs: 25, nproc: 256, fileSizeKb: 1024,
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const exec = async (language, code, inputs) => {
  const res = await fetch(`${url}/execute`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${SECRET}` },
    body: JSON.stringify({ language, code, inputs }),
  });
  assert.equal(res.status, 200, await res.clone().text());
  return res.json();
};

const grade = async (problemId, language, code) => {
  const cases = BANK[problemId];
  const { compile, results } = await exec(language, code, cases.map((c) => c.input));
  return buildGrade(cases.map((c) => c.name), cases.map((c) => c.expected), compile, results);
};

test("every problem in the bank has hidden tests, and the statement examples are consistent", async () => {
  for (const p of PROBLEMS) {
    assert.ok(BANK[p.id]?.length >= 5, `${p.id} needs at least 5 hidden cases`);
    for (const ex of p.examples) {
      const { results } = await exec("javascript", SOLUTIONS[p.id].javascript, [ex.input + "\n"]);
      assert.equal(normalizeOutput(results[0].stdout), normalizeOutput(ex.output), `${p.id} example output is wrong`);
    }
  }
});

for (const [pid, byLang] of Object.entries(SOLUTIONS)) {
  for (const [lang, code] of Object.entries(byLang)) {
    test(`${pid} / ${lang}: independent reference solution passes every hidden test`, async () => {
      const g = await grade(pid, lang, code);
      assert.equal(g.verdict, "AC", JSON.stringify(g.cases.filter((c) => c.verdict !== "AC")) + (g.compileError ?? ""));
      assert.equal(g.passed, g.total);
    });
  }
}

for (const p of PROBLEMS) {
  for (const lang of LANGS) {
    test(`${p.id} / ${lang}: starter compiles, reads the input format, and is not already correct`, async () => {
      const { compile, results } = await exec(lang, getStarter(p.id, lang), [p.examples[0].input + "\n"]);
      if (compile) assert.equal(compile.ok, true, compile.stderr);
      assert.equal(results[0].exitCode, 0, results[0].stderr);
      assert.notEqual(normalizeOutput(results[0].stdout), normalizeOutput(p.examples[0].output));
    });
  }
}

for (const lang of LANGS) {
  test(`free-coding starter runs (${lang})`, async () => {
    const { compile, results } = await exec(lang, getStarter(null, lang), [""]);
    if (compile) assert.equal(compile.ok, true, compile.stderr);
    assert.match(results[0].stdout, /Hello, CodeRoom!/);
  });
}

test("wrong answer is reported as WA with partial credit", async () => {
  const g = await grade("two-sum", "python", "print(0, 1)");
  assert.equal(g.verdict, "WA");
  assert.ok(g.passed >= 1 && g.passed < g.total);
});

test("infinite loop is TLE and later cases are skipped", async () => {
  const g = await grade("two-sum", "python", "while True: pass");
  assert.equal(g.verdict, "TLE");
  assert.equal(g.cases[0].verdict, "TLE");
  assert.ok(g.cases.slice(1).every((c) => c.verdict === "SKIP"));
});

test("crash is RE, compile failure is CE", async () => {
  assert.equal((await grade("two-sum", "python", "raise SystemExit(3)")).verdict, "RE");
  const ce = await grade("two-sum", "cpp", "int main( {");
  assert.equal(ce.verdict, "CE");
  assert.match(ce.compileError, /error/i);
  assert.ok(!ce.compileError.includes("/tmp"));
});

test("naive recursive DFS on the 300x300 grid does not pass (the statement warns about this)", async () => {
  const code = R`import sys
d=sys.stdin.read().split("\n");R,C=map(int,d[0].split());g=[list(d[i].strip()) for i in range(1,R+1)]
def dfs(x,y):
    if x<0 or y<0 or x>=R or y>=C or g[x][y]!="1": return
    g[x][y]="0"
    dfs(x+1,y);dfs(x-1,y);dfs(x,y+1);dfs(x,y-1)
c=0
for i in range(R):
    for j in range(C):
        if g[i][j]=="1":
            c+=1;dfs(i,j)
print(c)`;
  const g = await grade("number-of-islands", "python", code);
  assert.notEqual(g.verdict, "AC");
});
const R = String.raw;
