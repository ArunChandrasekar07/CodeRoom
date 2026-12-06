export interface RunResult {
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
  at: number;
}

const WORKER_SRC = `
  const fmt = (v) => {
    if (typeof v === "string") return v;
    try { return JSON.stringify(v); } catch { return String(v); }
  };
  const out = [];
  const post = (type, text) => postMessage({ type, text });
  const sink = (type) => (...args) => post(type, args.map(fmt).join(" "));
  self.console = { log: sink("out"), info: sink("out"), warn: sink("err"), error: sink("err") };
  // Strip network and nested workers to keep the sandbox closed.
  self.fetch = undefined; self.XMLHttpRequest = undefined; self.WebSocket = undefined;
  self.importScripts = undefined; self.Worker = undefined;
  onmessage = (e) => {
    try {
      (0, eval)(e.data);
      postMessage({ type: "done" });
    } catch (err) {
      post("err", (err && err.stack) ? String(err.stack).split("\\n").slice(0, 4).join("\\n") : String(err));
      postMessage({ type: "done" });
    }
  };
`;

/**
 * Runs JavaScript inside a terminable Web Worker with a hard timeout.
 * This is the Phase 1 runner; other languages move to the Docker sandbox service (Phase 3).
 */
export function runJavaScript(code: string, timeoutMs = 3000): Promise<RunResult> {
  return new Promise((resolve) => {
    const started = performance.now();
    const blobUrl = URL.createObjectURL(new Blob([WORKER_SRC], { type: "text/javascript" }));
    const worker = new Worker(blobUrl);
    let stdout = "";
    let stderr = "";
    let settled = false;

    const finish = (timedOut: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(blobUrl);
      if (timedOut) stderr += `Execution timed out after ${timeoutMs}ms\n`;
      resolve({ stdout, stderr, durationMs: Math.round(performance.now() - started), timedOut, at: Date.now() });
    };

    const timer = setTimeout(() => finish(true), timeoutMs);

    worker.onmessage = (e: MessageEvent<{ type: string; text?: string }>) => {
      const { type, text } = e.data;
      if (type === "out") stdout += (text ?? "") + "\n";
      else if (type === "err") stderr += (text ?? "") + "\n";
      else if (type === "done") finish(false);
      if (stdout.length + stderr.length > 64_000) finish(true);
    };
    worker.onerror = (e) => {
      stderr += `${e.message}\n`;
      finish(false);
    };

    worker.postMessage(code);
  });
}
