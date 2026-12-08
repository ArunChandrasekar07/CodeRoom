"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Plus } from "lucide-react";
import { generateRoomId, parseRoomInput } from "@/lib/room";
import { getSupabase } from "@/lib/supabase";
import { useAuth } from "@/components/auth/AuthProvider";

export function RoomLauncher() {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  const { user } = useAuth();

  const [busy, setBusy] = useState(false);

  const create = async () => {
    setError("");
    const sb = getSupabase();
    if (!sb) {
      // Local development without accounts: rooms are open.
      router.push(`/room/${generateRoomId()}`);
      return;
    }
    if (!user) {
      router.push("/login?next=/dashboard");
      return;
    }
    setBusy(true);
    const room = generateRoomId();
    const { error: err } = await sb.from("interviews").insert({ room, title: "Untitled interview" });
    if (err) {
      setBusy(false);
      setError("Could not create the interview. Please try again.");
      return;
    }
    router.push(`/room/${room}`);
  };

  const join = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = parseRoomInput(value);
    if (!id) {
      setError("Enter a valid room code, like k7x-m2q-p9d");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/rooms/${id}`, { cache: "no-store" });
      if (res.status === 404) setError("No interview found for this code. Check it with your interviewer.");
      else if (res.status === 410) setError("This interview has ended.");
      else if (res.status === 429) setError("Too many attempts. Wait a minute and try again.");
      else if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        setError(res.status === 503 && d.error ? d.error : "Could not check this code right now. Try again.");
      }
      else {
        router.push(`/room/${id}`);
        return;
      }
    } catch {
      setError("Could not reach the server. Try again.");
    }
    setBusy(false);
  };

  return (
    <div id="start" className="mx-auto mt-10 w-full max-w-xl scroll-mt-28">
      <div className="card p-2 shadow-glow">
        <div className="flex flex-col gap-2 sm:flex-row">
          <button onClick={() => void create()} disabled={busy} className="btn-primary h-12 flex-1 text-[15px]">
            <Plus size={18} /> {user || !getSupabase() ? "Create interview room" : "Sign in to create a room"}
          </button>
          <form onSubmit={(e) => void join(e)} className="flex flex-1 gap-2">
            <label htmlFor="room-code" className="sr-only">
              Room code
            </label>
            <input
              id="room-code"
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                setError("");
              }}
              placeholder="Join with a code"
              autoComplete="off"
              spellCheck={false}
              className="h-12 min-w-0 flex-1 rounded-lg border border-line bg-bg px-3.5 font-mono text-sm text-white placeholder:text-subtle focus:border-brand/60 focus:outline-none focus:ring-2 focus:ring-brand/30"
            />
            <button type="submit" disabled={busy} className="btn-ghost h-12 w-12 !px-0" aria-label="Join room">
              <ArrowRight size={18} />
            </button>
          </form>
        </div>
      </div>
      <p className="mt-3 h-5 text-center text-xs text-rose-400" role="alert">
        {error}
      </p>
    </div>
  );
}
