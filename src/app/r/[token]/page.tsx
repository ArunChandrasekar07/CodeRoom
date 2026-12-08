import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Logo } from "@/components/Logo";
import { ReportView } from "@/components/report/ReportView";
import { ScoreSummary } from "@/components/report/ScoreSummary";
import { parseScorecard } from "@/lib/scorecard";
import { getSharedInterview, isShareToken, supabaseEnv } from "@/server/supabase-rest";
import type { Report } from "@/server/report";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Interview report",
  description: "A shared interview report from CodeRoom.",
  robots: { index: false, follow: false },
};

export default async function SharedReport({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const env = supabaseEnv();
  if (!env || !isShareToken(token)) notFound();
  const row = await getSharedInterview(env, token);
  if (!row) notFound();
  const card = parseScorecard(row.scorecard);

  return (
    <div className="min-h-screen bg-bg">
      <header className="border-b border-line/60">
        <div className="container-x flex h-16 items-center justify-between">
          <Link href="/" aria-label="CodeRoom home">
            <Logo />
          </Link>
          <span className="rounded-full border border-line px-2.5 py-1 font-mono text-[11px] text-muted">Read-only report</span>
        </div>
      </header>
      <main className="container-x max-w-3xl space-y-6 py-10 text-sm leading-6 text-slate-300">
        <div>
          <h1 className="text-2xl font-semibold text-white">{row.title}</h1>
          <p className="mt-1 text-xs text-muted">
            {row.candidate ? `${row.candidate} · ` : ""}
            {new Date(row.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
          </p>
        </div>
        <ScoreSummary card={card} />
        {row.report ? <ReportView report={row.report as Report} /> : <p className="text-muted">The interviewer has not generated a session report yet.</p>}
      </main>
    </div>
  );
}
