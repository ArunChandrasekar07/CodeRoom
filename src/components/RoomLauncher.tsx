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

  const create = async () => {
    const room = generateRoomId();
    const sb = getSupabase();
    if (user && sb) {
      // Signed in: save it to the interviewer's history. Falls back to an anonymous room if saving fails.
      const { error: err } = await sb.from("interviews").insert({ room, title: "Untitled interview" });
      if (err) setError("Could not save this interview to your history, so it was opened as an anonymous room.");
    }
    router.push(`/room/${room}`);
  };

  const join = (e: React.FormEvent) => {
    e.preventDefault();
    const id = parseRoomInput(value);
    if (!id) {
      setError("Enter a valid room code, like k7x-m2q-p9d");
      return;
    }
    router.push(`/room/${id}`);
  };

  return (
    <div id="start" className="mx-auto mt-10 w-full max-w-xl scroll-mt-28">
      <div className="card p-2 shadow-glow">
        <div className="flex flex-col gap-2 sm:flex-row">
          <button onClick={() => void create()} className="btn-primary h-12 flex-1 text-[15px]">
            <Plus size={18} /> Create interview room
          </button>
          <form onSubmit={join} className="flex flex-1 gap-2">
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
            <button type="submit" className="btn-ghost h-12 w-12 !px-0" aria-label="Join room">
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
