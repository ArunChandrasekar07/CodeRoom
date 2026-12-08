import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** Accounts are optional: without these two variables the app still works as anonymous rooms. */
export const authEnabled = Boolean(URL && KEY);

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient | null {
  if (!authEnabled) return null;
  if (!client) {
    client = createClient(URL!, KEY!, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" },
    });
  }
  return client;
}

export interface InterviewRecord {
  id: string;
  room: string;
  title: string;
  candidate: string | null;
  created_at: string;
  report: unknown;
  report_at: string | null;
  ended_at?: string | null;
  duration_min?: number | null;
  scorecard?: unknown;
  share_token?: string | null;
}

/** Only allow same-site relative redirects after login. */
export const safeNext = (next: string | null | undefined, fallback = "/dashboard") =>
  next && next.startsWith("/") && !next.startsWith("//") && !next.includes("\\") ? next : fallback;
