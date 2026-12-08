import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { isValidRoomId } from "@/lib/room";
import { roomState } from "@/server/rooms";
import { EndedRoom } from "@/components/room/EndedRoom";
import { RoomClient } from "@/components/room/RoomClient";

export const metadata: Metadata = {
  title: "Interview room",
  description: "You have been invited to a live coding interview on CodeRoom. Open the link to join; no account needed.",
  robots: { index: false, follow: false },
  openGraph: { title: "Join the live coding interview", description: "Open the link to join the room. No account needed.", type: "website", images: [{ url: "/opengraph-image.jpg", width: 1200, height: 630, alt: "CodeRoom live coding interview" }] },
  twitter: { card: "summary_large_image", title: "Join the live coding interview", description: "Open the link to join the room. No account needed.", images: ["/opengraph-image.jpg"] },
};

export const dynamic = "force-dynamic";

export default async function RoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isValidRoomId(id)) notFound();
  const state = await roomState(id);
  if (state === "missing") notFound();
  if (state === "ended") return <EndedRoom roomId={id} />;
  return <RoomClient roomId={id} />;
}
