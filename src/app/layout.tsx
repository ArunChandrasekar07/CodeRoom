import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AuthProvider } from "@/components/auth/AuthProvider";

export const metadata: Metadata = {
  title: {
    default: "CodeRoom — Real-time technical interviews",
    template: "%s · CodeRoom",
  },
  description:
    "Run live coding interviews with a collaborative editor, sandboxed execution, session replay and AI-generated feedback.",
  keywords: ["coding interview", "collaborative editor", "CRDT", "Yjs", "technical hiring"],
  openGraph: {
    title: "CodeRoom — Real-time technical interviews",
    description: "Collaborative coding interviews with session replay and AI feedback.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#07080b",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
