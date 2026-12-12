// Interviewer copilot: reads the candidate's current code and suggests what to probe next.
import { askJson, extractJson } from "./llm.ts";

type Env = Record<string, string | undefined>;
type FetchLike = typeof fetch;

export interface CopilotInput {
  code: string;
  language: string;
  problemTitle?: string;
  problemStatement?: string;
}

export interface Copilot {
  observations: string[];
  questions: { q: string; why: string }[];
  generatedAt: number;
}

const SYSTEM = `You are a copilot for a technical interviewer who is watching a candidate code live. You see only the candidate's current code.
Reply with ONE JSON object: {"observations": string[], "questions": [{"q": string, "why": string}]}.
- observations: 2 to 4 short, factual notes about the current code (approach, complexity, bugs, edge cases not handled). No guesses about the person.
- questions: 3 to 5 follow-up questions the interviewer could ask next, ordered from easiest to hardest. "why" says in under 12 words what the question tests.
- Keep every string under 220 characters. Be specific to the code shown. If the code is empty or only a template, say so in observations and suggest opening questions about approach.
Never reveal a full solution.`;

export const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s);

export function buildCopilotMessage(i: CopilotInput): string {
  return [
    i.problemTitle ? `Problem: ${clip(i.problemTitle, 120)}` : "Problem: (free coding, none selected)",
    i.problemStatement ? `Statement: ${clip(i.problemStatement, 1200)}` : "",
    `Language: ${clip(i.language, 20)}`,
    "Candidate's current code:",
    "```",
    clip(i.code, 6000),
    "```",
  ]
    .filter(Boolean)
    .join("\n");
}

const list = (v: unknown, max: number) =>
  (Array.isArray(v) ? v : []).filter((x) => typeof x === "string" && x.trim()).slice(0, max).map((x) => clip(String(x).trim(), 240));

export function parseCopilot(raw: string): Copilot {
  const o = extractJson(raw);
  const questions = (Array.isArray(o.questions) ? o.questions : [])
    .map((q) => q as Record<string, unknown>)
    .filter((q) => typeof q?.q === "string" && q.q.trim())
    .slice(0, 5)
    .map((q) => ({ q: clip(String(q.q).trim(), 240), why: typeof q.why === "string" ? clip(q.why.trim(), 120) : "" }));
  const observations = list(o.observations, 4);
  if (questions.length === 0 && observations.length === 0) throw new Error("The AI reply had no suggestions.");
  return { observations, questions, generatedAt: Date.now() };
}

export async function generateCopilot(i: CopilotInput, env: Env = process.env, doFetch: FetchLike = fetch): Promise<Copilot> {
  const raw = await askJson(SYSTEM, buildCopilotMessage(i), env, doFetch, { temperature: 0.3, maxTokens: 4096, timeoutMs: 30_000 });
  return parseCopilot(raw);
}
