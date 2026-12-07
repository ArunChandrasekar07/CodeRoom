const int = (name, fallback) => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
};

export const config = {
  port: int("RUNNER_PORT", int("PORT", 8080)),
  host: process.env.RUNNER_HOST || "0.0.0.0",
  secret: process.env.RUNNER_SECRET || "",
  allowNoAuth: process.env.RUNNER_ALLOW_NO_AUTH === "1",
  backend: process.env.RUNNER_BACKEND === "docker" ? "docker" : "local",
  /** Refuse to start (local backend) when namespaces are unavailable, unless explicitly allowed. */
  allowWeakIsolation: process.env.RUNNER_ALLOW_WEAK_ISOLATION === "1",
  /** Wrap local runs in new user/net/pid namespaces. Disable if the host forbids unshare. */
  useUnshare: process.env.RUNNER_UNSHARE !== "0",
  /** When the runner itself runs as root, run untrusted code as this unprivileged uid (e.g. 65534) so it cannot read the runner's /proc/<pid>/environ. */
  sandboxUid: process.env.RUNNER_SANDBOX_UID ? Number(process.env.RUNNER_SANDBOX_UID) : null,
  dockerImage: process.env.RUNNER_SANDBOX_IMAGE || "coderoom-runner",
  concurrency: int("RUNNER_CONCURRENCY", 2),
  maxPending: int("RUNNER_MAX_PENDING", 20),
  runTimeoutMs: int("RUNNER_RUN_TIMEOUT_MS", 5000),
  compileTimeoutMs: int("RUNNER_COMPILE_TIMEOUT_MS", 20000),
  maxOutputBytes: int("RUNNER_MAX_OUTPUT_BYTES", 64 * 1024),
  maxCodeBytes: int("RUNNER_MAX_CODE_BYTES", 64 * 1024),
  maxInputBytes: int("RUNNER_MAX_INPUT_BYTES", 512 * 1024),
  maxBodyBytes: int("RUNNER_MAX_BODY_BYTES", 3 * 1024 * 1024),
  maxInputs: int("RUNNER_MAX_INPUTS", 25),
  nproc: int("RUNNER_NPROC", 256),
  fileSizeKb: int("RUNNER_FILE_SIZE_KB", 1024),
};
