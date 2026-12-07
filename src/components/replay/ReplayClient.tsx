"use client";

import dynamic from "next/dynamic";

const ReplayView = dynamic(() => import("./ReplayView").then((m) => m.ReplayView), {
  ssr: false,
  loading: () => (
    <div className="grid h-screen place-items-center text-sm text-muted">
      <span className="animate-pulse font-mono">Loading recording…</span>
    </div>
  ),
});

export function ReplayClient({ roomId }: { roomId: string }) {
  return <ReplayView roomId={roomId} />;
}
