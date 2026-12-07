import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { LANGUAGES } from "../languages.mjs";
import { runProcess } from "../proc.mjs";

/**
 * Docker backend: every compile and every run is a fresh, locked-down container.
 * No network, read-only root FS, all capabilities dropped, memory/CPU/PID cgroup limits.
 * Requires a reachable Docker daemon (a VPS or your own machine), not a PaaS container.
 */
const baseFlags = (name, config, writable) => [
  "run",
  "--rm",
  "-i",
  "--name",
  name,
  "--network",
  "none",
  "--memory",
  "256m",
  "--memory-swap",
  "256m",
  "--cpus",
  "1",
  "--pids-limit",
  "128",
  "--read-only",
  "--tmpfs",
  "/tmp:rw,noexec,nosuid,size=32m",
  "--cap-drop",
  "ALL",
  "--security-opt",
  "no-new-privileges",
  "--ulimit",
  `fsize=${config.fileSizeKb * 1024}`,
  "--user",
  "65534:65534",
  "-w",
  "/work",
  "-e",
  "HOME=/tmp",
];

const killContainer = (name) => {
  spawn("docker", ["kill", name], { stdio: "ignore" }).on("error", () => {});
};

export async function executeDocker(config, language, code, inputs) {
  const lang = LANGUAGES[language];
  const dir = await mkdtemp(join(tmpdir(), "coderoom-"));
  await chmod(dir, 0o777); // sandbox user (nobody) must be able to write compiler output
  try {
    await writeFile(join(dir, lang.file), code, "utf8");
    await chmod(join(dir, lang.file), 0o644);
    let compile = null;

    if (lang.compile) {
      const name = `cr-${randomUUID()}`;
      const args = [...baseFlags(name, config), "-v", `${dir}:/work:rw`, config.dockerImage, ...lang.compile];
      const res = await runProcess("docker", args, {
        cwd: dir,
        env: process.env,
        timeoutMs: config.compileTimeoutMs,
        maxOutput: config.maxOutputBytes,
        onTimeout: () => killContainer(name),
      });
      compile = { ok: res.exitCode === 0 && !res.timedOut, stderr: (res.stderr || res.stdout).slice(0, 8000), timedOut: res.timedOut };
      if (!compile.ok) return { compile, results: [] };
    }

    const results = [];
    for (const stdin of inputs) {
      const name = `cr-${randomUUID()}`;
      const args = [...baseFlags(name, config), "-v", `${dir}:/work:ro`, config.dockerImage, ...lang.run];
      const res = await runProcess("docker", args, {
          cwd: dir,
          env: process.env,
          stdin,
          timeoutMs: config.runTimeoutMs,
          maxOutput: config.maxOutputBytes,
          onTimeout: () => killContainer(name),
        });
      results.push(res);
      if (res.timedOut) break; // the other inputs would only burn the same wall-clock time
    }
    return { compile, results };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
