// Interviewer scorecard: ratings and a recommendation. Stored per interview, visible only to its owner
// (and, ratings + recommendation only, on a share link the owner creates). Free-text notes never leave the owner's account.

export const CRITERIA = [
  { id: "problem", label: "Problem solving" },
  { id: "code", label: "Code quality" },
  { id: "communication", label: "Communication" },
  { id: "testing", label: "Testing and edge cases" },
] as const;

export type CriterionId = (typeof CRITERIA)[number]["id"];

export const RECOMMENDATIONS = [
  { id: "strong_no", label: "Strong no" },
  { id: "no", label: "No" },
  { id: "yes", label: "Yes" },
  { id: "strong_yes", label: "Strong yes" },
] as const;

export type RecommendationId = (typeof RECOMMENDATIONS)[number]["id"];

export interface Scorecard {
  ratings: Partial<Record<CriterionId, number>>;
  recommendation: RecommendationId | null;
}

export const emptyScorecard = (): Scorecard => ({ ratings: {}, recommendation: null });

/** Defensive parse of whatever the database returns. */
export function parseScorecard(v: unknown): Scorecard {
  const out = emptyScorecard();
  if (!v || typeof v !== "object") return out;
  const o = v as { ratings?: Record<string, unknown>; recommendation?: unknown };
  for (const c of CRITERIA) {
    const n = o.ratings?.[c.id];
    if (typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 5) out.ratings[c.id] = n;
  }
  if (RECOMMENDATIONS.some((r) => r.id === o.recommendation)) out.recommendation = o.recommendation as RecommendationId;
  return out;
}

export const hasScores = (s: Scorecard) => Object.keys(s.ratings).length > 0 || s.recommendation !== null;

/** 32 hex chars from crypto, used for share links. */
export function newShareToken(): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

export const formatClock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};
