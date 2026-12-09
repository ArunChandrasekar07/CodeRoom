import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { createRunnerServer } from "../src/server.mjs";

const SECRET = "test-secret-123";
const baseConfig = {
  port: 0,
  host: "127.0.0.1",
  secret: SECRET,
  allowNoAuth: false,
  backend: "local",
  useUnshare: process.env.TEST_NO_UNSHARE !== "1",
  sandboxUid: null,
  dockerImage: "coderoom-runner",
  concurrency: 4,
  maxPending: 20,
  runTimeoutMs: 2000,
  compileTimeoutMs: 20000,
  maxOutputBytes: 8 * 1024,
  maxCodeBytes: 64 * 1024,
  maxInputBytes: 512 * 1024,
  maxBodyBytes: 3 * 1024 * 1024,
  allowWeakIsolation: false,
  maxInputs: 25,
  nproc: 200,
  fileSizeKb: 1024,
};

let server;
let base;

const start = (overrides = {}) =>
  new Promise((resolve) => {
    const s = createRunnerServer({ ...baseConfig, ...overrides });
    s.listen(0, "127.0.0.1", () => resolve({ s, url: `http://127.0.0.1:${s.address().port}` }));
  });

const call = (url, body, token = SECRET) =>
  fetch(`${url}/execute`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });

const run = async (language, code, inputs = [""], url = base) => {
  const res = await call(url, { language, code, inputs });
  assert.equal(res.status, 200, await res.clone().text());
  return res.json();
};

before(async () => {
  ({ s: server, url: base } = await start());
});
after(() => server.close());

const HELLO = {
  javascript: `console.log("hello " + require("fs").readFileSync(0, "utf8").trim());`,
  typescript: `const s: string = require("fs").readFileSync(0, "utf8").trim(); console.log("hello " + s);`,
  python: `import sys\nprint("hello " + sys.stdin.read().strip())`,
  java: `import java.util.*;\npublic class Main { public static void main(String[] a) { Scanner s = new Scanner(System.in); System.out.println("hello " + s.next()); } }`,
  cpp: `#include <iostream>\n#include <string>\nint main(){ std::string s; std::cin >> s; std::cout << "hello " << s << std::endl; }`,
};

for (const [lang, code] of Object.entries(HELLO)) {
  test(`${lang}: compiles/runs and reads stdin for every input`, async () => {
    const out = await run(lang, code, ["world", "arun"]);
    if (out.compile) assert.equal(out.compile.ok, true, out.compile.stderr);
    assert.equal(out.results.length, 2);
    assert.equal(out.results[0].stdout.trim(), "hello world");
    assert.equal(out.results[1].stdout.trim(), "hello arun");
    assert.equal(out.results[0].exitCode, 0);
  });
}

test("compile errors are reported without running", async () => {
  const cpp = await run("cpp", "int main( {");
  assert.equal(cpp.compile.ok, false);
  assert.equal(cpp.results.length, 0);
  assert.match(cpp.compile.stderr, /error/i);
  const java = await run("java", "public class Main { oops }");
  assert.equal(java.compile.ok, false);
});

test("runtime errors surface exit code and stderr", async () => {
  const out = await run("python", `raise ValueError("boom")`);
  assert.notEqual(out.results[0].exitCode, 0);
  assert.match(out.results[0].stderr, /ValueError: boom/);
});

test("infinite loop is killed at the wall-clock limit", async () => {
  const out = await run("javascript", `while (true) {}`);
  assert.equal(out.results[0].timedOut, true);
  assert.ok(out.results[0].timeMs < 4000, `took ${out.results[0].timeMs}ms`);
});

test("after a timeout the remaining inputs are skipped", async () => {
  const out = await run("python", "while True: pass", ["a", "b", "c"]);
  assert.equal(out.results.length, 1);
  assert.equal(out.results[0].timedOut, true);
});

test("large inputs (300 KB) are accepted and piped through", async () => {
  const big = "7 ".repeat(150_000);
  const out = await run("python", "import sys\nprint(len(sys.stdin.read().split()))", [big]);
  assert.equal(out.results[0].stdout.trim(), "150000");
});

test("output flood is truncated and the process is killed", async () => {
  const out = await run("python", `while True:\n    print("x" * 1000)`);
  assert.equal(out.results[0].truncated, true);
  assert.ok(out.results[0].stdout.length <= 8 * 1024);
});

test("memory bomb is stopped by the address-space limit", async () => {
  const out = await run("python", `x = bytearray(2 * 1024 * 1024 * 1024)\nprint("allocated")`);
  assert.ok(!out.results[0].stdout.includes("allocated"));
  assert.notEqual(out.results[0].exitCode, 0);
});

test("network access is blocked", { skip: baseConfig.useUnshare ? false : "needs unshare" }, async () => {
  const code = `import socket
try:
    s = socket.create_connection(("1.1.1.1", 80), timeout=2)
    print("CONNECTED")
except OSError as e:
    print("BLOCKED", type(e).__name__)`;
  const out = await run("python", code);
  assert.match(out.results[0].stdout, /BLOCKED/);
});

test("sandboxed code cannot see runner secrets", async () => {
  const out = await run("python", `import os\nprint(os.environ.get("RUNNER_SECRET"))\nprint(sorted(os.environ))`);
  assert.ok(out.results[0].stdout.startsWith("None"));
  assert.ok(!out.results[0].stdout.includes(SECRET));
});

// RLIMIT_NPROC is never enforced for uid 0, so this only means something as a normal user (CI, Docker USER).
const canTestNproc = baseConfig.useUnshare && process.getuid?.() !== 0;
test("process count is capped (bounded fork test, no real bomb)", { skip: canTestNproc ? false : "needs unshare and a non-root user" }, async () => {
  const code = `import os, time
kids = []
failed = False
for _ in range(600):
    try:
        pid = os.fork()
    except OSError:
        failed = True
        break
    if pid == 0:
        time.sleep(1.2)
        os._exit(0)
    kids.append(pid)
print("fork_failed", failed, "children", len(kids))
for p in kids:
    try: os.kill(p, 9)
    except OSError: pass`;
  const out = await run("python", code);
  assert.match(out.results[0].stdout, /fork_failed True/, out.results[0].stdout + out.results[0].stderr);
});

test("auth: missing or wrong token is rejected", async () => {
  assert.equal((await call(base, { language: "python", code: "print(1)", inputs: [""] }, "")).status, 401);
  assert.equal((await call(base, { language: "python", code: "print(1)", inputs: [""] }, "nope")).status, 401);
});

test("validation: bad language, empty code, too many inputs, oversized body", async () => {
  assert.equal((await call(base, { language: "ruby", code: "x", inputs: [""] })).status, 400);
  assert.equal((await call(base, { language: "python", code: "", inputs: [""] })).status, 400);
  assert.equal((await call(base, { language: "python", code: "x", inputs: Array(26).fill("") })).status, 400);
  // The server may answer 413 or close the socket while the client is still uploading; both mean "rejected".
  const big = await call(base, { language: "python", code: "x".repeat(4_000_000), inputs: [""] }).then((r) => r.status, () => 413);
  assert.equal(big, 413);
});

test("queue applies backpressure with 429 when saturated", async () => {
  const { s, url } = await start({ concurrency: 1, maxPending: 1 });
  try {
    const slow = { language: "python", code: "import time\ntime.sleep(1)\nprint('ok')", inputs: [""] };
    const responses = await Promise.all([call(url, slow), call(url, slow), call(url, slow)]);
    const codes = responses.map((r) => r.status).sort();
    assert.deepEqual(codes, [200, 200, 429]);
    const rejected = responses.find((r) => r.status === 429);
    assert.equal(rejected.headers.get("retry-after"), "2");
  } finally {
    s.close();
  }
});

test("healthz reports backend and isolation", async () => {
  const body = await (await fetch(`${base}/healthz`)).json();
  assert.equal(body.ok, true);
  assert.equal(body.backend, "local");
  assert.deepEqual(body.languages.sort(), ["cpp", "java", "javascript", "python", "typescript"]);
});

test("refuses to start without a secret unless explicitly allowed", () => {
  assert.throws(() => createRunnerServer({ ...baseConfig, secret: "", allowNoAuth: false }), /RUNNER_SECRET/);
});

// --- root runner + unprivileged sandbox uid (the mode used on hosts without namespaces, e.g. Render)
const rootMode = process.getuid?.() === 0;
test("sandbox uid: code runs unprivileged and cannot read the runner's environment", { skip: rootMode ? false : "needs root" }, async () => {
  process.env.RUNNER_SECRET_PROBE = "leak-me-" + SECRET;
  const { s, url } = await start({ useUnshare: false, sandboxUid: 65534 });
  try {
    const code = `import os
print("uid", os.getuid())
try:
    print(open(f"/proc/{os.getppid()}/environ", "rb").read()[:20])
except OSError as e:
    print("DENIED", type(e).__name__)
try:
    pid = int(open("/proc/self/status").read().split("PPid:")[1].split()[0])
    print(open(f"/proc/{pid}/environ").read().find("leak-me"))
except OSError as e:
    print("DENIED2", type(e).__name__)`;
    const out = await run("python", code, [""], url);
    const o = out.results[0].stdout;
    assert.match(o, /uid 65534/);
    assert.match(o, /DENIED /);
    assert.ok(!o.includes("leak-me"));
  } finally {
    s.close();
    delete process.env.RUNNER_SECRET_PROBE;
  }
});

test("sandbox uid: all five languages still compile and run", { skip: rootMode ? false : "needs root" }, async () => {
  const { s, url } = await start({ useUnshare: false, sandboxUid: 65534 });
  try {
    for (const [lang, code] of Object.entries(HELLO)) {
      const out = await run(lang, code, ["x"], url);
      if (out.compile) assert.equal(out.compile.ok, true, `${lang}: ${out.compile.stderr}`);
      assert.equal(out.results[0].stdout.trim(), "hello x", lang);
    }
  } finally {
    s.close();
  }
});

test("sandbox uid: process cap is enforced (uid is non-root)", { skip: rootMode ? false : "needs root" }, async () => {
  const { s, url } = await start({ useUnshare: false, sandboxUid: 65534 });
  try {
    const code = `import os, time
kids = []
failed = False
for _ in range(600):
    try:
        pid = os.fork()
    except OSError:
        failed = True
        break
    if pid == 0:
        time.sleep(1.2)
        os._exit(0)
    kids.append(pid)
print("fork_failed", failed)
for p in kids:
    try: os.kill(p, 9)
    except OSError: pass`;
    const out = await run("python", code, [""], url);
    assert.match(out.results[0].stdout, /fork_failed True/, out.results[0].stdout + out.results[0].stderr);
  } finally {
    s.close();
  }
});
