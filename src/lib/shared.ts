import type { Grade } from "../server/judge";

/** Shapes stored in the shared Yjs document (visible to everyone in the room). */
export interface SharedRun {
  by: string;
  at: number;
  language: string;
  stdout?: string;
  stderr?: string;
  exitCode?: number | null;
  timedOut?: boolean;
  truncated?: boolean;
  timeMs?: number;
  compileError?: string;
  error?: string;
  inBrowser?: boolean;
}

export interface SharedGrade {
  by: string;
  at: number;
  problemId: string;
  language: string;
  grade?: Grade;
  error?: string;
}

export interface Busy {
  by: string;
  /** Unique per connection, so two people with the same display name never share a lock. */
  byId?: number;
  since: number;
  kind: "run" | "grade";
}

export const BUSY_TTL_MS = 90_000;
export const isBusy = (b: Busy | undefined | null) => !!b && Date.now() - b.since < BUSY_TTL_MS;
