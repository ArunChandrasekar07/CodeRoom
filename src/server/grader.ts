import tests from "./problem-tests.json";
import { buildGrade, type Grade } from "./judge";
import { execute } from "./runner-client";

type TestCase = { name: string; input: string; expected: string };
const BANK = tests as Record<string, TestCase[]>;

export const hasTests = (problemId: string) => Array.isArray(BANK[problemId]);

export async function gradeSubmission(problemId: string, language: string, code: string): Promise<Grade> {
  return gradeCases(BANK[problemId], language, code);
}

/** Grades against an explicit list of cases (used for AI-generated suites opened from a sealed token). */
export async function gradeCases(cases: TestCase[], language: string, code: string): Promise<Grade> {
  const { compile, results } = await execute(
    language,
    code,
    cases.map((c) => c.input)
  );
  return buildGrade(
    cases.map((c) => c.name),
    cases.map((c) => c.expected),
    compile,
    results
  );
}
