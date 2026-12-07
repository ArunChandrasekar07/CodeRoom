import { spawn } from "node:child_process";

/**
 * Runs a process with a wall-clock timeout, an output cap and whole-process-group termination.
 * Resolves (never rejects) with a plain result object so callers can report any failure mode.
 */
export function runProcess(cmd, args, { cwd, stdin = "", timeoutMs, maxOutput, env, onTimeout, uid }) {
  return new Promise((resolve) => {
    const started = process.hrtime.bigint();
    let stdout = "";
    let stderr = "";
    let truncated = false;
    let timedOut = false;
    let settled = false;

    const child = spawn(cmd, args, {
      cwd,
      env,
      detached: true, // own process group so we can kill the whole tree
      ...(uid != null ? { uid, gid: uid } : {}),
      stdio: ["pipe", "pipe", "pipe"],
    });

    const killTree = () => {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        try {
          child.kill("SIGKILL");
        } catch {}
      }
      onTimeout?.();
    };

    const finish = (exitCode, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      // Make sure nothing from the group survives, even after a normal exit.
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {}
      resolve({
        stdout,
        stderr,
        exitCode,
        signal: signal || null,
        timedOut,
        truncated,
        timeMs: Math.round(Number(process.hrtime.bigint() - started) / 1e6),
      });
    };

    const timer = setTimeout(() => {
      timedOut = true;
      killTree();
    }, timeoutMs);

    const collect = (which) => (chunk) => {
      const room = maxOutput - (stdout.length + stderr.length);
      if (room <= 0) {
        if (!truncated) {
          truncated = true;
          killTree();
        }
        return;
      }
      const text = chunk.toString("utf8");
      const slice = text.length > room ? text.slice(0, room) : text;
      if (which === "out") stdout += slice;
      else stderr += slice;
      if (text.length > room) {
        truncated = true;
        killTree();
      }
    };

    child.stdout.on("data", collect("out"));
    child.stderr.on("data", collect("err"));
    child.on("error", (err) => {
      stderr += `failed to start: ${err.message}\n`;
      finish(null, null);
    });
    child.on("close", (code, signal) => finish(code, signal));

    child.stdin.on("error", () => {}); // process may exit before reading all input
    child.stdin.end(stdin);
  });
}
