"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Logo } from "@/components/Logo";
import { getSupabase, safeNext } from "@/lib/supabase";
import { useAuth } from "./AuthProvider";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const { enabled, loading, user } = useAuth();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  useEffect(() => {
    if (user) router.replace(next);
  }, [user, next, router]);

  const redirectTo = () => `${window.location.origin}/login?next=${encodeURIComponent(next)}`;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const sb = getSupabase();
    if (!sb) return;
    setBusy(true);
    setError("");
    setInfo("");
    try {
      if (mode === "up") {
        const { data, error: err } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo() } });
        if (err) throw err;
        if (!data.session) setInfo("Account created. Check your email and click the confirmation link, then sign in.");
      } else {
        const { error: err } = await sb.auth.signInWithPassword({ email, password });
        if (err) throw err;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    const sb = getSupabase();
    if (!sb) return;
    setError("");
    const { error: err } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: redirectTo() } });
    if (err) setError(err.message);
  };

  return (
    <main className="grid min-h-screen place-items-center px-4 py-12">
      <div className="w-full max-w-sm">
        <Link href="/" className="mb-8 flex justify-center" aria-label="Home">
          <Logo />
        </Link>
        <div className="card p-6">
          <h1 className="text-xl font-semibold text-white">{mode === "in" ? "Sign in" : "Create your account"}</h1>
          <p className="mt-1 text-sm text-muted">Save interviews, replays and AI reports to your history. Candidates never need an account.</p>

          {!enabled && !loading ? (
            <p className="mt-6 rounded-lg border border-amber-300/20 bg-amber-300/10 p-3 text-sm text-amber-200" role="alert">
              Accounts are not configured on this deployment. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.
            </p>
          ) : (
            <>
              <button onClick={google} className="btn-ghost mt-6 h-11 w-full" type="button">
                <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden>
                  <path fill="#4285F4" d="M23 12.3c0-.8-.1-1.5-.2-2.3H12v4.4h6.2a5.3 5.3 0 0 1-2.3 3.5v2.9h3.7c2.2-2 3.4-4.9 3.4-8.5Z" />
                  <path fill="#34A853" d="M12 24c3.1 0 5.7-1 7.6-2.8l-3.7-2.9c-1 .7-2.3 1.1-3.9 1.1-3 0-5.5-2-6.4-4.7H1.8v3A12 12 0 0 0 12 24Z" />
                  <path fill="#FBBC05" d="M5.6 14.7a7.2 7.2 0 0 1 0-4.6v-3H1.8a12 12 0 0 0 0 10.6l3.8-3Z" />
                  <path fill="#EA4335" d="M12 4.8c1.7 0 3.2.6 4.4 1.7l3.3-3.3A12 12 0 0 0 1.8 7.1l3.8 3C6.5 6.8 9 4.8 12 4.8Z" />
                </svg>
                Continue with Google
              </button>
              <div className="my-5 flex items-center gap-3 text-xs text-subtle">
                <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
              </div>
              <form onSubmit={submit} className="space-y-3">
                <label className="block">
                  <span className="mb-1 block text-xs text-muted">Email</span>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="h-11 w-full rounded-lg border border-line bg-bg px-3 text-sm text-white focus:border-brand/60 focus:outline-none focus:ring-2 focus:ring-brand/30"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs text-muted">Password</span>
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete={mode === "in" ? "current-password" : "new-password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="h-11 w-full rounded-lg border border-line bg-bg px-3 text-sm text-white focus:border-brand/60 focus:outline-none focus:ring-2 focus:ring-brand/30"
                  />
                </label>
                <button type="submit" disabled={busy} className="btn-primary h-11 w-full">
                  {busy ? "Please wait…" : mode === "in" ? "Sign in" : "Create account"}
                </button>
              </form>
              <div className="mt-3 min-h-5 text-sm" role="alert">
                {error && <p className="text-rose-400">{error}</p>}
                {info && <p className="text-accent">{info}</p>}
              </div>
              <button
                type="button"
                onClick={() => {
                  setMode(mode === "in" ? "up" : "in");
                  setError("");
                  setInfo("");
                }}
                className="mt-2 text-sm text-brand-soft hover:underline"
              >
                {mode === "in" ? "New here? Create an account" : "Already have an account? Sign in"}
              </button>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
