"use client";

import Link from "next/link";
import { LayoutDashboard, LogOut } from "lucide-react";
import { useAuth } from "./AuthProvider";

export function AuthNav() {
  const { enabled, loading, user, signOut } = useAuth();
  if (!enabled || loading) return null;
  if (!user) {
    return (
      <Link href="/login" className="btn-ghost">
        Sign in
      </Link>
    );
  }
  return (
    <>
      <Link href="/dashboard" className="btn-ghost" aria-label="Dashboard">
        <LayoutDashboard size={15} /> <span className="hidden sm:inline">Dashboard</span>
      </Link>
      <button onClick={() => void signOut()} className="btn-ghost !px-2.5" aria-label="Sign out" title={`Sign out (${user.email ?? "account"})`}>
        <LogOut size={15} />
      </button>
    </>
  );
}
