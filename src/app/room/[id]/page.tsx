import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { isValidRoomId } from "@/lib/room";
import { RoomClient } from "@/components/room/RoomClient";

export const metadata: Metadata = { title: "Interview room", robots: { index: false } };

export default async function RoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isValidRoomId(id)) notFound();
  return <RoomClient roomId={id} />;
}
