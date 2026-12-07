import { spawnSync } from "node:child_process";
import { config } from "./config.mjs";
import { createRunnerServer } from "./server.mjs";

// Hosted containers frequently forbid unprivileged namespaces. Probe once at startup and degrade
// loudly instead of failing every request.
if (config.backend === "local" && config.useUnshare) {
  const probe = spawnSync("unshare", ["-r", "-n", "-p", "-f", "--kill-child", "true"], { stdio: "ignore" });
  if (probe.status !== 0) {
    if (!config.allowWeakIsolation) {
      console.error(
        "[coderoom-runner] FATAL: user/network namespaces are unavailable here, so untrusted code would run with network access.\n" +
          "  Fix: use RUNNER_BACKEND=docker on a host with Docker, or run on a host that allows `unshare -r -n -p`.\n" +
          "  For local experiments only: RUNNER_ALLOW_WEAK_ISOLATION=1"
      );
      process.exit(1);
    }
    config.useUnshare = false;
    console.warn("[coderoom-runner] WARNING: running WITHOUT network isolation (RUNNER_ALLOW_WEAK_ISOLATION=1).");
  }
}
if (config.backend === "local" && process.getuid?.() === 0 && !config.sandboxUid) {
  console.warn("[coderoom-runner] WARNING: running as root, so the process-count limit is not enforced. Run as a non-root user, or set RUNNER_SANDBOX_UID.");
}

const server = createRunnerServer(config);

server.listen(config.port, config.host, () => {
  console.log(
    `[coderoom-runner] listening on http://${config.host}:${config.port} backend=${config.backend} ` +
      `isolation=${config.backend === "docker" ? "container" : config.useUnshare ? "namespaces" : "process"} concurrency=${config.concurrency}`
  );
});

const shutdown = () => server.close(() => process.exit(0));
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
