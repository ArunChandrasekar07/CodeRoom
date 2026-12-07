import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { isValidRoomId } from "@/lib/room";
import { ReplayClient } from "@/components/replay/ReplayClient";

export const metadata: Metadata = { title: "Session replay", robots: { index: false } };

export default async function ReplayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isValidRoomId(id)) notFound();
  return <ReplayClient roomId={id} />;
}
