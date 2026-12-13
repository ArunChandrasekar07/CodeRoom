// Minimal JSON-mode LLM caller shared by the AI features (problem generator, interviewer copilot).
// Tries Gemini (with model fallbacks), then Groq, then OpenRouter. Keys stay on the server.

type Env = Record<string, string | undefined>;
type FetchLike = typeof fetch;

export class LlmError extends Error {
  status?: number;
  constructor(msg: string, status?: number) {
    super(msg);
    this.status = status;
  }
}

export interface AskOptions {
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
}

export const hasProvider = (env: Env = process.env) => !!(env.GEMINI_API_KEY || env.GROQ_API_KEY || env.OPENROUTER_API_KEY);

async function failure(provider: string, res: Response): Promise<LlmError> {
  let detail = "";
  try {
    const j = (await res.json()) as { error?: { message?: string } | string };
    const m = typeof j.error === "string" ? j.error : j.error?.message;
    if (m) detail = ": " + m.replace(/\s+/g, " ").slice(0, 140);
  } catch {}
  return new LlmError(`${provider} http ${res.status}${detail}`, res.status);
}

const EXCLUDE = /lite|image|tts|live|audio|vision|embed|robotics|computer|exp|thinking|learnlm|gemma/i;
const discovered = new Map<string, { at: number; models: string[] }>();

/** Asks the API which text models this key can use right now (names change and old ones are retired). */
async function discoverGeminiModels(env: Env, doFetch: FetchLike): Promise<string[]> {
  const base = env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com";
  const hit = discovered.get(base);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.models;
  const res = await doFetch(`${base}/v1beta/models?pageSize=200`, { headers: { "x-goog-api-key": env.GEMINI_API_KEY! }, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return [];
  const body = (await res.json()) as { models?: { name?: string; supportedGenerationMethods?: string[] }[] };
  const version = (n: string) => (n.includes("latest") ? 1000 : Number(/gemini-(\d+(?:\.\d+)?)/.exec(n)?.[1] ?? 0));
  const models = (body.models ?? [])
    .filter((m) => m.name && m.supportedGenerationMethods?.includes("generateContent"))
    .map((m) => m.name!.replace(/^models\//, ""))
    .filter((n) => /flash/i.test(n) && !EXCLUDE.test(n))
    .sort((x, y) => version(y) - version(x))
    .slice(0, 4);
  discovered.set(base, { at: Date.now(), models });
  return models;
}

/** One Gemini call with fallbacks: configured model, known aliases, then whatever the key can actually use. */
export async function geminiGenerate(system: string, user: string, env: Env, doFetch: FetchLike, o: AskOptions = {}): Promise<string> {
  const base = env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com";
  const tried = new Set<string>();
  const errors: string[] = [];
  let lastStatus: number | undefined;
  let saw404 = false;
  let stop = false;

  const attempt = async (model: string): Promise<string | null> => {
    tried.add(model);
    try {
      const res = await doFetch(`${base}/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY! },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [{ text: user }] }],
          // Generous limit: "thinking" models spend part of it before writing the JSON.
          generationConfig: { responseMimeType: "application/json", temperature: o.temperature ?? 0.4, maxOutputTokens: o.maxTokens ?? 8192 },
        }),
        signal: AbortSignal.timeout(o.timeoutMs ?? 45_000),
      });
      if (!res.ok) throw await failure(`gemini(${model})`, res);
      const body = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
      const text = body.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("");
      if (!text) throw new LlmError(`gemini(${model}) returned no text`);
      return text;
    } catch (err) {
      const st = (err as LlmError).status;
      lastStatus = st;
      if (st === 404) saw404 = true;
      errors.push((err as Error).message);
      // A bad key or an exhausted quota will not be fixed by another model.
      if (st === 401 || st === 403 || st === 429) stop = true;
      return null;
    }
  };

  for (const m of [...new Set([env.GEMINI_MODEL, "gemini-flash-latest", "gemini-2.5-flash"].filter(Boolean) as string[])]) {
    const t = await attempt(m);
    if (t) return t;
    if (stop) break;
  }
  if (!stop && saw404) {
    let more: string[] = [];
    try {
      more = (await discoverGeminiModels(env, doFetch)).filter((m) => !tried.has(m));
    } catch {}
    for (const m of more) {
      const t = await attempt(m);
      if (t) return t;
      if (stop) break;
    }
  }
  throw new LlmError(errors.join(" | ").slice(0, 360) || "gemini: no model tried", lastStatus);
}

/** Any OpenAI-compatible chat endpoint (Groq, OpenRouter). Returns the reply text. */
export async function chatCompat(
  provider: "groq" | "openrouter",
  system: string,
  user: string,
  env: Env,
  doFetch: FetchLike,
  o: AskOptions
): Promise<string> {
  const cfg =
    provider === "groq"
      ? { base: env.GROQ_BASE_URL || "https://api.groq.com/openai/v1", key: env.GROQ_API_KEY, model: env.GROQ_MODEL || "openai/gpt-oss-120b", json: true }
      : { base: env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1", key: env.OPENROUTER_API_KEY, model: env.OPENROUTER_MODEL || "openai/gpt-oss-120b:free", json: false };
  // Groq's gpt-oss models are reasoning models: hidden reasoning tokens share max_tokens, so a long JSON answer can be cut off and
  // Groq's strict JSON mode then fails with 400 "failed_generation". So: keep reasoning short, give room, and when JSON mode fails
  // retry the same model without it (extractJson copes with fences and chatter), then try the next model (limits are per model).
  const models = provider === "groq" ? [...new Set([cfg.model, "openai/gpt-oss-20b"])] : [cfg.model];
  const errors: LlmError[] = [];
  for (const model of models) {
    for (const json of cfg.json ? [true, false] : [false]) {
      const res = await doFetch(`${cfg.base}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${cfg.key}`, ...(provider === "openrouter" ? { "x-title": "CodeRoom" } : {}) },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
          temperature: o.temperature ?? 0.4,
          max_tokens: Math.min(o.maxTokens ?? 4000, 8192),
          ...(provider === "groq" && /gpt-oss/.test(model) ? { reasoning_effort: "low" } : {}),
          ...(json ? { response_format: { type: "json_object" } } : {}),
        }),
        signal: AbortSignal.timeout(o.timeoutMs ?? 45_000),
      });
      if (res.ok) {
        const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
        const text = body.choices?.[0]?.message?.content;
        if (text) return text;
        errors.push(new LlmError(`${provider} returned no text`));
        break;
      }
      const err = await failure(provider, res);
      errors.push(err);
      if (json && res.status === 400) continue; // JSON mode refused: same model again without it
      break; // 429 / 5xx / 404: this model is out, try the next one
    }
  }
  const last = errors[errors.length - 1];
  throw new LlmError([...new Set(errors.map((e) => e.message))].join(" | ").slice(0, 300), last?.status);
}

/** Returns the raw JSON text from the first provider that answers. Throws LlmError listing why each failed. */
export async function askJson(system: string, user: string, env: Env = process.env, doFetch: FetchLike = fetch, o: AskOptions = {}): Promise<string> {
  const order: ("gemini" | "groq" | "openrouter")[] = [];
  if (env.GEMINI_API_KEY) order.push("gemini");
  if (env.GROQ_API_KEY) order.push("groq");
  if (env.OPENROUTER_API_KEY) order.push("openrouter");
  if (order.length === 0) throw new LlmError("No AI provider is configured (set GEMINI_API_KEY, GROQ_API_KEY or OPENROUTER_API_KEY).");
  const errors: string[] = [];
  for (const p of order) {
    try {
      return p === "gemini" ? await geminiGenerate(system, user, env, doFetch, o) : await chatCompat(p, system, user, env, doFetch, o);
    } catch (err) {
      errors.push(`${p}: ${(err as Error).message}`);
    }
  }
  throw new LlmError(errors.join("; ").slice(0, 400));
}

/** Pulls a JSON object out of a model reply, tolerating code fences or stray prose. */
export function extractJson(raw: string): Record<string, unknown> {
  let s = raw.trim();
  s = s.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const a = s.indexOf("{");
  const b = s.lastIndexOf("}");
  if (a < 0 || b <= a) throw new LlmError("The AI reply was not valid JSON.");
  try {
    const v = JSON.parse(s.slice(a, b + 1));
    if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {}
  throw new LlmError("The AI reply was not valid JSON.");
}
