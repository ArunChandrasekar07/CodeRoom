"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { authEnabled, getSupabase } from "@/lib/supabase";

interface AuthState {
  enabled: boolean;
  loading: boolean;
  user: User | null;
  token: string | null;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthState>({ enabled: false, loading: false, user: null, token: null, signOut: async () => {} });
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(authEnabled);

  useEffect(() => {
    const sb = getSupabase();
    if (!sb) return;
    let live = true;
    sb.auth.getSession().then(({ data }) => {
      if (!live) return;
      setSession(data.session);
      setLoading(false);
    });
    const { data: sub } = sb.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      setLoading(false);
    });
    return () => {
      live = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      enabled: authEnabled,
      loading,
      user: session?.user ?? null,
      token: session?.access_token ?? null,
      signOut: async () => {
        await getSupabase()?.auth.signOut();
      },
    }),
    [session, loading]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
