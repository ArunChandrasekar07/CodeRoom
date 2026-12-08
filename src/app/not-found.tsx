import Link from "next/link";
import { ArrowRight, Home, Plus } from "lucide-react";
import { Logo } from "@/components/Logo";

export const metadata = { title: "Page not found", robots: { index: false } };

export default function NotFound() {
  return (
    <main className="relative grid min-h-screen place-items-center overflow-hidden px-6 text-center">
      <div className="grid-bg absolute inset-0 opacity-60" aria-hidden />
      <div className="relative">
        <Link href="/" className="mb-10 inline-flex" aria-label="CodeRoom home">
          <Logo />
        </Link>
        <p className="eyebrow">404</p>
        <h1 className="mt-3 text-3xl font-semibold text-white sm:text-4xl">We could not find that page</h1>
        <p className="mx-auto mt-3 max-w-md text-muted">
          The link may be mistyped or the room code is invalid. Room codes look like <span className="font-mono text-slate-300">k7x-m2q-p9d</span>.
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link href="/" className="btn-primary">
            <Home size={16} /> Back home
          </Link>
          <Link href="/#start" className="btn-ghost">
            <Plus size={16} /> Start a room
          </Link>
          <Link href="/dashboard" className="btn-ghost">
            Dashboard <ArrowRight size={16} />
          </Link>
        </div>
      </div>
    </main>
  );
}
