import { chmod, chown, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LANGUAGES } from "../languages.mjs";
import { runProcess } from "../proc.mjs";

// Applies resource limits, then replaces the shell with the target program.
const LIMIT_SCRIPT = `
ulimit -t "$1" 2>/dev/null
ulimit -f "$2" 2>/dev/null
if [ "$3" != "0" ]; then ulimit -v "$3" 2>/dev/null; fi
ulimit -u "$4" 2>/dev/null
shift 4
exec "$@"
`;

const sandboxEnv = (cwd) => ({
  PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin",
  HOME: cwd,
  TMPDIR: cwd,
  LANG: "C.UTF-8",
  // Deliberately nothing else: no RUNNER_SECRET, no host credentials.
});

function wrap(config, cwd, argv, { cpuSeconds, vmemKb }) {
  const limited = [
    "bash",
    "-c",
    LIMIT_SCRIPT,
    "sandbox",
    String(cpuSeconds),
    String(config.fileSizeKb),
    String(vmemKb ?? 0),
    String(config.nproc),
    ...argv,
  ];
  if (!config.useUnshare) return limited;
  // New user, network and PID namespaces: no network access, and --kill-child reaps every
  // descendant (even ones that call setsid) when the program exits.
  return ["unshare", "-r", "-n", "-p", "-f", "--kill-child", ...limited];
}

export async function executeLocal(config, language, code, inputs) {
  const lang = LANGUAGES[language];
  const dir = await mkdtemp(join(tmpdir(), "coderoom-"));
  // Only meaningful when the runner is root: run untrusted code as an unprivileged uid.
  const uid = process.getuid?.() === 0 && config.sandboxUid ? config.sandboxUid : undefined;
  try {
    await writeFile(join(dir, lang.file), code, "utf8");
    if (uid !== undefined) {
      await chown(dir, uid, uid);
      await chown(join(dir, lang.file), uid, uid);
      await chmod(dir, 0o700);
    }
    const env = sandboxEnv(dir);
    let compile = null;

    if (lang.compile) {
      const [cmd, ...args] = wrap(config, dir, lang.compile, {
        cpuSeconds: Math.ceil(config.compileTimeoutMs / 1000) + 2,
        vmemKb: null,
      });
      const res = await runProcess(cmd, args, {
        cwd: dir,
        env,
        timeoutMs: config.compileTimeoutMs,
        maxOutput: config.maxOutputBytes,
        uid,
      });
      compile = { ok: res.exitCode === 0 && !res.timedOut, stderr: (res.stderr || res.stdout).slice(0, 8000), timedOut: res.timedOut };
      if (!compile.ok) return { compile, results: [] };
    }

    const results = [];
    for (const stdin of inputs) {
      const [cmd, ...args] = wrap(config, dir, lang.run, {
        cpuSeconds: Math.ceil(config.runTimeoutMs / 1000) + 1,
        vmemKb: lang.vmemKb,
      });
      const res = await runProcess(cmd, args, {
          cwd: dir,
          env,
          stdin,
          timeoutMs: config.runTimeoutMs,
          maxOutput: config.maxOutputBytes,
          uid,
        });
      results.push(res);
      if (res.timedOut) break; // the other inputs would only burn the same wall-clock time
    }
    return { compile, results };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
