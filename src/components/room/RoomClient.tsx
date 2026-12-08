"use client";

import dynamic from "next/dynamic";
import type { RoomWorkspaceProps } from "./RoomWorkspace";

const RoomWorkspace = dynamic(() => import("./RoomWorkspace").then((m) => m.RoomWorkspace), {
  ssr: false,
  loading: () => (
    <div className="grid h-screen place-items-center text-sm text-muted">
      <span className="animate-pulse font-mono">Joining room…</span>
    </div>
  ),
});

export function RoomClient(props: RoomWorkspaceProps) {
  return <RoomWorkspace {...props} />;
}
