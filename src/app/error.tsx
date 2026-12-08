"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Logo } from "@/components/Logo";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="grid min-h-screen place-items-center px-6 text-center">
      <div>
        <Link href="/" className="mb-10 inline-flex" aria-label="CodeRoom home">
          <Logo />
        </Link>
        <p className="eyebrow">Something went wrong</p>
        <h1 className="mt-3 text-3xl font-semibold text-white">This page hit an unexpected error</h1>
        <p className="mx-auto mt-3 max-w-md text-muted">Your room and code are safe; they live on the sync server. Try again, or go back home.</p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <button onClick={reset} className="btn-primary">
            Try again
          </button>
          <Link href="/" className="btn-ghost">
            Back home
          </Link>
        </div>
        {error.digest && <p className="mt-6 font-mono text-xs text-subtle">Reference: {error.digest}</p>}
      </div>
    </main>
  );
}
