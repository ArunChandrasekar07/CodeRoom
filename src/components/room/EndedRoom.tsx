"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Film, LayoutDashboard, RotateCcw } from "lucide-react";
import { Logo } from "@/components/Logo";
import { useAuth } from "@/components/auth/AuthProvider";
import { getSupabase } from "@/lib/supabase";

/** Shown instead of the editor once the interviewer ends an interview. Only the owner gets the extra actions. */
export function EndedRoom({ roomId }: { roomId: string }) {
  const router = useRouter();
  const { user } = useAuth();
  const [isOwner, setIsOwner] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    const sb = getSupabase();
    if (!user || !sb) return setIsOwner(false);
    let off = false;
    void sb.from("interviews").select("id").eq("room", roomId).maybeSingle().then(({ data }) => !off && setIsOwner(!!data));
    return () => {
      off = true;
    };
  }, [user, roomId]);

  const reopen = async () => {
    const sb = getSupabase();
    if (!sb) return;
    setBusy(true);
    const { error } = await sb.from("interviews").update({ ended_at: null }).eq("room", roomId);
    if (error) {
      setErr("Could not reopen. Try again.");
      setBusy(false);
      return;
    }
    router.refresh();
  };

  return (
    <main className="grid min-h-screen place-items-center bg-bg p-6 text-center">
      <div className="flex max-w-md flex-col items-center gap-5">
        <Logo size={28} />
        <h1 className="text-2xl font-semibold text-white">This interview has ended</h1>
        <p className="text-sm text-muted">The room is closed. If you were the candidate, thanks for your time; the interviewer will follow up.</p>
        {isOwner && (
          <div className="flex flex-wrap justify-center gap-2">
            <Link href={`/replay/${roomId}`} className="btn-primary text-xs"><Film size={14} /> Replay &amp; report</Link>
            <button onClick={() => void reopen()} disabled={busy} className="btn-ghost text-xs"><RotateCcw size={14} /> Reopen interview</button>
            <Link href="/dashboard" className="btn-ghost text-xs"><LayoutDashboard size={14} /> Dashboard</Link>
          </div>
        )}
        {err && <p className="text-xs text-rose-400" role="alert">{err}</p>}
        <Link href="/" className="text-xs text-subtle underline">Back to home</Link>
      </div>
    </main>
  );
}
