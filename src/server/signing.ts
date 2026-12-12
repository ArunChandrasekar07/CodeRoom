import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export interface GradeProof {
  ts: number;
  codeHash: string;
  sig: string;
}

export const hashCode = (code: string) => createHash("sha256").update(code).digest("hex").slice(0, 32);

export function signingSecret(): string {
  const s = process.env.SIGNING_SECRET || process.env.RUNNER_SECRET;
  if (!s) throw new Error("SIGNING_SECRET (or RUNNER_SECRET) must be set");
  return s;
}

export interface SignedFields {
  roomId: string;
  problemId: string;
  language: string;
  codeHash: string;
  verdict: string;
  passed: number;
  total: number;
  ts: number;
}

const canonical = (f: SignedFields) =>
  [f.roomId, f.problemId, f.language, f.codeHash, f.verdict, f.passed, f.total, f.ts].join("|");

export const signGrade = (f: SignedFields): string => createHmac("sha256", signingSecret()).update(canonical(f)).digest("hex");

/** Lets the report tell server-computed results apart from anything a participant typed into the shared doc. */
export function verifyGrade(f: SignedFields, sig: string): boolean {
  try {
    const expected = Buffer.from(signGrade(f), "hex");
    const given = Buffer.from(String(sig), "hex");
    return expected.length === given.length && timingSafeEqual(expected, given);
  } catch {
    return false;
  }
}
