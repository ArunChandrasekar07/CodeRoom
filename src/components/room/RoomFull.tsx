"use client";

import Link from "next/link";
import { Logo } from "@/components/Logo";

/** Shown to a second candidate: an interview room has one interviewer and one candidate. */
export function RoomFull() {
  return (
    <main className="grid min-h-screen place-items-center bg-bg p-6 text-center">
      <div className="flex max-w-md flex-col items-center gap-5" data-testid="room-full">
        <Logo size={28} />
        <h1 className="text-2xl font-semibold text-white">This room already has a candidate</h1>
        <p className="text-sm text-muted">
          An interview room is for one interviewer and one candidate. If you are that candidate and joined from another device or tab that
          just closed, wait a few seconds and try again.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <button onClick={() => window.location.reload()} className="btn-primary text-xs">Try again</button>
          <Link href="/" className="btn-ghost text-xs">Back to home</Link>
        </div>
      </div>
    </main>
  );
}
