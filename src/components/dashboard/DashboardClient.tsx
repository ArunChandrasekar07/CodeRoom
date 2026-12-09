"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Copy, Film, LogOut, Pencil, Plus, Trash2, Video } from "lucide-react";
import { RECOMMENDATIONS, parseScorecard } from "@/lib/scorecard";
import { Logo } from "@/components/Logo";
import { useAuth } from "@/components/auth/AuthProvider";
import { generateRoomId } from "@/lib/room";
import { getSupabase, type InterviewRecord } from "@/lib/supabase";

interface ReportFacts {
  problemTitle?: string | null;
  solved?: boolean;
  durationMin?: number;
  attempts?: unknown[];
}
const factsOf = (r: InterviewRecord): ReportFacts | null => {
  const f = (r.report as { facts?: ReportFacts } | null)?.facts;
  return f && typeof f === "object" ? f : null;
};

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

export function DashboardClient() {
  const router = useRouter();
  const { enabled, loading, user, token, signOut } = useAuth();
  const [rows, setRows] = useState<InterviewRecord[] | null>(null);
  const [error, setError] = useState("");
  const [title, setTitle] = useState("");
  const [candidate, setCandidate] = useState("");
  const [duration, setDuration] = useState("");
  const [editing, setEditing] = useState<{ room: string; title: string; candidate: string; duration: string } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [creating, setCreating] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  useEffect(() => {
    if (enabled && !loading && !user) router.replace("/login?next=/dashboard");
  }, [enabled, loading, user, router]);

  const load = useCallback(async () => {
    const sb = getSupabase();
    if (!sb) return;
    const { data, error: err } = await sb.from("interviews").select("*").order("created_at", { ascending: false }).limit(200);
    if (err) setError("Could not load your interviews. Have you run supabase/schema.sql? " + err.message);
    else {
      setError("");
      setRows(data as InterviewRecord[]);
    }
  }, []);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    const sb = getSupabase();
    if (!sb) return;
    setCreating(true);
    setError("");
    const room = generateRoomId();
    const base = { room, title: title.trim() || "Untitled interview", candidate: candidate.trim() || null };
    let { error: err } = await sb.from("interviews").insert({ ...base, duration_min: duration ? Number(duration) : null });
    // Database without the newest columns: create the interview without a time limit rather than failing.
    if (err && /duration_min/.test(err.message)) ({ error: err } = await sb.from("interviews").insert(base));
    if (err) {
      setError("Could not create the interview. " + err.message);
      setCreating(false);
      return;
    }
    router.push(`/room/${room}`);
  };

  const saveEdit = async () => {
    const sb = getSupabase();
    if (!sb || !editing) return;
    setSavingEdit(true);
    const base = { title: editing.title.trim() || "Untitled interview", candidate: editing.candidate.trim() || null };
    let { error: err } = await sb.from("interviews").update({ ...base, duration_min: editing.duration ? Number(editing.duration) : null }).eq("room", editing.room);
    // Database without the newest columns: still save title and candidate.
    if (err && /duration_min/.test(err.message)) ({ error: err } = await sb.from("interviews").update(base).eq("room", editing.room));
    setSavingEdit(false);
    if (err) return setError("Could not save the changes. " + err.message);
    setEditing(null);
    void load();
  };

  const copyLink = async (room: string) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/room/${room}`);
      setCopied(room);
      setTimeout(() => setCopied(null), 1800);
    } catch {}
  };

  const remove = async (room: string) => {
    if (!token) return;
    setDeleting(room);
    setError("");
    try {
      const res = await fetch(`/api/interviews/${room}`, { method: "DELETE", headers: { authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || `Delete failed (${res.status})`);
      setRows((r) => (r ?? []).filter((x) => x.room !== room));
      setConfirmDelete(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setDeleting(null);
    }
  };

  if (!enabled && !loading) {
    return (
      <Shell>
        <p className="card p-6 text-sm text-amber-200" role="alert">
          Accounts are not configured on this deployment. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.
        </p>
      </Shell>
    );
  }
  if (loading || !user) {
    return (
      <Shell>
        <p className="animate-pulse font-mono text-sm text-muted">Loading…</p>
      </Shell>
    );
  }

  return (
    <Shell
      right={
        <>
          <span className="hidden text-xs text-muted sm:inline">{user.email}</span>
          <button onClick={() => void signOut()} className="btn-ghost !py-1.5 text-xs">
            <LogOut size={14} /> Sign out
          </button>
        </>
      }
    >
      <h1 className="text-2xl font-semibold text-white">Your interviews</h1>
      <p className="mt-1 text-sm text-muted">Rooms you start here are saved with their replay and AI report. Only you can see this list.</p>

      <form onSubmit={create} className="card mt-6 flex flex-col gap-3 p-4 sm:flex-row sm:items-end">
        <label className="flex-1">
          <span className="mb-1 block text-xs text-muted">Title</span>
          <input
            value={title}
            maxLength={120}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Backend intern round 1"
            className="h-11 w-full rounded-lg border border-line bg-bg px-3 text-sm text-white placeholder:text-subtle focus:border-brand/60 focus:outline-none focus:ring-2 focus:ring-brand/30"
          />
        </label>
        <label className="flex-1">
          <span className="mb-1 block text-xs text-muted">Candidate (optional)</span>
          <input
            value={candidate}
            maxLength={80}
            onChange={(e) => setCandidate(e.target.value)}
            placeholder="Name"
            className="h-11 w-full rounded-lg border border-line bg-bg px-3 text-sm text-white placeholder:text-subtle focus:border-brand/60 focus:outline-none focus:ring-2 focus:ring-brand/30"
          />
        </label>
        <label>
          <span className="mb-1 block text-xs text-muted">Time limit</span>
          <select value={duration} onChange={(e) => setDuration(e.target.value)} className="h-11 w-full rounded-lg border border-line bg-bg px-3 text-sm text-white focus:border-brand/60 focus:outline-none sm:w-32">
            <option value="">None</option>
            {[30, 45, 60, 90].map((m) => (
              <option key={m} value={m}>{m} min</option>
            ))}
          </select>
        </label>
        <button type="submit" disabled={creating} className="btn-primary h-11">
          <Plus size={16} /> {creating ? "Creating…" : "New interview"}
        </button>
      </form>

      {error && (
        <p className="mt-4 text-sm text-rose-400" role="alert">
          {error}
        </p>
      )}

      <section className="mt-8" aria-label="Interviews">
        {rows === null && !error && <p className="animate-pulse font-mono text-sm text-muted">Loading interviews…</p>}
        {rows?.length === 0 && (
          <div className="card p-8 text-center">
            <Video className="mx-auto text-subtle" size={28} />
            <p className="mt-3 text-sm text-muted">No interviews yet. Create one above, then send the invite link to your candidate.</p>
          </div>
        )}
        <ul className="space-y-3">
          {rows?.map((r) => (
            <li key={r.id} className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                {editing?.room === r.room ? (
                  <div className="flex flex-wrap items-end gap-2">
                    <input aria-label="Title" value={editing.title} maxLength={120} onChange={(e) => setEditing({ ...editing, title: e.target.value })} className="h-9 min-w-0 flex-1 rounded-md border border-line bg-bg px-2.5 text-sm text-white focus:border-brand/60 focus:outline-none" />
                    <input aria-label="Candidate" value={editing.candidate} maxLength={80} placeholder="Candidate" onChange={(e) => setEditing({ ...editing, candidate: e.target.value })} className="h-9 min-w-0 flex-1 rounded-md border border-line bg-bg px-2.5 text-sm text-white placeholder:text-subtle focus:border-brand/60 focus:outline-none" />
                    <select aria-label="Time limit" value={editing.duration} onChange={(e) => setEditing({ ...editing, duration: e.target.value })} className="h-9 rounded-md border border-line bg-bg px-2 text-sm text-white focus:outline-none">
                      <option value="">No limit</option>
                      {[30, 45, 60, 90].map((m) => (
                        <option key={m} value={m}>{m} min</option>
                      ))}
                    </select>
                    <button onClick={() => void saveEdit()} disabled={savingEdit} className="btn-primary !py-1.5 text-xs">{savingEdit ? "Saving…" : "Save"}</button>
                    <button onClick={() => setEditing(null)} className="btn-ghost !py-1.5 text-xs">Cancel</button>
                  </div>
                ) : (
                  <p className="flex items-center gap-2 truncate font-medium text-white">
                    <span className="truncate">{r.title}</span>
                    <button
                      onClick={() => setEditing({ room: r.room, title: r.title, candidate: r.candidate ?? "", duration: r.duration_min ? String(r.duration_min) : "" })}
                      className="text-subtle hover:text-white"
                      aria-label={`Edit ${r.title}`}
                    >
                      <Pencil size={13} />
                    </button>
                    <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-normal ${r.ended_at ? "border-line text-muted" : "border-accent/30 text-accent"}`}>{r.ended_at ? "Ended" : "Open"}</span>
                    {(() => {
                      const rec = RECOMMENDATIONS.find((x) => x.id === parseScorecard(r.scorecard).recommendation);
                      return rec ? <span className="shrink-0 rounded-full border border-brand/40 px-2 py-0.5 text-[11px] font-normal text-brand">{rec.label}</span> : null;
                    })()}
                  </p>
                )}
                <p className="mt-0.5 truncate text-xs text-muted">
                  {r.candidate ? `${r.candidate} · ` : ""}
                  {fmtDate(r.created_at)} · <span className="font-mono">{r.room}</span>
                  {r.report_at && <span className="ml-2 rounded-full border border-accent/30 px-2 py-0.5 text-[11px] text-accent">Report saved</span>}
                </p>
                {(() => {
                  const f = factsOf(r);
                  if (!f) return <p className="mt-1.5 text-xs text-subtle">Open the replay and generate a report to see the problem, result and duration here.</p>;
                  return (
                    <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
                      <span className="rounded bg-elevated px-2 py-0.5 text-slate-300">{f.problemTitle ?? "Free coding"}</span>
                      <span className={`rounded px-2 py-0.5 ${f.solved ? "bg-accent/10 text-accent" : "bg-rose-400/10 text-rose-300"}`}>
                        {f.solved ? "Solved" : "Not solved"}
                      </span>
                      {typeof f.durationMin === "number" && <span className="rounded bg-elevated px-2 py-0.5 text-slate-300">{f.durationMin} min</span>}
                    </div>
                  );
                })()}
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Link href={`/room/${r.room}`} className="btn-primary !py-1.5 text-xs">
                  Open room
                </Link>
                <button onClick={() => void copyLink(r.room)} className="btn-ghost !py-1.5 text-xs">
                  {copied === r.room ? <Check size={14} className="text-accent" /> : <Copy size={14} />}
                  {copied === r.room ? "Copied" : "Invite link"}
                </button>
                <Link href={`/replay/${r.room}`} className="btn-ghost !py-1.5 text-xs">
                  <Film size={14} /> Replay
                </Link>
                {confirmDelete === r.room ? (
                  <>
                    <button onClick={() => void remove(r.room)} disabled={deleting === r.room} className="btn-ghost !py-1.5 text-xs !text-rose-300">
                      {deleting === r.room ? "Deleting…" : "Confirm delete"}
                    </button>
                    <button onClick={() => setConfirmDelete(null)} className="btn-ghost !py-1.5 text-xs">
                      Cancel
                    </button>
                  </>
                ) : (
                  <button onClick={() => setConfirmDelete(r.room)} className="btn-ghost !px-2.5 !py-1.5" aria-label={`Delete ${r.title}`}>
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
        {rows && rows.length > 0 && <p className="mt-4 text-xs text-subtle">Deleting removes the interview, its recording and its report permanently.</p>}
      </section>
    </Shell>
  );
}

function Shell({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="border-b border-line/60 bg-bg/70">
        <div className="container-x flex h-16 items-center justify-between">
          <Link href="/" aria-label="Home">
            <Logo />
          </Link>
          <div className="flex items-center gap-3">{right}</div>
        </div>
      </header>
      <main className="container-x max-w-4xl py-10">{children}</main>
    </div>
  );
}
