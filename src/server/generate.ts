// AI problem generator. The model writes a problem, a reference solution and test INPUTS.
// The expected outputs are NOT taken from the model: they are produced by running the reference solution
// in the sandbox, and the problem is rejected if that solution disagrees with the examples it was written with.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import { askJson, extractJson, LlmError } from "./llm.ts";
import { normalizeOutput, type CaseResult } from "./judge.ts";
import { signingSecret } from "./signing.ts";

type Env = Record<string, string | undefined>;
type FetchLike = typeof fetch;

export interface ExecResult {
  compile: { ok: boolean; stderr: string; timedOut: boolean } | null;
  results: CaseResult[];
}
export type ExecFn = (language: string, code: string, inputs: string[]) => Promise<ExecResult>;

export interface SuiteCase {
  name: string;
  input: string;
  expected: string;
}

export interface GeneratedPublic {
  title: string;
  statement: string;
  input: string;
  output: string;
  constraints: string[];
  examples: { input: string; output: string }[];
}

export interface Draft extends GeneratedPublic {
  referenceSolution: string;
  tests: { name: string; input: string }[];
}

export class GenError extends Error {}

export const DIFFICULTIES = ["Easy", "Medium", "Hard"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

const SYSTEM = `You write coding-interview problems for a live interview platform. Reply with ONE JSON object and nothing else.

Fields:
- title: short string
- statement: 2 to 6 sentences, self-contained
- input: the exact stdin format, in words
- output: the exact stdout format, in words
- constraints: array of 2 to 5 short strings
- examples: array of exactly 2 objects {"input": string, "output": string} (stdin text and exact stdout text)
- referenceSolution: a complete, correct and efficient Python 3 program that reads stdin and prints stdout
- tests: array of 8 to 10 objects {"name": string, "input": string}. Cover edge cases (smallest input, duplicates, negatives or empty where legal) and 1 or 2 larger inputs. Each input is stdin text under 1500 characters.

Rules:
- The correct output must be UNIQUE and deterministic. Never ask for "any valid answer" or an unordered result.
- Plain stdin/stdout only. No randomness, no files, no network.
- Every test input must satisfy the constraints you state.
- Do not include expected outputs for tests; they are computed by running referenceSolution.`;

export function buildPrompt(topic: string, difficulty: Difficulty, minutes: number | null): string {
  return [
    `Topic or idea from the interviewer: ${topic}`,
    `Difficulty: ${difficulty}`,
    minutes ? `The candidate has about ${minutes} minutes, so size the problem to fit.` : "",
    "Write the problem now.",
  ]
    .filter(Boolean)
    .join("\n");
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

export function parseDraft(raw: string): Draft {
  const o = extractJson(raw);
  const title = str(o.title, 100).trim();
  const statement = str(o.statement, 4000).trim();
  const referenceSolution = str(o.referenceSolution, 20_000);
  if (!title || !statement) throw new GenError("The AI reply had no title or statement.");
  if (referenceSolution.trim().length < 10) throw new GenError("The AI reply had no reference solution.");

  const examples = (Array.isArray(o.examples) ? o.examples : [])
    .map((e) => e as Record<string, unknown>)
    .filter((e) => typeof e?.input === "string" && typeof e?.output === "string")
    .slice(0, 3)
    .map((e) => ({ input: String(e.input).slice(0, 1500), output: String(e.output).slice(0, 1500) }));
  if (examples.length === 0) throw new GenError("The AI reply had no examples.");

  const seen = new Set<string>();
  const tests: { name: string; input: string }[] = [];
  for (const t of Array.isArray(o.tests) ? o.tests : []) {
    const r = t as Record<string, unknown>;
    if (typeof r?.input !== "string" || r.input.length === 0 || r.input.length > 2000) continue;
    const input = r.input.endsWith("\n") ? r.input : r.input + "\n";
    if (seen.has(input)) continue;
    seen.add(input);
    tests.push({ name: str(r.name, 60).trim() || `case ${tests.length + 1}`, input });
    if (tests.length >= 12) break;
  }
  if (tests.length < 4) throw new GenError("The AI reply had too few usable tests.");

  return {
    title,
    statement,
    input: str(o.input, 1000).trim(),
    output: str(o.output, 1000).trim(),
    constraints: (Array.isArray(o.constraints) ? o.constraints : []).filter((c) => typeof c === "string").slice(0, 6).map((c) => String(c).slice(0, 200)),
    examples,
    referenceSolution,
    tests,
  };
}

// "[0, 1]" and "0 1" are the same answer written two ways; only the model's formatting differs.
const tokens = (s: string) => s.replace(/[\[\](){},"'`]/g, " ").split(/\s+/).filter(Boolean).join(" ").toLowerCase();
const clipShow = (s: string) => JSON.stringify(s.length > 80 ? s.slice(0, 80) + "…" : s);

const ok = (r: CaseResult | undefined) => !!r && !r.timedOut && !r.truncated && r.exitCode === 0 && !r.signal;

/** Runs the reference solution and turns the draft into a public problem plus a verified hidden suite. */
export async function verifyDraft(d: Draft, exec: ExecFn): Promise<{ problem: GeneratedPublic; cases: SuiteCase[] }> {
  const inputs = [...d.examples.map((e) => e.input.replace(/\n?$/, "\n")), ...d.tests.map((t) => t.input)];
  const { compile, results } = await exec("python", d.referenceSolution, inputs);
  if (compile && !compile.ok) throw new GenError("The reference solution did not compile.");

  // The examples shown to candidates use what the reference really prints, so the format always matches a working program.
  const examples = d.examples.map((e, i) => {
    const r = results[i];
    if (!ok(r)) throw new GenError(`The reference solution failed on example ${i + 1} (input ${clipShow(e.input)}).`);
    const got = normalizeOutput(r!.stdout);
    if (got !== normalizeOutput(e.output) && tokens(got) !== tokens(e.output)) {
      throw new GenError(`The reference solution disagrees with example ${i + 1}: for input ${clipShow(e.input)} it printed ${clipShow(got)} but the example says ${clipShow(e.output)}. Make the example match what the program prints.`);
    }
    return { input: e.input, output: got };
  });

  const cases: SuiteCase[] = [];
  d.tests.forEach((t, i) => {
    const r = results[d.examples.length + i];
    if (!ok(r)) return; // an input the reference cannot answer is dropped, never graded
    const expected = normalizeOutput(r!.stdout);
    if (expected === "") return;
    cases.push({ name: t.name, input: t.input, expected });
  });
  if (cases.length < 4) throw new GenError("Fewer than 4 tests passed verification.");

  const { referenceSolution: _drop, tests: _tests, ...problem } = d;
  void _drop;
  void _tests;
  return { problem: { ...problem, examples }, cases };
}

export interface GenerateResult {
  problem: GeneratedPublic;
  cases: SuiteCase[];
  attempts: number;
  droppedTests: number;
}

export async function generateProblem(
  topic: string,
  difficulty: Difficulty,
  minutes: number | null,
  exec: ExecFn,
  env: Env = process.env,
  doFetch: FetchLike = fetch
): Promise<GenerateResult> {
  let feedback = "";
  let lastErr = "";
  for (let attempt = 1; attempt <= 3; attempt++) {
    const raw = await askJson(SYSTEM, buildPrompt(topic, difficulty, minutes) + feedback, env, doFetch, { temperature: 0.5, maxTokens: 8192, timeoutMs: 50_000 });
    let draft: Draft;
    try {
      draft = parseDraft(raw);
      const v = await verifyDraft(draft, exec);
      return { problem: v.problem, cases: v.cases, attempts: attempt, droppedTests: draft.tests.length - v.cases.length };
    } catch (err) {
      if (!(err instanceof GenError) && !(err instanceof LlmError)) throw err;
      lastErr = err.message;
      feedback = `\n\nYour previous attempt was rejected: ${lastErr} Fix that and reply with the full JSON again.`;
    }
  }
  throw new GenError(`Could not produce a verified problem (${lastErr}). Try a more specific topic.`);
}

// ---------- Sealed suite: hidden tests that travel inside the shared room state ----------
// Candidates can read the room state, so the tests are encrypted (AES-256-GCM) and bound to the room.
// Only this server can open them; any tampering makes decryption fail.

const key = () => createHash("sha256").update("coderoom-suite|" + signingSecret()).digest();
const MAX_SEALED_JSON = 24_000;

export function sealSuite(roomId: string, cases: SuiteCase[]): string {
  let use = cases.slice();
  let payload = JSON.stringify({ r: roomId, c: use });
  while (payload.length > MAX_SEALED_JSON && use.length > 4) {
    use = use.slice(0, -1);
    payload = JSON.stringify({ r: roomId, c: use });
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([cipher.update(gzipSync(Buffer.from(payload))), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), enc]).toString("base64url");
}

export function openSuite(token: string, roomId: string): SuiteCase[] | null {
  try {
    const buf = Buffer.from(token, "base64url");
    if (buf.length < 30) return null;
    const d = createDecipheriv("aes-256-gcm", key(), buf.subarray(0, 12));
    d.setAuthTag(buf.subarray(12, 28));
    const raw = gunzipSync(Buffer.concat([d.update(buf.subarray(28)), d.final()])).toString();
    const o = JSON.parse(raw) as { r?: string; c?: SuiteCase[] };
    if (o.r !== roomId || !Array.isArray(o.c) || o.c.length === 0) return null;
    return o.c.filter((c) => typeof c?.input === "string" && typeof c?.expected === "string" && typeof c?.name === "string").slice(0, 12);
  } catch {
    return null;
  }
}

/** Short stable id used in signed grade records for a sealed suite. */
export const suiteId = (token: string) => "ai-" + createHash("sha256").update(token).digest("hex").slice(0, 10);
