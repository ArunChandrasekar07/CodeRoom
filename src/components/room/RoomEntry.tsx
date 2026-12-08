"use client";

import { useEffect, useState } from "react";
import { Logo } from "@/components/Logo";
import { useAuth } from "@/components/auth/AuthProvider";
import { getSupabase } from "@/lib/supabase";
import { randomIdentity } from "@/lib/room";
import { RoomClient } from "./RoomClient";
import type { RoomDetails } from "./RoomWorkspace";

type Role = "owner" | "candidate" | "open";

const NAME_KEY = "coderoom:name"; // localStorage: a candidate whose tab closes or crashes rejoins without retyping
const UID_KEY = "coderoom:uid";

function candidateUid() {
  try {
    let id = localStorage.getItem(UID_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(UID_KEY, id);
    }
    return id;
  } catch {
    return crypto.randomUUID();
  }
}
const COLOR_KEY = "coderoom:color";

function stableColor() {
  try {
    const c = sessionStorage.getItem(COLOR_KEY);
    if (c) return c;
    const next = randomIdentity().color;
    sessionStorage.setItem(COLOR_KEY, next);
    return next;
  } catch {
    return randomIdentity().color;
  }
}

/**
 * Works out who is entering before the editor mounts:
 * - the signed-in interviewer who owns this room joins with their account name,
 * - anyone else is a candidate and is asked for their name once,
 * - with accounts switched off (local dev) everyone joins openly with a random name.
 */
export function RoomEntry({ roomId }: { roomId: string }) {
  const { user, loading, enabled } = useAuth();
  const [role, setRole] = useState<Role | null>(null);
  const [details, setDetails] = useState<RoomDetails | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [openId] = useState(() => randomIdentity());

  useEffect(() => {
    if (!enabled) return setRole("open");
    if (loading) return;
    const sb = getSupabase();
    if (!user || !sb) return setRole("candidate");
    let off = false;
    void sb
      .from("interviews")
      .select("*")
      .eq("room", roomId)
      .maybeSingle()
      .then(({ data }) => {
        if (off) return;
        if (data) {
          // select("*") so ownership still resolves on a database that has not had the newest columns added yet.
          setDetails({ title: data.title as string, candidate: (data.candidate as string | null) ?? null, durationMin: (data.duration_min as number | null) ?? null });
          setRole("owner");
        } else setRole("candidate");
      });
    return () => {
      off = true;
    };
  }, [enabled, loading, user, roomId]);

  useEffect(() => {
    try {
      setName(localStorage.getItem(NAME_KEY) || "");
    } catch {
      setName("");
    }
  }, []);

  if (role === null || name === null) {
    return (
      <div className="grid h-screen place-items-center text-sm text-muted">
        <span className="animate-pulse font-mono">Joining room…</span>
      </div>
    );
  }

  if (role === "owner") {
    const m = user?.user_metadata as { full_name?: string; name?: string } | undefined;
    const display = (m?.full_name || m?.name || user?.email?.split("@")[0] || "Interviewer").slice(0, 40);
    return <RoomClient roomId={roomId} identity={{ name: display, color: stableColor(), role: "interviewer", uid: user?.id ?? "owner" }} isOwner canControl details={details} />;
  }

  if (role === "open") {
    return <RoomClient roomId={roomId} identity={{ ...openId, role: "candidate", uid: candidateUid() }} isOwner={false} canControl details={null} />;
  }

  if (!name) {
    const submit = (e: React.FormEvent) => {
      e.preventDefault();
      const n = draft.trim().replace(/\s+/g, " ").slice(0, 40);
      if (!n) return;
      try {
        localStorage.setItem(NAME_KEY, n);
      } catch {}
      setName(n);
    };
    return (
      <main className="grid min-h-screen place-items-center bg-bg p-6">
        <form onSubmit={submit} className="card w-full max-w-sm space-y-4 p-6">
          <Logo size={26} />
          <div>
            <h1 className="text-xl font-semibold text-white">Join the interview</h1>
            <p className="mt-1 text-sm text-muted">Enter your name so the interviewer knows who you are. No account needed.</p>
          </div>
          <label htmlFor="cand-name" className="sr-only">Your name</label>
          <input
            id="cand-name"
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={40}
            placeholder="Your full name"
            autoComplete="name"
            className="h-11 w-full rounded-lg border border-line bg-bg px-3.5 text-sm text-white placeholder:text-subtle focus:border-brand/60 focus:outline-none focus:ring-2 focus:ring-brand/30"
          />
          <button type="submit" disabled={!draft.trim()} className="btn-primary h-11 w-full">Join room</button>
        </form>
      </main>
    );
  }

  return <RoomClient roomId={roomId} identity={{ name, color: stableColor(), role: "candidate", uid: candidateUid() }} isOwner={false} canControl={false} details={null} />;
}
