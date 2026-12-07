import http from "node:http";
import { timingSafeEqual } from "node:crypto";
import { LANGUAGES, isSupported } from "./languages.mjs";
import { JobQueue, QueueFullError } from "./queue.mjs";
import { executeLocal } from "./backends/local.mjs";
import { executeDocker } from "./backends/docker.mjs";

const json = (res, status, body, headers = {}) => {
  const data = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json", "content-length": Buffer.byteLength(data), ...headers });
  res.end(data);
};

const safeEqual = (a, b) => {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
};

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) {
        reject(Object.assign(new Error("request body too large"), { status: 413 }));
        return;
      }
      if (size <= limit) chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function validate(config, body) {
  if (!body || typeof body !== "object") return "body must be a JSON object";
  const { language, code, inputs } = body;
  if (typeof language !== "string" || !isSupported(language)) {
    return `language must be one of: ${Object.keys(LANGUAGES).join(", ")}`;
  }
  if (typeof code !== "string" || code.length === 0) return "code must be a non-empty string";
  if (Buffer.byteLength(code) > config.maxCodeBytes) return `code exceeds ${config.maxCodeBytes} bytes`;
  if (!Array.isArray(inputs) || inputs.length === 0 || inputs.length > config.maxInputs) {
    return `inputs must be an array of 1-${config.maxInputs} strings`;
  }
  let total = 0;
  for (const i of inputs) {
    const size = typeof i === "string" ? Buffer.byteLength(i) : Infinity;
    if (size > config.maxInputBytes) return `each input must be a string up to ${config.maxInputBytes} bytes`;
    total += size;
  }
  if (total > config.maxBodyBytes - config.maxCodeBytes) return "combined inputs are too large";
  return null;
}

export function createRunnerServer(config) {
  if (!config.secret && !config.allowNoAuth) {
    throw new Error("RUNNER_SECRET is required (set RUNNER_ALLOW_NO_AUTH=1 only for local development)");
  }
  const queue = new JobQueue({ concurrency: config.concurrency, maxPending: config.maxPending });
  const execute = config.backend === "docker" ? executeDocker : executeLocal;

  return http.createServer(async (req, res) => {
    try {
      if (req.method === "GET" && req.url === "/healthz") {
        return json(res, 200, {
          ok: true,
          backend: config.backend,
          isolation: config.backend === "docker" ? "container" : config.useUnshare ? "namespaces" : "process",
          queue: queue.stats,
          languages: Object.keys(LANGUAGES),
        });
      }

      if (req.method === "POST" && req.url === "/execute") {
        if (!config.allowNoAuth) {
          const header = req.headers.authorization || "";
          const token = header.startsWith("Bearer ") ? header.slice(7) : "";
          if (!safeEqual(token, config.secret)) return json(res, 401, { error: "unauthorized" });
        }

        let body;
        try {
          body = JSON.parse(await readBody(req, config.maxBodyBytes));
        } catch (err) {
          if (err.status === 413) {
            res.once("finish", () => req.destroy()); // stop reading only after the reply is out
            return json(res, 413, { error: "request body too large" }, { connection: "close" });
          }
          return json(res, 400, { error: "invalid JSON" });
        }

        const problem = validate(config, body);
        if (problem) return json(res, 400, { error: problem });

        try {
          const out = await queue.run(() => execute(config, body.language, body.code, body.inputs));
          return json(res, 200, out);
        } catch (err) {
          if (err instanceof QueueFullError) return json(res, 429, { error: err.message }, { "retry-after": "2" });
          console.error("[runner] execution failure:", err);
          return json(res, 500, { error: "execution failed" });
        }
      }

      json(res, 404, { error: "not found" });
    } catch (err) {
      console.error("[runner] unhandled:", err);
      if (!res.headersSent) json(res, 500, { error: "internal error" });
    }
  });
}
